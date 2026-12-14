/**
 * Close Call: receive reports into a Google Sheet.
 *
 * Paste this into Extensions > Apps Script on a new Google Sheet,
 * then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * Copy the web app URL into config.js as `endpoint`.
 *
 * Each report becomes one row on the "Reports" tab. Photos are saved as
 * JPEG files in a Drive folder named "Close Call photos" (private to you),
 * with a link in the row.
 */
const SHEET_NAME = 'Reports';
const PHOTO_FOLDER_NAME = 'Close Call photos';
const HEADERS = ['Received', 'Reference', 'Created', 'Latitude', 'Longitude', 'Place', 'Category',
  'What is dangerous', 'What would make it safer', 'When', 'Conditions', 'Travel', 'Photo',
  'Name', 'Email', 'Phone', 'OK to contact', 'Map link', 'Searched for', 'App version', 'Report ID'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const r = JSON.parse(e.postData.contents);
    if (r.website) return json_({ ok: true });                      // spam trap field was filled
    if (!r.id || typeof r.lat !== 'number' || typeof r.lng !== 'number' || !r.description) {
      return json_({ ok: false, error: 'Incomplete report' });
    }
    const sheet = sheet_();
    const last = sheet.getLastRow();
    if (last > 1) {
      const ids = sheet.getRange(2, HEADERS.length, last - 1, 1).getValues().flat();
      if (ids.indexOf(r.id) !== -1) return json_({ ok: true, ref: r.ref, duplicate: true }); // resend
    }
    let photoUrl = '';
    if (typeof r.photo === 'string' && r.photo.indexOf('data:image/jpeg;base64,') === 0 && r.photo.length < 6000000) {
      const bytes = Utilities.base64Decode(r.photo.split(',')[1]);
      const file = folder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', clip_(r.ref, 20) + '.jpg'));
      photoUrl = file.getUrl();
    }
    const c = r.contact || {};
    const list = (v) => (Array.isArray(v) ? v.join(', ') : '');
    sheet.appendRow([
      new Date(), clip_(r.ref, 20), clip_(r.createdAt, 40), r.lat, r.lng, clip_(r.place, 300),
      clip_(r.categoryLabel || r.category, 60), clip_(r.description, 2000), clip_(r.improvement, 1000),
      clip_(list(r.whenLabels), 200), clip_(list(r.conditionsLabels), 200), clip_(list(r.modesLabels), 200),
      photoUrl, clip_(c.name, 120), clip_(c.email, 200), clip_(c.phone, 40), c.okToContact ? 'yes' : 'no',
      'https://www.google.com/maps?q=' + r.lat + ',' + r.lng, clip_(r.searchText, 200),
      clip_(r.appVersion, 20), clip_(r.id, 60)
    ].map(safe_));
    return json_({ ok: true, ref: r.ref });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { /* lock was never taken */ }
  }
}

function doGet() {
  return json_({ ok: true, service: 'Close Call' });
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

function folder_() {
  const it = DriveApp.getFoldersByName(PHOTO_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER_NAME);
}

function clip_(v, n) { return String(v == null ? '' : v).slice(0, n); }

// Text that starts with = + - @ would run as a spreadsheet formula. Keep it as text.
function safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
