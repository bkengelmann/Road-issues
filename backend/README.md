# Sending reports to a Google Sheet

Free, and about 15 minutes. Reports land as rows in a Google Sheet you own, and photos go to a private Drive folder.

1. In Google Sheets, make a new blank sheet. Name it **Close Call reports**.
2. Open **Extensions > Apps Script**. Delete what's in the editor and paste all of `google-apps-script.gs`. Save.
3. Click **Deploy > New deployment**. Pick the gear, choose **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone** (this lets the app post reports; it does not share the sheet)
4. Click **Deploy**, then go through Google's permission screens for your own account.
5. Copy the **Web app URL** (ends in `/exec`) and put it in `config.js` as `endpoint`.

To change the script later, edit it, then **Deploy > Manage deployments > edit > New version**, so the URL stays the same.

Limits: Apps Script handles a few reports a minute easily (daily quotas are in the tens of thousands). If the app gets real public traffic, move to a proper database (see the main README).
