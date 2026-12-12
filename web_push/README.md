
# M3PM background notifications

Google Apps Script accepts subscriptions in script properties. The BIAHRL sender polls the authenticated feed and connects outbound to the browser's push service. BIAHRL needs no inbound public port.

## Activate the existing Apps Script deployment

Open the conference master spreadsheet from the owner account. Choose **Extensions → Apps Script** and replace its directory script with the reviewed contents of [Code.gs](../apps_script/Code.gs). Existing script properties, including the team login configuration, should stay in place.

Add the script property WEB_PUSH_SHARED_SECRET in **Project Settings → Script properties**. Retrieve the value from the sender's existing private environment file using the operator's approved access. Paste it directly into Script properties. The sender and Apps Script must use the same value.

In **Deploy → Manage deployments**, edit the existing conference Web App, select **New version**, and deploy it using the existing access settings. The /exec URL must stay the one already set in [config.js](../docs/config.js).

## Verify the sender and release the site

On the approved sender host, run this check from the sender project directory.

    node --env-file=.env web_push/server.mjs --check

The expected result is "Authenticated Apps Script push feed is available." Only then start the sender under the gangadhar account and add the user-level restart entry. Use flock around the same lock file for both the initial launch and restart entry so they cannot run duplicate senders. Keep the SQLite delivery record and existing VAPID keys across releases.

After the sender is running, enable webPushEnabled in docs/config.js and publish the GitHub Pages update. The VAPID public key is in the website configuration. The VAPID private key stays on BIAHRL.

## Test device delivery

Run npm --prefix web_push test for the local integration tests. They exercise the Apps Script handshake, selected-session timing, organizer-only alert isolation, opt-out, and the service worker with no page open.

For production acceptance, opt in on Android and on an iPhone after adding the site to its Home Screen. Select a track and turn off **Include all sessions** to receive only the chosen reminders. Wait for the confirmation that the choices are saved, close the app, and lock the phone. Verify that an authorized test announcement and the chosen reminder arrive. An organizer-only push shows a generic prompt. Organizer Login is required to read the contents, and the organizer device authorization lasts up to 24 hours before renewal.

For a private phone test, opt in on the intended device and open **Alerts → Preview alert → Show phone test code**. The device owner can share the short-lived code with the operator and then close the app and lock the phone. From the authorized sender host, run:

    node --env-file=.env web_push/server.mjs --test-code <code>

The command rejects unmatched or ambiguous codes. The sender reports whether the browser push service accepted the message. The device owner confirms whether the phone displayed it.
