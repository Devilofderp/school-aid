# Privacy Notice

*Effective date: December 2026*

School Aid is a local-first Windows desktop application. It runs on your computer without developer-operated servers, user accounts, or analytics.

## 1. No Developer Servers, Accounts, or Telemetry

- School Aid does not require an account or sign-in.
- The developer does not collect, receive, or store your courses, readings, notes, highlights, study sets, calendar feeds, API keys, or usage analytics.
- School Aid does not include crash reporters, tracking pixels, advertising SDKs, or telemetry.

## 2. Local Data Storage

All data you create or import stays on your PC in `%APPDATA%\SchoolAid`:

- `school-aid.db` — an SQLite database storing your courses, assignments, exams, calendar sync metadata, reading notes, highlights, bookmarks, study guides, flashcards, quizzes, and app preferences.
- `library/` — local copies of PDFs, EPUBs, text/Markdown readings, and attached files or pasted images that you add to School Aid.

You can open this folder at any time from **Settings → About → Open folder**.

## 3. How Secrets Are Protected on Your PC

Saved credentials are encrypted using Windows Data Protection API (DPAPI) via Electron's `safeStorage` before being written to `school-aid.db`:

- Saved **Moodle calendar URLs** (which contain your private calendar token).
- Saved **External API connector keys** and **extra headers**.

Because DPAPI ties encryption to your Windows user account, encrypted secrets cannot be read on another computer or under a different Windows user profile. If you move your data folder to another PC, your courses and readings stay intact, and you simply re-enter any calendar URL or API key.

In the interface and error messages, School Aid masks saved API keys (showing at most the last four characters), shows only the host name of a connected calendar URL, and scrubs tokens and keys before displaying or saving error messages.

## 4. Optional Outbound Network Requests

School Aid works completely offline. It makes outbound network requests in only three situations:

1. **Automatic update checks (installed builds only):** Installed copies check GitHub Releases (`github.com/Devilofderp/school-aid`) when the app starts, every four hours while open, and when you click **Check for updates** in **Settings → Updates**. If a newer release is available, it downloads in the background and installs when you restart or quit. GitHub receives standard HTTP request metadata (such as your IP address and user agent) governed by GitHub's privacy policy.
2. **Moodle calendar sync (only if you connect a calendar URL):** When you paste a Moodle `.ics` export URL in **Moodle Sync**, School Aid fetches that URL (`credentials: 'omit'`) when the app opens, every two hours while open (when auto-sync is enabled), and whenever you click **Sync now**. School Aid never asks for your school username or password. Importing a downloaded `.ics` file makes zero network requests.
3. **External API connector (only if you configure one and trigger it by hand):** Nothing is sent unless you enter an endpoint URL and model ID in **Settings → Connectors** and explicitly click **Save and test** or start a **Use a connector** request in **Study Studio**. Requests are sent directly from your PC (`credentials: 'omit'`, `redirect: 'manual'`) to the `https://` endpoint you entered (or `http://localhost` for a local service). That third-party service receives the prompt and selected reading or note excerpts you chose to send, and handles them under its own privacy policy and terms. School Aid never proxies or inspects those requests.

## 5. Browser Sandboxing & External Links

- The app window runs with process sandboxing, context isolation, no Node integration in the renderer, and a strict Content Security Policy.
- All browser permission requests (camera, microphone, geolocation, notifications, and similar permissions) are denied automatically.
- Clicking an `http://` or `https://` link inside a study guide or notice opens it in your default web browser.

## 6. Backups, Uninstalling, and Deleting Your Data

- **Back up:** Close School Aid and copy `%APPDATA%\SchoolAid`.
- **Uninstall:** Running the Windows uninstaller removes the School Aid program files, but intentionally leaves `%APPDATA%\SchoolAid` untouched so you do not lose coursework by accident.
- **Remove all local data:** Close School Aid, uninstall it if desired, and delete the `%APPDATA%\SchoolAid` folder.
