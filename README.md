# School Aid

An offline Windows study app for courses, deadlines, Moodle calendar sync, PDF and EPUB reading, flashcards, practice quizzes, and study guides.

## Install

1. Download the latest `School-Aid-Setup` installer from [Releases](../../releases/latest) and run it.
2. Because School Aid is an unsigned open-source build, Windows SmartScreen may show **Windows protected your PC**. Click **More info**, then **Run anyway**.
3. Pick an install folder and finish setup. No administrator password is required.

Installed copies check for new versions automatically from GitHub Releases, download updates in the background, and install them when you restart or quit. You can also check manually under **Settings → Updates**.

## What's inside

- **Courses & Deadlines:** Track courses, assignments, exams, quizzes, readings, projects, subtasks, notes, and attached files across a Dashboard, Calendar, and Assignments list.
- **10 Color Themes:** 5 Dark (`Midnight`, `Crimson`, `Forest`, `Ocean`, `Plum`) and 5 Light (`Daylight`, `Rose`, `Sage`, `Sky`, `Lavender`) themes under **Settings**.
- **Built-in Reader & Library:** Import PDF, EPUB, text, and Markdown readings. Highlight passages in four colors, add reading notes and bookmarks, and run full-text search across your library.
  - Scanned (image-only) PDFs open in the reader, but have no searchable text for Study Studio.
  - Copy-protected (DRM) ebooks are not supported.

## Moodle Sync

School Aid connects using Moodle's official `.ics` calendar export — it never asks for your school username or password and never scrapes web pages.

1. In Moodle, open **Calendar → Import or export calendars → Export calendar**.
2. Pick **All events** and **Recent and next 60 days**, then click **Get calendar URL**.
3. In School Aid, open **Moodle Sync**, paste the URL, and click **Connect**.

Syncing runs on startup and every two hours while the app is open. Updated due dates refresh automatically while your own notes, statuses, and subtasks stay intact. If your school blocks calendar links, export an `.ics` file in your browser and use **Import an .ics file instead**.

## Study Studio

Open Study Studio from any course, reading, or assignment to create:

- **Study guides & printable study packets** (with writing lines and an answer key on its own page; print or save as PDF).
- **Spaced-repetition flashcards** (SM-2 scheduling; press **Space** to flip and **1–4** to rate).
- **Practice quizzes** (multiple-choice, fill-in-the-blank, and short-answer questions with missed-question retries and score history).

Everything works offline with **Make it here**. You can also use **Copy a study prompt → Import the reply** with any regular chat subscription (free or `$20/month`), or connect an API key below.

## External API Connector (Optional)

Under **Settings → Connectors**, open **Setup guides (Gemini, Claude, ChatGPT)** and click **Fill settings** on your preferred tab to populate the endpoint, format, model ID, and headers automatically (without wiping any saved key). Saved keys are encrypted to your Windows account (DPAPI), and nothing is sent until you start a request by hand.

### Google Gemini (Google AI Studio — Free Tier Available)

1. Open [aistudio.google.com/apikey](https://aistudio.google.com/apikey), sign in with your Google account, and click **Create API key** (no credit card required for the Free Tier).
2. **Free tier limits & data use:** Free Tier usage is rate-limited by RPM, TPM, and RPD (check live quotas at [aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit)). On the Free Tier, Google may review and use prompts and responses to improve its products; linking a billing account for the Paid Tier turns off product-improvement training on API data and raises limits.
3. In **Settings → Connectors**, pick **Gemini → Fill settings** (or enter manually):
   - **Request format:** `Generate Content`
   - **Endpoint URL:** `https://generativelanguage.googleapis.com/v1beta`
   - **Model ID:** `gemini-3.8-flash` *(recommended)*, `gemini-3.1-flash-lite`, or `gemini-helium`
   - **More options → Key header:** `x-goog-api-key` *(Extra headers blank)*
4. Paste your API key and click **Save and test**.

### Claude (Anthropic Console — $5–$10 Prepaid)

1. A regular **$20/month** `claude.ai` subscription does **not** include API credits. Open [console.anthropic.com](https://console.anthropic.com/), go to **Settings → Billing → Buy credits**, and load **$5–$10** with **Auto-reload OFF** (and an optional spend limit under **Limits**).
2. Open **API Keys → Create Key**, copy your `sk-ant-...` key (shown once). Anthropic does not train on API data by default.
3. In **Settings → Connectors**, pick **Claude → Fill settings** (or enter manually):
   - **Request format:** `Messages`
   - **Endpoint URL:** `https://api.anthropic.com/v1`
   - **Model ID:** `claude-haiku-5-5` *(recommended, best value)* or `claude-sonnet-5-6` *(deeper explanations)*
   - **More options → Extra headers:** `anthropic-version: 2023-06-01` *(Key header blank)*
4. Paste your API key and click **Save and test**.

### ChatGPT (OpenAI Platform — $5–$10 Prepaid)

1. A regular **$20/month** ChatGPT Plus subscription does **not** include API credits. Open [platform.openai.com/api-keys](https://platform.openai.com/api-keys) (and **Settings → Billing**), load **$5–$10** with **Auto-reload OFF**, and set a monthly **Usage limit** under **Limits**.
2. Click **Create new secret key** and copy your `sk-...` key (shown once). OpenAI does not train on API data by default.
3. In **Settings → Connectors**, pick **ChatGPT → Fill settings** (or enter manually):
   - **Request format:** `Chat Completions`
   - **Endpoint URL:** `https://api.openai.com/v1`
   - **Model ID:** `gpt-6-luna` *(recommended, best value)*, `gpt-6.1-terra`, or `gpt-6.2-sol`
   - **More options:** leave both blank
4. Paste your API key and click **Save and test**.

### Free No-API-Key Fallback

To use any regular free or `$20/month` chat plan without API billing, open **Study Studio**, choose **Copy a study prompt**, paste it into Gemini, Claude, or ChatGPT, copy the full reply, and click **Import the reply** in School Aid.

## Privacy & Local Data

- **Zero accounts, zero developer servers, zero telemetry.**
- Everything is stored locally on your PC in `%APPDATA%\SchoolAid` (`school-aid.db` and `library/`).
- Saved Moodle calendar URLs and connector API keys are encrypted to your Windows account via DPAPI.
- **Back up:** Close School Aid and copy `%APPDATA%\SchoolAid`. (Encrypted secrets must be re-entered on another PC.)
- **Uninstall & full removal:** Uninstalling removes the app but keeps `%APPDATA%\SchoolAid` so your work stays safe. Delete `%APPDATA%\SchoolAid` by hand to remove all local data.

Read the full [Privacy Notice](PRIVACY.md) for every detail on storage and optional network requests.

## Legal & License

- [MIT License](LICENSE)
- [Privacy Notice](PRIVACY.md)
- [Terms of Use & Disclaimers](TERMS.md)
- [Third-Party Notices](THIRD_PARTY_NOTICES.md)

The Privacy Notice, Terms of Use, and Third-Party Notices are also readable offline inside the app under **Settings → About**.

## Building from source

Requires Windows and Node.js 22+.

```powershell
npm install
npm start
```

Run tests and build the Windows installer:

```powershell
npm test
npm run dist
```
