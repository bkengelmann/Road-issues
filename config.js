// Close Call settings. Edit these, nothing else needs to change.
window.CC_CONFIG = {
  appName: 'Close Call',

  // Where reports are sent. Leave blank and reports are saved on the
  // device that made them (good for trying the app out).
  // Paste a Google Apps Script web app URL here (see backend/README.md)
  // and every report also goes to your Google Sheet.
  endpoint: 'https://script.google.com/macros/s/AKfycbxWwkBPAglN8HgdTdyvodUa3aCQIZPFAT19O9YIQKFcFMCmI87Pzp0h9KSJLwGFKhlVBw/exec',

  // Map starts here the first time (Sioux Falls, SD).
  defaultCenter: [43.5446, -96.7311],
  defaultZoom: 12,

  // Search is limited to these countries (comma separated, blank = anywhere).
  countryCodes: 'us',

  // Free OpenStreetMap services. Fine for a small app; a busy public
  // launch should switch to a paid tile/search provider (see README).
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  nominatimUrl: 'https://nominatim.openstreetmap.org',

  // Aerial photos: USGS National Map imagery (public domain, no key needed,
  // US only). The sharpest tiles it serves around Sioux Falls are zoom 16,
  // so closer in the photo is enlarged and gets softer.
  aerialUrl: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
  aerialAttribution: 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>',
  aerialMaxNativeZoom: 16
};
