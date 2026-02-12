# Bible in One Year

A simple web app to help you read through the Bible in 365 days with daily reflection questions and space to record **summary**, **reflection**, **application**, and **prayer**. You can also send your responses to a spiritual director via email.

## Features

- **365-day reading plan** — Whole Bible in book order, ~3–4 chapters per day
- **Daily reflection questions** — Three prompts that rotate by day
- **Journal fields** — Summary, reflection, application, and prayer (saved locally in SQLite)
- **Calendar view** — Jump to any day; days with saved entries are marked
- **Send to spiritual director** — Copy your entry or open your email client with the content pre-filled

## Setup

1. Create a virtual environment (recommended):

   ```bash
   python3 -m venv venv
   source venv/bin/activate   # Windows: venv\Scripts\activate
   ```

2. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

3. Run the app:

   ```bash
   python app.py
   ```

4. Open [http://127.0.0.1:5000](http://127.0.0.1:5000) in your browser.

## Usage

- **Day view**: Use “Previous” / “Next” or the **Calendar** to go to a day. Read the assigned passages in your Bible or app, then fill in summary, reflection, application, and prayer. Click **Save**.
- **Send to spiritual director**: On any day, click **Send to Spiritual Director**. Copy the text to paste into an email, or click **Open in email** to start a new message with the content and subject filled in. Replace the “To” address with your director’s email.

## Data

- Entries are stored in `bible1yr.db` (SQLite) in the project folder. Back up this file to keep your reflections.
- No account or server is required; everything runs locally.

## Reading plan

The plan covers all 66 books in standard order, distributing 1,189 chapters over 365 days (94 days with 4 chapters, 271 with 3). The “suggested date” on each day assumes starting January 1; you can start any time and use the day number as your guide.
