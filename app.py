"""
Bible in One Year — daily reading with reflection, application, and prayer.
Saves entries to SQLite; supports sending to spiritual director (export/email).
"""
import json
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
import os
from datetime import datetime, timedelta
from pathlib import Path

from flask import (
    Flask,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    url_for,
)

from reading_plan import get_plan

app = Flask(__name__)
app.config["SECRET_KEY"] = "bible1yr-dev-change-in-production"
# DATABASE = Path(__file__).parent / "bible1yr.db"

DATA_DIR = Path(os.environ.get("DATA_DIR", Path(__file__).parent))
DATABASE = DATA_DIR / "bible1yr.db"

READING_PLAN = get_plan()
BIBLE_API_BASE = "https://bible-api.com"
# bible-api.com does not offer NIV; these are the available translation ids
BIBLE_TRANSLATIONS = [
    ("web", "World English Bible (WEB)"),
    ("kjv", "King James Version (KJV)"),
    ("asv", "American Standard Version (ASV)"),
    ("bbe", "Bible in Basic English (BBE)"),
    ("darby", "Darby Bible"),
    ("dra", "Douay-Rheims 1899 (DRA)"),
    ("ylt", "Young's Literal Translation (YLT, NT only)"),
    ("oeb-us", "Open English Bible, US (OEB-US)"),
    ("oeb-cw", "Open English Bible, Commonwealth (OEB-CW)"),
    ("webbe", "World English Bible, British (WEBBE)"),
]

# Reflection questions (rotated by day so each day has consistent but varied prompts)
REFLECTION_QUESTIONS = [
    "What does this passage reveal about God's character or heart?",
    "What stands out to you most in today's reading? Why?",
    "Is there a command, promise, or warning to respond to?",
    "What might the Lord be saying to you personally through this text?",
    "Where do you see Jesus or the gospel in this passage?",
    "What would it look like to obey or apply this today?",
    "What do you want to remember from this reading?",
]


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(e=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = get_db()
    db.execute("""
        CREATE TABLE IF NOT EXISTS entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            day INTEGER NOT NULL UNIQUE,
            summary TEXT,
            reflection TEXT,
            application TEXT,
            prayer TEXT,
            created_at TEXT,
            updated_at TEXT
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT
        )
    """)
    db.commit()


def get_setting(key: str, default: str = ""):
    row = get_db().execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row and row["value"] else default


def set_setting(key: str, value: str):
    get_db().execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value or ""),
    )
    get_db().commit()


def get_settings():
    return {
        "start_date": get_setting("start_date"),
        "start_day": get_setting("start_day") or "1",
        "director_name": get_setting("director_name"),
        "director_email": get_setting("director_email"),
        "bible_translation": get_setting("bible_translation") or "web",
    }


def _start_day_int() -> int:
    """Return start_day setting as int (1-365)."""
    try:
        d = int(get_setting("start_day") or "1")
        return max(1, min(365, d))
    except ValueError:
        return 1


def current_day_from_start():
    """Return 1-based day number from start_date + start_day to today, or None if no start date."""
    start_str = get_setting("start_date")
    if not start_str:
        return None
    try:
        start = datetime.strptime(start_str, "%Y-%m-%d").date()
    except ValueError:
        return None
    start_day = _start_day_int()
    today = datetime.utcnow().date()
    delta = (today - start).days
    if delta < 0:
        return start_day
    return min(start_day + delta, 365)


def get_entry(day: int):
    row = get_db().execute(
        "SELECT day, summary, reflection, application, prayer, updated_at FROM entries WHERE day = ?",
        (day,),
    ).fetchone()
    if not row:
        return None
    return {
        "day": row["day"],
        "summary": row["summary"] or "",
        "reflection": row["reflection"] or "",
        "application": row["application"] or "",
        "prayer": row["prayer"] or "",
        "updated_at": row["updated_at"],
    }


def save_entry(day: int, summary: str, reflection: str, application: str, prayer: str):
    now = datetime.utcnow().isoformat() + "Z"
    db = get_db()
    db.execute(
        """
        INSERT INTO entries (day, summary, reflection, application, prayer, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(day) DO UPDATE SET
            summary = excluded.summary,
            reflection = excluded.reflection,
            application = excluded.application,
            prayer = excluded.prayer,
            updated_at = excluded.updated_at
        """,
        (day, summary, reflection, application, prayer, now, now),
    )
    db.commit()


def get_reading_for_day(day: int):
    if day < 1 or day > 365:
        return None
    return READING_PLAN[day - 1]


def get_reflection_questions_for_day(day: int):
    """Return 3 reflection questions for this day (deterministic from day)."""
    base = (day - 1) % len(REFLECTION_QUESTIONS)
    return [
        REFLECTION_QUESTIONS[base % len(REFLECTION_QUESTIONS)],
        REFLECTION_QUESTIONS[(base + 2) % len(REFLECTION_QUESTIONS)],
        REFLECTION_QUESTIONS[(base + 5) % len(REFLECTION_QUESTIONS)],
    ]


def format_passage(p):
    if p["start"] == p["end"]:
        return f"{p['book']} {p['start']}"
    return f"{p['book']} {p['start']}–{p['end']}"


def passage_to_api_ref(book: str, start_ch: int, end_ch: int) -> str:
    """Format for display and API: 'Genesis 1' or 'Genesis 1-4'."""
    ref = f"{book} {start_ch}"
    if end_ch > start_ch:
        ref += f"-{end_ch}"
    return ref


def _fetch_one(ref: str, translation: str = "web") -> dict:
    """Fetch a single chapter/passage from bible-api.com. Returns API response dict or {error}."""
    url = f"{BIBLE_API_BASE}/{urllib.parse.quote(ref)}?translation={urllib.parse.quote(translation)}"
    try:
        with urllib.request.urlopen(url, timeout=15) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return {"error": f"HTTP {e.code}: {e.reason}"}
    except Exception as e:
        return {"error": str(e)}


def fetch_bible_passage(ref: str, translation: str | None = None) -> dict:
    """Fetch passage from bible-api.com. ref e.g. 'Genesis 1' or 'Genesis 1-4'.
    Multi-chapter refs (Book X-Y) are fetched one chapter at a time and concatenated.
    Returns {reference, text} or {error}."""
    import re
    if translation is None:
        translation = get_setting("bible_translation") or "web"
    # Match "BookName 3-5" or "1 BookName 2-4" (book name can have spaces/numbers)
    range_match = re.match(r"^(.+?)\s+(\d+)-(\d+)$", ref.strip())
    if range_match:
        book = range_match.group(1).strip()
        start_ch = int(range_match.group(2))
        end_ch = int(range_match.group(3))
        if start_ch <= end_ch:
            texts = []
            for ch in range(start_ch, end_ch + 1):
                one = _fetch_one(f"{book} {ch}", translation)
                if "error" in one:
                    return {"error": one["error"], "reference": ref}
                texts.append(one.get("text", ""))
            return {
                "reference": ref,
                "text": "\n\n".join(texts),
            }
    # Single chapter or verse ref
    data = _fetch_one(ref, translation)
    if "error" in data:
        return {"error": data["error"], "reference": ref}
    if "text" in data:
        return {"reference": data.get("reference", ref), "text": data["text"]}
    return {"error": data.get("error", "Unknown error"), "reference": ref}


@app.context_processor
def inject_progress_and_settings():
    current = current_day_from_start()
    start_day = _start_day_int()
    progress_day = current if current is not None else start_day
    # Reflection stats for encouragement / badges
    days_with_reflections = 0
    current_streak = 0
    max_streak = 0
    if get_setting("start_date"):
        rows = get_db().execute(
            "SELECT day FROM entries WHERE summary != '' OR reflection != '' OR application != '' OR prayer != '' ORDER BY day"
        ).fetchall()
        days = [row["day"] for row in rows]
        days_with_reflections = len(days)
        prev = None
        for d in days:
            if prev is not None and d == prev + 1:
                current_streak += 1
            else:
                current_streak = 1
            max_streak = max(max_streak, current_streak)
            prev = d

    # Simple badges to encourage the user
    earned_badges: list[str] = []
    if days_with_reflections >= 1:
        earned_badges.append("First reflection")
    if max_streak >= 5:
        earned_badges.append("5-day streak")
    if days_with_reflections >= 30:
        earned_badges.append("30 days of study")
    return {
        "settings": get_settings(),
        "progress_current_day": progress_day,
        "progress_total_days": 365,
        "progress_percent": round(100 * progress_day / 365, 1),
        "days_with_reflections": days_with_reflections,
        "earned_badges": earned_badges,
    }


def get_days_with_reflections_count() -> int:
    """Number of days that have at least one reflection field filled."""
    row = get_db().execute(
        """SELECT COUNT(*) AS n FROM entries
           WHERE summary != '' OR reflection != '' OR application != '' OR prayer != ''"""
    ).fetchone()
    return row["n"] if row else 0


@app.route("/welcome", methods=["GET", "POST"])
def welcome():
    """Onboarding: collect start date, start day, and spiritual director info before starting the plan."""
    if get_setting("start_date") and request.method == "GET":
        return redirect(url_for("index"))
    if request.method == "POST":
        set_setting("start_date", (request.form.get("start_date") or "").strip())
        raw = (request.form.get("start_day") or "1").strip()
        try:
            d = max(1, min(365, int(raw)))
            set_setting("start_day", str(d))
        except ValueError:
            set_setting("start_day", "1")
        set_setting("director_name", (request.form.get("director_name") or "").strip())
        set_setting("director_email", (request.form.get("director_email") or "").strip())
        return redirect(url_for("index"))
    return render_template(
        "welcome.html",
        settings=get_settings(),
    )


@app.route("/")
def index():
    if not get_setting("start_date"):
        return redirect(url_for("welcome"))
    current = current_day_from_start()
    if current is not None:
        day = current
    else:
        day = _start_day_int()
    return redirect(url_for("day", day=day))


@app.route("/day/<int:day>", methods=["GET", "POST"])
def day(day):
    if day < 1 or day > 365:
        return redirect(url_for("day", day=1))
    reading = get_reading_for_day(day)
    passages_str = ", ".join(format_passage(p) for p in reading["passages"])
    questions = get_reflection_questions_for_day(day)
    entry = get_entry(day)

    if request.method == "POST":
        summary = (request.form.get("summary") or "").strip()
        reflection = (request.form.get("reflection") or "").strip()
        application = (request.form.get("application") or "").strip()
        prayer = (request.form.get("prayer") or "").strip()
        save_entry(day, summary, reflection, application, prayer)
        return redirect(url_for("day", day=day))

    # Suggested date: start_date is the date of start_day, so day D is start_date + (D - start_day)
    start_str = get_setting("start_date")
    start_day = _start_day_int()
    if start_str:
        try:
            start = datetime.strptime(start_str, "%Y-%m-%d")
        except ValueError:
            start = datetime(2025, 1, 1)
    else:
        start = datetime(2025, 1, 1)
    suggested_date = (start + timedelta(days=day - start_day)).strftime("%B %d, %Y")
    passage_refs = [
        {"ref": passage_to_api_ref(p["book"], p["start"], p["end"]), "label": format_passage(p)}
        for p in reading["passages"]
    ]

    return render_template(
        "day.html",
        day=day,
        passages_str=passages_str,
        passages=reading["passages"],
        passage_refs=passage_refs,
        questions=questions,
        entry=entry,
        suggested_date=suggested_date,
        total_days=365,
        director_email=get_setting("director_email") or "",
    )


@app.route("/settings", methods=["GET", "POST"])
def settings():
    if request.method == "POST":
        set_setting("start_date", (request.form.get("start_date") or "").strip())
        raw = (request.form.get("start_day") or "1").strip()
        try:
            d = max(1, min(365, int(raw)))
            set_setting("start_day", str(d))
        except ValueError:
            set_setting("start_day", "1")
        set_setting("director_name", (request.form.get("director_name") or "").strip())
        set_setting("director_email", (request.form.get("director_email") or "").strip())
        set_setting("bible_translation", (request.form.get("bible_translation") or "web").strip())
        return redirect(url_for("settings"))
    return render_template(
        "settings.html",
        settings=get_settings(),
        bible_translations=BIBLE_TRANSLATIONS,
    )


@app.route("/api/entry/<int:day>", methods=["GET", "POST"])
def api_entry(day):
    if day < 1 or day > 365:
        return {"error": "Invalid day"}, 400
    if request.method == "GET":
        entry = get_entry(day)
        return {"entry": entry}
    # POST
    data = request.get_json(force=True, silent=True) or {}
    save_entry(
        day,
        data.get("summary", ""),
        data.get("reflection", ""),
        data.get("application", ""),
        data.get("prayer", ""),
    )
    return {"ok": True}


@app.route("/api/passage")
def api_passage():
    ref = request.args.get("ref", "").strip()
    if not ref:
        return jsonify({"error": "Missing ref"}), 400
    result = fetch_bible_passage(ref)
    if "error" in result:
        return jsonify(result), 502
    return jsonify(result)


@app.route("/calendar")
def calendar():
    """List all days with completion status for navigation."""
    entries = {}
    for row in get_db().execute(
        "SELECT day, updated_at FROM entries WHERE summary != '' OR reflection != '' OR application != '' OR prayer != ''"
    ).fetchall():
        entries[row["day"]] = row["updated_at"]
    return render_template(
        "calendar.html",
        plan=READING_PLAN,
        entries=entries,
        total_days=365,
    )


with app.app_context():
    init_db()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
