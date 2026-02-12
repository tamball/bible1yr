"""
Bible-in-One-Year reading plan generator.
Distributes all 1,189 chapters across 365 days (~3–4 chapters per day) in book order.
"""

# (book_name, chapter_count) in standard Protestant canon order
BOOKS = [
    ("Genesis", 50), ("Exodus", 40), ("Leviticus", 27), ("Numbers", 36),
    ("Deuteronomy", 34), ("Joshua", 24), ("Judges", 21), ("Ruth", 4),
    ("1 Samuel", 31), ("2 Samuel", 24), ("1 Kings", 22), ("2 Kings", 25),
    ("1 Chronicles", 29), ("2 Chronicles", 36), ("Ezra", 10), ("Nehemiah", 13),
    ("Esther", 10), ("Job", 42), ("Psalms", 150), ("Proverbs", 31),
    ("Ecclesiastes", 12), ("Song of Solomon", 8), ("Isaiah", 66), ("Jeremiah", 52),
    ("Lamentations", 5), ("Ezekiel", 48), ("Daniel", 12), ("Hosea", 14),
    ("Joel", 3), ("Amos", 9), ("Obadiah", 1), ("Jonah", 4), ("Micah", 7),
    ("Nahum", 3), ("Habakkuk", 3), ("Zephaniah", 3), ("Haggai", 2),
    ("Zechariah", 14), ("Malachi", 4), ("Matthew", 28), ("Mark", 16),
    ("Luke", 24), ("John", 21), ("Acts", 28), ("Romans", 16),
    ("1 Corinthians", 16), ("2 Corinthians", 13), ("Galatians", 6),
    ("Ephesians", 6), ("Philippians", 4), ("Colossians", 4),
    ("1 Thessalonians", 5), ("2 Thessalonians", 3), ("1 Timothy", 6),
    ("2 Timothy", 4), ("Titus", 3), ("Philemon", 1), ("Hebrews", 13),
    ("James", 5), ("1 Peter", 5), ("2 Peter", 3), ("1 John", 5),
    ("2 John", 1), ("3 John", 1), ("Jude", 1), ("Revelation", 22),
]


def build_plan():
    """Build list of (day_number, passages) for 365 days. Each passage is (book, start_ch, end_ch)."""
    plan = []
    total_chapters = sum(c for _, c in BOOKS)
    assert total_chapters == 1189, "Expected 1189 chapters"

    # Flatten to (book, chapter) for each chapter
    flat = []
    for book, count in BOOKS:
        for ch in range(1, count + 1):
            flat.append((book, ch))

    # Distribute over 365 days: first 89 days get 4 chapters, rest get 3
    n_four = 89  # 89*4 + 276*3 = 356 + 828 = 1184... need 5 more. So 94 days with 4, 271 with 3: 94*4+271*3 = 376+813 = 1189
    n_four = 94
    n_three = 365 - n_four
    idx = 0
    for day in range(1, 366):
        if day <= n_four:
            take = 4
        else:
            take = 3
        chunk = flat[idx : idx + take]
        idx += take
        # Group consecutive chapters from same book into ranges
        passages = []
        for book, ch in chunk:
            if passages and passages[-1]["book"] == book and passages[-1]["end"] == ch - 1:
                passages[-1]["end"] = ch
            else:
                passages.append({"book": book, "start": ch, "end": ch})
        plan.append({"day": day, "passages": passages})
    return plan


def get_plan():
    """Return the full 365-day plan."""
    return build_plan()
