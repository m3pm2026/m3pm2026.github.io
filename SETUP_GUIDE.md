# M3PM 2026 Setup Guide (Google Drive Sheet + Apps Script + GitHub Pages)

Follow these steps once to make the search web app live and continuously updatable from Google Sheets.

## Step 1: Upload Master Database to Google Drive

1. Sign in to your Google Drive account (`<your Google account>`).
2. Upload `master_sheet/M3PM_2026_Master_Database.xlsx`.
3. Open the uploaded file in Google Sheets and click **File -> Save as Google Sheets** so it becomes a native Google Sheet (you can delete the raw `.xlsx` copy afterward).

## Step 2: Activate Live Sync with the Volunteer Sheet

1. Make sure you completed **File -> Save as Google Sheets** first (confirm the green `.XLSX` badge next to the title at the top is gone; `IMPORTRANGE` does not run in `.XLSX` preview/compatibility mode).
2. Open the `Volunteer_Live_Mirror` tab in the native Google Sheet.
3. Because Excel does not have `IMPORTRANGE`, `.xlsx` conversion can store `A2` as plain text or `_xlfn.IMPORTRANGE`. Clear cell `A2`, paste this exact formula, and press **Enter**:
   ```text
   =IMPORTRANGE("1VFywA_8bWWhjopQOidiI3M7KxG96Ms_IigQet8K9I-M", "A1:G200")
   ```
4. Cell `A2` will display `#REF!`. Do **not** double-click into edit mode; single-click or hover your mouse over `A2` until the popup card appears with the blue **Allow access** button, then click **Allow access**.
5. Confirm that all rows from the official Volunteer Google Sheet immediately populate starting at row 2. From now on, whenever task heads fill in co-volunteer names or phone numbers in the original volunteer sheet, `Volunteer_Live_Mirror` updates automatically.

## Step 3: Deploy the Google Apps Script Backend

1. Inside the Master Google Sheet, click **Extensions -> Apps Script**.
2. Delete any placeholder code in `Code.gs` and paste the full contents of `apps_script/Code.gs`.
3. Click **Project Settings** (gear icon on the left) -> **Script Properties -> Add script property**:
   - **Property:** `VOLUNTEER_OPS_PIN`
   - **Value:** Choose a strong team PIN (for example, `M3PM-OPS-2026`).
4. Click **Deploy -> New deployment**:
   - **Select type:** Web app
   - **Description:** `M3PM 2026 Directory API`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Click **Deploy**, authorize permissions when prompted, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

## Step 4: Connect the Web App URL to the Frontend

1. Open `docs/config.js` and paste your Web app URL into `appsScriptUrl`:
   ```js
   appsScriptUrl: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
   ```
2. (Optional quick test before editing `config.js`): Open the app, click **Ops PIN**, expand **Backend Endpoint (Optional Override)**, paste the Web app URL, and enter your PIN.

## Step 5: Publish to GitHub Pages

1. Repository: `m3pm2026/m3pm2026.github.io` (inside the `m3pm2026` organization).
2. Verify `git status` shows `master_sheet/` is ignored and never staged.
3. Commit and push `docs/`, `scripts/`, `apps_script/`, `.gitignore`, `README.md`, and `SETUP_GUIDE.md`.
4. In GitHub repository **Settings -> Pages**:
   - **Source:** Deploy from a branch
   - **Branch:** `main` | **Folder:** `/docs`
5. GitHub Pages gives you one permanent link (`https://m3pm2026.github.io/`).

## Step 6: Pin to Mobile Home Screen

- **Android (Chrome):** Open the permanent link -> tap the three-dot menu -> **Add to Home screen** / **Install app**.
- **iPhone / iPad (Safari):** Open the permanent link -> tap **Share** -> **Add to Home Screen**.

## Updating Data During the Conference

- **Volunteers / Phone numbers / Roles:** Edit the original Volunteer Google Sheet (or the `People` tab in the Master Google Sheet). Users get the update the next time they open the app or tap **Sync**.
- **Schedule / Speakers / Venues:** Edit the `Schedule`, `People`, or `Venues_Info` tabs directly in the Master Google Sheet. In `Venues_Info`, use the `coordinates` column (for example, `22.3164, 87.3106`) or `map_url` (direct Google Maps link) to update the map pin button on each venue card.
- **Adding Attendees / Presenters List:** Add an `Attendees` (or `Participants`) tab to your Master Google Sheet (matching the generated template in `master_sheet/M3PM_2026_Master_Database.xlsx`) with columns `name`, `paper_id`, `paper_title`, `presentation_type`, `registration_status`, `department_or_affiliation`, `institute`, `phone`, `email`, `linkedin_url`, `scholar_url`, `photo_url`, `public_notes`, `ops_notes`. Set `registration_status` to `Registered` (or `Yes`) or `Unregistered` (or `No`) to switch each person's card badge between a green tick (`Registered`), red cross (`Unregistered`), or neutral `R` (`Pending`). They appear strictly under the **Attendees** tab while keeping phone and email gated behind **Organizer Login**.
- **Adding Volunteer & Participant Photos, LinkedIn & Google Scholar Profiles:** Paste direct `https://...` URLs (or Google Drive share links set to "Anyone with the link can view") in Column H (`Photo URL`) of the Volunteer Google Sheet (update `IMPORTRANGE` range from `A1:G200` to `A1:H200` if using Column H), or in `photo_url`, `linkedin_url`, and `scholar_url` columns on `People` / `Participants`.
- **Organizer & Volunteer Login:** Users sign in with their email address and the common team password (`VOLUNTEER_OPS_PIN` or `TEAM_LOGIN_PASSWORD` in Apps Script Properties). Set `STRICT_EMAIL_ALLOWLIST` to `true` if you only want emails listed in the sheet (or `authorized_emails` in `Config`) to unlock contacts; logins are recorded in `Access_Log`.
- **Live Broadcasts & Announcements:** Any organizer or volunteer signed in via **Organizer Login** can tap **Broadcast** (in the green Organizer banner) or **Alerts** to send live announcements to either **Everyone (All Attendees, Speakers & Team)** or **Organizers & Volunteers Only**. Broadcasts are stored in the `Broadcasts` tab (auto-created on first send), polled automatically every 60 seconds, and shown as live banners/popups without exposing organizer-only broadcasts in Public mode. Tap **Hide** inside **Alerts & Announcements** (or set `active` to `no` in the `Broadcasts` sheet tab) to remove an announcement.
- **Main Volunteer Roles & Responsibilities:** Add rows to the `Roles_Responsibilities` tab in your Master Google Sheet with columns `person_name`, `group_name`, `day_or_phase` (for example, `Pre-Conference`, `Day 1`, `All Days`), `responsibility`, and `notes` (or put multiline / `|`-separated items in a `responsibilities` column on `People`). Every main volunteer card and volunteer group card displays a clipboard icon that opens a popup window listing their full conference duties.
- **Updating the Apps Script code:** Whenever `apps_script/Code.gs` is updated, open the Master Google Sheet in an **Incognito window** signed in only with `<your Google account>` (if multiple Google accounts cause a "/u/1/" Apps Script open error), copy `apps_script/Code.gs` into Apps Script, and go to **Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy** so the exact same Web app URL stays active.
