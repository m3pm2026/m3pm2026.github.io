
# M3PM background notifications

Google Apps Script accepts subscriptions in script properties. The BIAHRL sender polls the authenticated feed and connects outbound to the browser's push service. BIAHRL needs no inbound public port.

## Activate the existing Apps Script deployment

Open the conference master spreadsheet from the owner account. Choose **Extensions → Apps Script** and replace its directory script with the reviewed contents of [Code.gs](../apps_script/Code.gs). Existing script properties, including the team login configuration, should stay in place.

Add the script property WEB_PUSH_SHARED_SECRET in **Project Settings → Script properties**. Its value is already generated on BIAHRL at /data/gangadhar/m3pm-web-push/.env. From the authorized Windows workstation, this command puts only that value on the clipboard for direct pasting into the Apps Script property field.

    wsl --exec ssh -o BatchMode=yes gangadhar@biahrlsmd.iitkgp.ac.in "sed -n 's/^WEB_PUSH_SHARED_SECRET=//p' /data/gangadhar/m3pm-web-push/.env" | Set-Clipboard

In **Deploy → Manage deployments**, edit the existing conference Web App, select **New version**, and deploy it using the existing access settings. The /exec URL must stay the one already set in [config.js](../docs/config.js).

## Verify the staged BIAHRL sender and release the site

On BIAHRL, these commands verify the sender can read the newly deployed feed without sending any notifications.

    cd /data/gangadhar/m3pm-web-push
    runtime/node-v24.15.0-linux-x64/bin/node --env-file=.env web_push/server.mjs --check

The expected result is "Authenticated Apps Script push feed is available." Only then start the sender under the gangadhar account and add the user-level restart entry. Use flock around the same lock file for both the initial launch and restart entry so they cannot run duplicate senders. Keep the SQLite delivery record and existing VAPID keys across releases.

After the sender is running, enable webPushEnabled in docs/config.js and publish the GitHub Pages update. The VAPID public key is in the website configuration. The VAPID private key stays on BIAHRL.

## Test device delivery

Run npm --prefix web_push test for the local integration tests. They exercise the Apps Script handshake, selected-session timing, organizer-only alert isolation, opt-out, and the service worker with no page open.

For production acceptance, opt in on Android and on an iPhone after adding the site to its Home Screen. Select a track and turn off **Include all sessions** to receive only the chosen reminders. Wait for the confirmation that the choices are saved, close the app, and lock the phone. Verify that an authorized test announcement and the chosen reminder arrive. An organizer-only push shows a generic prompt. Organizer Login is required to read the contents, and the organizer device authorization lasts up to 24 hours before renewal.
