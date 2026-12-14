// Close Call settings. Edit these, nothing else needs to change.
window.CC_CONFIG = {
  appName: 'Close Call',

  // Where reports are sent. Leave blank and reports are saved on the
  // device that made them (good for trying the app out).
  // Paste a Google Apps Script web app URL here (see backend/README.md)
  // and every report also goes to your Google Sheet.
  endpoint: '',

  // Map starts here the first time (Sioux Falls, SD).
  defaultCenter: [43.5446, -96.7311],
  defaultZoom: 12,

  // Search is limited to these countries (comma separated, blank = anywhere).
  countryCodes: 'us',

  // Free OpenStreetMap services. Fine for a small app; a busy public
  // launch should switch to a paid tile/search provider (see README).
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  nominatimUrl: 'https://nominatim.openstreetmap.org'
};
