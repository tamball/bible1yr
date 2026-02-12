// Bible in One Year – Vercel-friendly front-end (all state in localStorage)

const STORAGE_KEY = "bible1yr-state-v1";

// --- Reading plan (ported from reading_plan.py) ---

const BOOKS = [
  ["Genesis", 50], ["Exodus", 40], ["Leviticus", 27], ["Numbers", 36],
  ["Deuteronomy", 34], ["Joshua", 24], ["Judges", 21], ["Ruth", 4],
  ["1 Samuel", 31], ["2 Samuel", 24], ["1 Kings", 22], ["2 Kings", 25],
  ["1 Chronicles", 29], ["2 Chronicles", 36], ["Ezra", 10], ["Nehemiah", 13],
  ["Esther", 10], ["Job", 42], ["Psalms", 150], ["Proverbs", 31],
  ["Ecclesiastes", 12], ["Song of Solomon", 8], ["Isaiah", 66], ["Jeremiah", 52],
  ["Lamentations", 5], ["Ezekiel", 48], ["Daniel", 12], ["Hosea", 14],
  ["Joel", 3], ["Amos", 9], ["Obadiah", 1], ["Jonah", 4], ["Micah", 7],
  ["Nahum", 3], ["Habakkuk", 3], ["Zephaniah", 3], ["Haggai", 2],
  ["Zechariah", 14], ["Malachi", 4], ["Matthew", 28], ["Mark", 16],
  ["Luke", 24], ["John", 21], ["Acts", 28], ["Romans", 16],
  ["1 Corinthians", 16], ["2 Corinthians", 13], ["Galatians", 6],
  ["Ephesians", 6], ["Philippians", 4], ["Colossians", 4],
  ["1 Thessalonians", 5], ["2 Thessalonians", 3], ["1 Timothy", 6],
  ["2 Timothy", 4], ["Titus", 3], ["Philemon", 1], ["Hebrews", 13],
  ["James", 5], ["1 Peter", 5], ["2 Peter", 3], ["1 John", 5],
  ["2 John", 1], ["3 John", 1], ["Jude", 1], ["Revelation", 22],
];

function buildReadingPlan() {
  const flat = [];
  BOOKS.forEach(([book, count]) => {
    for (let ch = 1; ch <= count; ch++) flat.push({ book, ch });
  });
  const totalCh = flat.length; // 1189
  if (totalCh !== 1189) console.warn("Unexpected chapter count:", totalCh);

  const plan = [];
  const nFour = 94;
  const nThree = 365 - nFour;
  let idx = 0;
  for (let day = 1; day <= 365; day++) {
    const take = day <= nFour ? 4 : 3;
    const chunk = flat.slice(idx, idx + take);
    idx += take;
    const passages = [];
    chunk.forEach(({ book, ch }) => {
      if (
        passages.length &&
        passages[passages.length - 1].book === book &&
        passages[passages.length - 1].end === ch - 1
      ) {
        passages[passages.length - 1].end = ch;
      } else {
        passages.push({ book, start: ch, end: ch });
      }
    });
    plan.push({ day, passages });
  }
  return plan;
}

const READING_PLAN = buildReadingPlan();

// --- State management ---

const DEFAULT_STATE = {
  startDay: 1,
  startDate: null, // "YYYY-MM-DD"
  directorName: "",
  directorEmail: "",
  bibleTranslation: "web",
  entries: {}, // day -> {summary, reflection, application, prayer, updatedAt}
};

let state = loadState();
let autosaveTimer = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STATE, ...parsed, entries: parsed.entries || {} };
  } catch (e) {
    console.warn("Failed to load state:", e);
    return { ...DEFAULT_STATE };
  }
}

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Failed to save state:", e);
  }
}

function updateState(patch) {
  state = { ...state, ...patch };
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null;
    persistState();
    renderHeader(); // progress / badges may change
  }, 300);
}

function upsertEntry(day, patch) {
  const existing = state.entries[day] || {
    summary: "",
    reflection: "",
    application: "",
    prayer: "",
    updatedAt: null,
  };
  const updated = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  updateState({ entries: { ...state.entries, [day]: updated } });
}

// --- Derived data & helpers ---

function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function computeCurrentDay() {
  if (!state.startDate) return state.startDay || 1;
  try {
    const start = new Date(state.startDate + "T00:00:00");
    const now = new Date();
    const diff = Math.floor((now - start) / (1000 * 60 * 60 * 24));
    if (diff < 0) return state.startDay || 1;
    return Math.min(state.startDay + diff, 365);
  } catch {
    return state.startDay || 1;
  }
}

function suggestedDateForDay(day) {
  const base = state.startDate || todayISO();
  const startDay = state.startDay || 1;
  const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + (day - startDay));
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatPassage(p) {
  if (p.start === p.end) return `${p.book} ${p.start}`;
  return `${p.book} ${p.start}–${p.end}`;
}

function passageToApiRef(p) {
  return p.start === p.end
    ? `${p.book} ${p.start}`
    : `${p.book} ${p.start}-${p.end}`;
}

function computeStats() {
  const days = Object.keys(state.entries)
    .map((d) => parseInt(d, 10))
    .filter((d) => !isNaN(d))
    .sort((a, b) => a - b);
  const daysWithReflections = days.length;
  let currentStreak = 0;
  let maxStreak = 0;
  let prev = null;
  for (const d of days) {
    if (prev !== null && d === prev + 1) {
      currentStreak += 1;
    } else {
      currentStreak = 1;
    }
    maxStreak = Math.max(maxStreak, currentStreak);
    prev = d;
  }
  const earnedBadges = [];
  if (daysWithReflections >= 1) earnedBadges.push("First reflection");
  if (maxStreak >= 5) earnedBadges.push("5-day streak");
  if (daysWithReflections >= 30) earnedBadges.push("30 days of study");
  return { daysWithReflections, maxStreak, earnedBadges };
}

// --- Rendering ---

const appRoot = document.getElementById("app-root");

function renderHeader() {
  const progressBar = document.getElementById("progress-bar");
  const progressLabel = document.getElementById("progress-label");
  const encouragement = document.getElementById("encouragement");

  const currentDay = computeCurrentDay();
  const progressPercent = Math.round((100 * currentDay) / 365);
  if (progressBar) {
    progressBar.style.width = `${progressPercent}%`;
    progressBar.setAttribute("aria-valuenow", String(currentDay));
  }
  if (progressLabel) {
    progressLabel.textContent = `Day ${currentDay} of 365`;
  }

  if (!encouragement) return;
  const { daysWithReflections, earnedBadges } = computeStats();
  let msg;
  if (progressPercent >= 100) {
    msg = "You finished the plan! Well done.";
  } else if (daysWithReflections >= 7) {
    msg = "Keep going — you're building a habit.";
  } else if (daysWithReflections > 0) {
    msg = "Every day in the Word counts.";
  } else {
    msg = "Start today — one day at a time.";
  }
  encouragement.innerHTML = `
    <strong>${daysWithReflections}</strong> day${daysWithReflections === 1 ? "" : "s"} with reflection${daysWithReflections === 1 ? "" : "s"}.
    <span class="encouragement-msg">${msg}</span>
    ${
      earnedBadges.length
        ? `<div class="badges-strip">${earnedBadges
            .map((b) => `<span class="badge-pill">${b}</span>`)
            .join("")}</div>`
        : ""
    }
  `;
}

function renderWelcome() {
  appRoot.innerHTML = `
    <section class="welcome-page">
      <header class="welcome-header">
        <h1>Bible in One Year</h1>
        <p class="tagline">Read, reflect, apply, pray. Day by day.</p>
      </header>
      <p class="welcome-intro">Before you begin, we need a few details so the app can track your progress and help you share with your spiritual director.</p>
      <form id="welcome-form" class="welcome-form card">
        <h2>Reading plan</h2>
        <label for="welcome-start-day">
          <span class="label-title">Start day</span>
          <span class="label-hint">Which day (1–365) are you starting from? Use 1 if you’re beginning at the start.</span>
        </label>
        <input type="number" id="welcome-start-day" min="1" max="365" value="${state.startDay || 1}">
        <label for="welcome-start-date">
          <span class="label-title">Start date</span>
          <span class="label-hint">When did you start (or will you start) reading? Used for “today’s” day and progress.</span>
        </label>
        <input type="date" id="welcome-start-date" value="${state.startDate || ""}">
        <h2>Spiritual director (optional)</h2>
        <p class="label-hint">You can send your reflections to a spiritual director from the app. Add their details now or later in Settings.</p>
        <label for="welcome-director-name">
          <span class="label-title">Name</span>
        </label>
        <input type="text" id="welcome-director-name" value="${state.directorName || ""}" placeholder="e.g. Fr. John">
        <label for="welcome-director-email">
          <span class="label-title">Email</span>
        </label>
        <input type="email" id="welcome-director-email" value="${state.directorEmail || ""}" placeholder="director@example.com">
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Start my plan</button>
        </div>
      </form>
    </section>
  `;
  const form = document.getElementById("welcome-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const startDay = parseInt(
      document.getElementById("welcome-start-day").value || "1",
      10
    );
    const startDate = document.getElementById("welcome-start-date").value || null;
    const directorName = document.getElementById("welcome-director-name").value || "";
    const directorEmail =
      document.getElementById("welcome-director-email").value || "";
    updateState({
      startDay: isNaN(startDay) ? 1 : Math.max(1, Math.min(365, startDay)),
      startDate,
      directorName,
      directorEmail,
    });
    renderDay(computeCurrentDay());
  });
}

function renderSettings() {
  appRoot.innerHTML = `
    <article class="settings-page">
      <h1>Settings</h1>
      <form id="settings-form" class="settings-form">
        <section class="card">
          <h2>Reading plan</h2>
          <label for="settings-start-day">
            <span class="label-title">Start day</span>
            <span class="label-hint">Which day (1–365) do you want to start from?</span>
          </label>
          <input type="number" id="settings-start-day" min="1" max="365" value="${state.startDay || 1}">
          <label for="settings-start-date">
            <span class="label-title">Start date</span>
            <span class="label-hint">Calendar date for your start day. Used for “today’s” day and progress.</span>
          </label>
          <input type="date" id="settings-start-date" value="${state.startDate || ""}">
        </section>
        <section class="card">
          <h2>Spiritual director</h2>
          <label for="settings-director-name">
            <span class="label-title">Name</span>
          </label>
          <input type="text" id="settings-director-name" value="${state.directorName || ""}" placeholder="e.g. Fr. John">
          <label for="settings-director-email">
            <span class="label-title">Email</span>
            <span class="label-hint">Pre-filled when you click “Send to Spiritual Director”.</span>
          </label>
          <input type="email" id="settings-director-email" value="${state.directorEmail || ""}" placeholder="director@example.com">
        </section>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Save settings</button>
        </div>
      </form>
    </article>
  `;
  document
    .getElementById("settings-form")
    .addEventListener("submit", (e) => {
      e.preventDefault();
      const startDay = parseInt(
        document.getElementById("settings-start-day").value || "1",
        10
      );
      const startDate =
        document.getElementById("settings-start-date").value || null;
      const directorName =
        document.getElementById("settings-director-name").value || "";
      const directorEmail =
        document.getElementById("settings-director-email").value || "";
      updateState({
        startDay: isNaN(startDay) ? 1 : Math.max(1, Math.min(365, startDay)),
        startDate,
        directorName,
        directorEmail,
      });
      renderDay(computeCurrentDay());
    });
}

function renderCalendar() {
  const { entries } = state;
  appRoot.innerHTML = `
    <article class="calendar-page">
      <h1>Reading plan</h1>
      <p class="intro">Jump to any day. Days with saved reflections are marked.</p>
      <div class="calendar-grid">
        ${READING_PLAN.map((item) => {
          const d = item.day;
          const hasEntry = !!entries[d];
          const passagesStr = item.passages
            .map(formatPassage)
            .join(" · ");
          return `
            <a href="#" class="day-cell ${hasEntry ? "has-entry" : ""}" data-day="${d}">
              <span class="day-num">${d}</span>
              <span class="day-passages">${passagesStr}</span>
              ${hasEntry ? '<span class="done" title="Has reflection">✓</span>' : ""}
            </a>
          `;
        }).join("")}
      </div>
    </article>
  `;
  document.querySelectorAll(".day-cell").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      const d = parseInt(el.getAttribute("data-day"), 10);
      renderDay(d);
    });
  });
}

function renderDay(day) {
  const reading = READING_PLAN[day - 1];
  const passagesStr = reading.passages.map(formatPassage).join(", ");
  const entry = state.entries[day] || {
    summary: "",
    reflection: "",
    application: "",
    prayer: "",
    updatedAt: null,
  };
  const suggestedDate = suggestedDateForDay(day);
  const passageRefs = reading.passages.map((p) => ({
    ref: passageToApiRef(p),
    label: formatPassage(p),
  }));

  appRoot.innerHTML = `
    <article class="day-page">
      <div class="day-nav">
        ${
          day > 1
            ? `<button class="btn btn-secondary" id="day-prev">← Day ${
                day - 1
              }</button>`
            : `<span class="btn btn-secondary disabled">← Previous</span>`
        }
        <span class="day-badge">Day ${day} of 365</span>
        ${
          day < 365
            ? `<button class="btn btn-secondary" id="day-next">Day ${
                day + 1
              } →</button>`
            : `<span class="btn btn-secondary disabled">Next →</span>`
        }
      </div>
      <p class="suggested-date">Starting date: ${suggestedDate}</p>
      <section class="reading-assignment card">
        <h2>Today’s Reading</h2>
        <p class="passages">
          ${passageRefs
            .map(
              (pr) =>
                `<button type="button" class="passage-link" data-ref="${pr.ref}" title="Click to read">${pr.label}</button>`
            )
            .join(", ")}
        </p>
        <p class="reading-note">Click a reference above to read the passage here, or use your Bible or app.</p>
      </section>
      <div id="passage-modal" class="modal" aria-hidden="true">
        <div class="modal-backdrop" id="passage-modal-backdrop"></div>
        <div class="modal-content">
          <div class="modal-header">
            <h2 id="passage-modal-title"></h2>
            <button type="button" class="modal-close" id="passage-modal-close" aria-label="Close">&times;</button>
          </div>
          <div class="modal-body">
            <div id="passage-loading">Loading…</div>
            <div id="passage-text" class="passage-text"></div>
            <div id="passage-error" class="passage-error"></div>
          </div>
        </div>
      </div>
      <form id="reflection-form" class="reflection-form">
        <section class="reflection-questions card">
          <h2>Reflection Questions</h2>
          <ul class="questions-list">
            <li>What does this passage reveal about God’s character or heart?</li>
            <li>What stands out to you most in today’s reading? Why?</li>
            <li>What would it look like to obey or apply this today?</li>
          </ul>
        </section>
        <section class="fields card">
          <label for="summary">
            <span class="label-title">Summary</span>
            <span class="label-hint">In a few sentences, what did today’s reading say?</span>
          </label>
          <textarea id="summary" name="summary" rows="4" placeholder="Brief summary of the passage…">${entry.summary || ""}</textarea>
        </section>
        <section class="fields card">
          <label for="reflection">
            <span class="label-title">Reflection</span>
            <span class="label-hint">What struck you? What is the Lord showing you?</span>
          </label>
          <textarea id="reflection" name="reflection" rows="5" placeholder="Your reflection…">${entry.reflection || ""}</textarea>
        </section>
        <section class="fields card">
          <label for="application">
            <span class="label-title">Application</span>
            <span class="label-hint">One concrete way to live this out today (or this week).</span>
          </label>
          <textarea id="application" name="application" rows="3" placeholder="How will you apply this?">${entry.application || ""}</textarea>
        </section>
        <section class="fields card">
          <label for="prayer">
            <span class="label-title">Prayer</span>
            <span class="label-hint">Write a short prayer in response to the reading.</span>
          </label>
          <textarea id="prayer" name="prayer" rows="4" placeholder="Your prayer…">${entry.prayer || ""}</textarea>
        </section>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Save</button>
          <button type="button" id="send-to-director-btn" class="btn btn-outline">Send to Spiritual Director</button>
        </div>
        <p id="autosave-status" class="autosave-status" aria-live="polite"></p>
      </form>
      ${
        entry.updatedAt
          ? `<p class="saved-at" id="last-saved">Last saved: ${
              entry.updatedAt.slice(0, 10)
            }</p>`
          : ""
      }
    </article>
  `;

  // Nav buttons
  const prevBtn = document.getElementById("day-prev");
  const nextBtn = document.getElementById("day-next");
  if (prevBtn) prevBtn.addEventListener("click", () => renderDay(day - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => renderDay(day + 1));

  // Autosave
  const form = document.getElementById("reflection-form");
  const autosaveStatus = document.getElementById("autosave-status");
  const lastSavedEl = document.getElementById("last-saved");
  const fields = ["summary", "reflection", "application", "prayer"];
  let autosaveTimeout = null;

  function getPayload() {
    const p = {};
    fields.forEach((name) => {
      const el = document.getElementById(name);
      p[name] = el ? el.value : "";
    });
    return p;
  }

  function doSave(showStatus) {
    const payload = getPayload();
    if (showStatus && autosaveStatus) {
      autosaveStatus.textContent = "Saving…";
      autosaveStatus.classList.add("saving");
    }
    upsertEntry(day, payload);
    if (autosaveStatus) {
      autosaveStatus.textContent = "Saved.";
      autosaveStatus.classList.remove("saving");
      const d = new Date();
      if (lastSavedEl)
        lastSavedEl.textContent = "Last saved: " + d.toISOString().slice(0, 10);
      setTimeout(() => {
        autosaveStatus.textContent = "";
      }, 2000);
    }
  }

  function scheduleAutosave() {
    if (autosaveTimeout) clearTimeout(autosaveTimeout);
    autosaveTimeout = setTimeout(() => {
      autosaveTimeout = null;
      doSave(true);
    }, 1500);
  }

  fields.forEach((name) => {
    const el = document.getElementById(name);
    if (el) {
      el.addEventListener("input", scheduleAutosave);
      el.addEventListener("change", scheduleAutosave);
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    doSave(true);
  });

  // Send to spiritual director
  const sendBtn = document.getElementById("send-to-director-btn");
  if (sendBtn) {
    sendBtn.addEventListener("click", () => {
      const payload = getPayload();
      const parts = [];
      if (payload.summary)
        parts.push("Summary:\n" + payload.summary);
      if (payload.reflection)
        parts.push("Reflection:\n" + payload.reflection);
      if (payload.application)
        parts.push("Application:\n" + payload.application);
      if (payload.prayer)
        parts.push("Prayer:\n" + payload.prayer);
      const body =
        "Bible in One Year — Day " +
        day +
        " (" +
        passagesStr +
        ")\n\n" +
        parts.join("\n\n");
      const subject = encodeURIComponent(
        "Bible in One Year — Day " + day + " reflection"
      );
      const to = state.directorEmail || "";
      const mailto =
        "mailto:" +
        (to ? encodeURIComponent(to) : "") +
        "?subject=" +
        subject +
        "&body=" +
        encodeURIComponent(body);
      window.location.href = mailto;
    });
  }

  // Bible passage modal
  const modal = document.getElementById("passage-modal");
  const titleEl = document.getElementById("passage-modal-title");
  const loadingEl = document.getElementById("passage-loading");
  const textEl = document.getElementById("passage-text");
  const errorEl = document.getElementById("passage-error");
  const closeBtn = document.getElementById("passage-modal-close");
  const backdrop = document.getElementById("passage-modal-backdrop");

  function showModal() {
    modal.classList.add("modal-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open-body");
  }
  function hideModal() {
    modal.classList.remove("modal-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open-body");
  }

  document.querySelectorAll(".passage-link").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ref = btn.getAttribute("data-ref");
      if (!ref) return;
      titleEl.textContent = ref;
      loadingEl.style.display = "block";
      textEl.style.display = "none";
      textEl.textContent = "";
      errorEl.style.display = "none";
      errorEl.textContent = "";
      showModal();
      fetch(
        "https://bible-api.com/" +
          encodeURIComponent(ref) +
          "?translation=" +
          encodeURIComponent(state.bibleTranslation || "web")
      )
        .then((r) => r.json())
        .then((data) => {
          loadingEl.style.display = "none";
          if (data.error) {
            errorEl.textContent = data.error;
            errorEl.style.display = "block";
          } else {
            textEl.textContent = data.text || "";
            textEl.style.display = "block";
          }
        })
        .catch(() => {
          loadingEl.style.display = "none";
          errorEl.textContent = "Could not load passage.";
          errorEl.style.display = "block";
        });
    });
  });

  closeBtn.addEventListener("click", hideModal);
  backdrop.addEventListener("click", hideModal);
  modal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideModal();
  });

  renderHeader();
}

// --- Nav wiring & initial render ---

function initNav() {
  const home = document.getElementById("nav-home");
  const navCal = document.getElementById("nav-calendar");
  const navSettings = document.getElementById("nav-settings");
  if (home)
    home.addEventListener("click", (e) => {
      e.preventDefault();
      if (!state.startDate) {
        renderWelcome();
      } else {
        renderDay(computeCurrentDay());
      }
    });
  if (navCal)
    navCal.addEventListener("click", (e) => {
      e.preventDefault();
      renderCalendar();
    });
  if (navSettings)
    navSettings.addEventListener("click", (e) => {
      e.preventDefault();
      renderSettings();
    });
}

document.addEventListener("DOMContentLoaded", () => {
  initNav();
  renderHeader();
  if (!state.startDate) {
    renderWelcome();
  } else {
    renderDay(computeCurrentDay());
  }
});

