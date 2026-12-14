// Close Call: saving reports on the device, sending them to the
// collection endpoint (if one is set), and exporting them.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CCStore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DB = 'closecall';
  const STORE = 'reports';
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbp = null; reject(req.error); };
    });
    return dbp;
  }

  async function run(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  async function all() {
    const rows = (await run('readonly', (s) => s.getAll())) || [];
    return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  const get = (id) => run('readonly', (s) => s.get(id));
  const put = (r) => run('readwrite', (s) => s.put(r));
  const del = (id) => run('readwrite', (s) => s.delete(id));

  // ---------- sending ----------
  const LOCAL_ONLY = ['status', 'sent', 'sentAt', 'sendError'];
  function payload(r) {
    const out = {};
    for (const k of Object.keys(r)) if (!LOCAL_ONLY.includes(k)) out[k] = r[k];
    return out;
  }

  // Google Apps Script accepts a "simple" POST (text/plain), which avoids
  // the browser's CORS preflight. The script answers {ok:true}.
  async function send(r, cfg, fetchFn) {
    if (!cfg || !cfg.endpoint) throw new Error('No endpoint set');
    const f = fetchFn || fetch;
    const res = await f(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload(r)),
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('Server answered ' + res.status);
    // Only a clear {ok:true} counts. Apps Script answers a broken script with
    // an HTML error page (status 200), which must not mark the report sent.
    let j = null;
    try { j = await res.json(); } catch (e) { /* not JSON */ }
    if (!j || j.ok !== true) throw new Error((j && j.error) || 'Server did not confirm the report');
    r.sent = true;
    r.sentAt = new Date().toISOString();
    delete r.sendError;
    await put(r);
    return r;
  }

  // Send anything that hasn't gone yet. Stops at the first failure.
  async function flush(cfg, fetchFn) {
    if (!cfg || !cfg.endpoint) return { sent: 0, left: 0 };
    const waiting = (await all()).filter((r) => !r.sent).reverse();
    let sent = 0;
    for (const r of waiting) {
      try { await send(r, cfg, fetchFn); sent++; }
      catch (e) { r.sendError = String(e.message || e); await put(r); break; }
    }
    return { sent, left: waiting.length - sent };
  }

  // ---------- export ----------
  function mapLink(r) { return 'https://www.google.com/maps?q=' + r.lat + ',' + r.lng; }
  function list(v) { return Array.isArray(v) ? v.join('; ') : (v || ''); }

  const CSV_COLS = [
    ['Reference', (r) => r.ref],
    ['Created', (r) => r.createdAt],
    ['Latitude', (r) => r.lat],
    ['Longitude', (r) => r.lng],
    ['Place', (r) => r.place],
    ['Category', (r) => r.categoryLabel || r.category],
    ['What is dangerous', (r) => r.description],
    ['What would make it safer', (r) => r.improvement],
    ['When', (r) => list(r.whenLabels || r.when)],
    ['Conditions', (r) => list(r.conditionsLabels || r.conditions)],
    ['Travel', (r) => list(r.modesLabels || r.modes)],
    ['Photo', (r) => (r.photo ? 'yes' : '')],
    ['Name', (r) => (r.contact || {}).name],
    ['Email', (r) => (r.contact || {}).email],
    ['Phone', (r) => (r.contact || {}).phone],
    ['OK to contact', (r) => ((r.contact || {}).okToContact ? 'yes' : 'no')],
    ['Status', (r) => r.status || 'new'],
    ['Map link', mapLink],
    ['Report ID', (r) => r.id]
  ];

  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // keep spreadsheets from running it as a formula
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(reports) {
    const lines = [CSV_COLS.map((c) => c[0]).join(',')];
    for (const r of reports) lines.push(CSV_COLS.map((c) => csvCell(c[1](r))).join(','));
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  function toGeoJSON(reports) {
    return {
      type: 'FeatureCollection',
      features: reports.map((r) => {
        const props = {};
        for (const [name, fn] of CSV_COLS) {
          if (name === 'Latitude' || name === 'Longitude') continue;
          props[name.toLowerCase().replace(/[^a-z0-9]+/g, '_')] = fn(r);
        }
        return { type: 'Feature', geometry: { type: 'Point', coordinates: [r.lng, r.lat] }, properties: props };
      })
    };
  }

  // Backup keeps everything, photos included, and can be imported again.
  function toBackup(reports) {
    return { app: 'close-call', version: 1, exportedAt: new Date().toISOString(), reports };
  }

  function fromBackup(obj) {
    const rows = Array.isArray(obj) ? obj : (obj && obj.reports);
    if (!Array.isArray(rows)) throw new Error('This file is not a Close Call backup.');
    return rows.filter((r) => r && r.id && typeof r.lat === 'number' && typeof r.lng === 'number');
  }

  return { all, get, put, del, send, flush, payload, toCSV, toGeoJSON, toBackup, fromBackup, csvCell, mapLink };
});
