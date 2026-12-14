// Close Call: location search, intersection finding and street names.
// Uses OpenStreetMap's Nominatim service (max 1 request a second, no
// search-as-you-type), so every call goes through one throttled queue.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CCGeo = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const R = 6371008.8;
  const D = Math.PI / 180;

  // ---------- geometry (local flat projection, metres) ----------
  function toXY(lat, lng, lat0) { return [R * lng * D * Math.cos(lat0 * D), R * lat * D]; }
  function fromXY(x, y, lat0) { return [y / (R * D), x / (R * D * Math.cos(lat0 * D))]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // Closest points between segment p1-q1 and segment p2-q2.
  function segClosest(p1, q1, p2, q2) {
    const d1 = [q1[0] - p1[0], q1[1] - p1[1]];
    const d2 = [q2[0] - p2[0], q2[1] - p2[1]];
    const r = [p1[0] - p2[0], p1[1] - p2[1]];
    const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
    const EPS = 1e-9;
    let s, t;
    if (a <= EPS && e <= EPS) { s = 0; t = 0; }
    else if (a <= EPS) { s = 0; t = clamp(f / e, 0, 1); }
    else {
      const c = dot(d1, r);
      if (e <= EPS) { t = 0; s = clamp(-c / a, 0, 1); }
      else {
        const b = dot(d1, d2);
        const den = a * e - b * b;
        s = den !== 0 ? clamp((b * f - c * e) / den, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
        else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
      }
    }
    const c1 = [p1[0] + d1[0] * s, p1[1] + d1[1] * s];
    const c2 = [p2[0] + d2[0] * t, p2[1] + d2[1] * t];
    return [Math.hypot(c1[0] - c2[0], c1[1] - c2[1]), c1, c2];
  }

  // GeoJSON geometry -> array of lines, each line an array of [lat, lng].
  function linesFromGeojson(g) {
    if (!g || !g.coordinates) return [];
    const flip = (c) => [c[1], c[0]];
    switch (g.type) {
      case 'Point': return [[flip(g.coordinates)]];
      case 'LineString': return [g.coordinates.map(flip)];
      case 'MultiLineString':
      case 'Polygon': return g.coordinates.map((l) => l.map(flip));
      case 'MultiPolygon': return g.coordinates.flat().map((l) => l.map(flip));
      default: return [];
    }
  }

  function distM(a, b) {
    const lat0 = (a.lat + b.lat) / 2;
    const p = toXY(a.lat, a.lng, lat0), q = toXY(b.lat, b.lng, lat0);
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }

  // Where do two sets of street lines meet? Returns candidate points,
  // nearest to `center` first. Streets that come within maxMeters count.
  function findCrossings(linesA, linesB, opts) {
    const o = Object.assign({ maxMeters: 40, mergeMeters: 80, center: null }, opts || {});
    const pts = linesA.concat(linesB).flat();
    if (!pts.length || !linesA.length || !linesB.length) return [];
    const lat0 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const prep = (lines) => lines.map((l) => {
      const xy = l.map((p) => toXY(p[0], p[1], lat0));
      const segs = [];
      if (xy.length === 1) segs.push([xy[0], xy[0]]);
      for (let i = 0; i < xy.length - 1; i++) segs.push([xy[i], xy[i + 1]]);
      return segs.map(([a, b]) => ({ a, b,
        minx: Math.min(a[0], b[0]) - o.maxMeters, maxx: Math.max(a[0], b[0]) + o.maxMeters,
        miny: Math.min(a[1], b[1]) - o.maxMeters, maxy: Math.max(a[1], b[1]) + o.maxMeters }));
    }).flat();
    const A = prep(linesA), B = prep(linesB);
    const hits = [];
    for (const sa of A) {
      for (const sb of B) {
        // skip pairs whose padded boxes don't touch
        if (sa.maxx < sb.minx || sb.maxx < sa.minx || sa.maxy < sb.miny || sb.maxy < sa.miny) continue;
        const [d, c1, c2] = segClosest(sa.a, sa.b, sb.a, sb.b);
        if (d <= o.maxMeters) {
          const ll = fromXY((c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, lat0);
          hits.push({ lat: ll[0], lng: ll[1], dist: d });
        }
      }
    }
    hits.sort((x, y) => x.dist - y.dist);
    const kept = [];
    for (const h of hits) {
      if (!kept.some((k) => distM(k, h) < o.mergeMeters)) kept.push(h);
    }
    if (o.center) {
      const c = { lat: o.center.lat, lng: o.center.lng };
      kept.sort((x, y) => distM(x, c) - distM(y, c));
    }
    return kept.map((h) => ({ lat: round6(h.lat), lng: round6(h.lng), dist: h.dist }));
  }

  function round6(n) { return Math.round(n * 1e6) / 1e6; }

  // "41st St & Louise Ave, Sioux Falls" -> {a, b, city}
  function parseIntersection(q) {
    let s = String(q || '').trim();
    let city = '';
    const ci = s.indexOf(',');
    if (ci > 0) { city = s.slice(ci + 1).trim(); s = s.slice(0, ci).trim(); }
    const m = s.match(/^(.+?)\s*(?:&|@|\/|\+|\band\b|\bat\b|\bx\b)\s*(.+)$/i);
    if (!m) return null;
    const a = m[1].trim(), b = m[2].trim();
    if (!a || !b) return null;
    // "123 Main St" is a street address, not an intersection
    if (/^\d+\s+\S/.test(a) && !/^\d+(st|nd|rd|th)\b/i.test(a)) return null;
    return { a, b, city };
  }

  function tidy(s) { return String(s).trim().replace(/\s+/g, ' '); }

  function townOf(a) {
    return a.city || a.town || a.village || a.hamlet || a.municipality || a.county || '';
  }

  function shortLabel(r) {
    const a = r.address || {};
    const first = r.name || [a.house_number, a.road].filter(Boolean).join(' ') ||
      String(r.display_name || '').split(',')[0];
    const town = townOf(a);
    return town && town !== first ? first + ', ' + town : first;
  }

  // ---------- network (throttled, 1 request a second) ----------
  let last = 0;
  let chain = Promise.resolve();
  const GAP = 1100;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function throttled(fn) {
    const p = chain.then(async () => {
      const wait = Math.max(0, last + GAP - Date.now());
      if (wait) await sleep(wait);
      last = Date.now();
      return fn();
    });
    chain = p.catch(() => {});
    return p;
  }

  async function get(opt, path, params) {
    const base = (opt && opt.nominatimUrl) || 'https://nominatim.openstreetmap.org';
    const usp = new URLSearchParams(Object.assign({ 'accept-language': 'en' }, params));
    const url = base + path + '?' + usp.toString();
    const f = (opt && opt.fetch) || fetch;
    return throttled(async () => {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), (opt && opt.timeoutMs) || 12000) : null;
      try {
        const res = await f(url, ctl ? { signal: ctl.signal } : {});
        if (!res.ok) throw new Error('Search service answered ' + res.status);
        return await res.json();
      } finally { if (timer) clearTimeout(timer); }
    });
  }

  const HAS_DIR = /^(n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?\s/i;

  // Do these street lines mostly run north-south?
  function runsNorthSouth(lines) {
    let ns = 0, ew = 0;
    for (const l of lines) {
      for (let i = 0; i < l.length - 1; i++) {
        ns += Math.abs(l[i + 1][0] - l[i][0]);
        ew += Math.abs(l[i + 1][1] - l[i][1]) * Math.cos(l[i][0] * D);
      }
    }
    return ns > ew;
  }

  function viewboxParam(vb) { return vb ? vb.join(',') : null; } // [west, north, east, south]

  async function intersection(parts, opt) {
    const run = async (name) => {
      const p = {
        format: 'jsonv2', q: parts.city ? name + ', ' + parts.city : name,
        polygon_geojson: 1, polygon_threshold: 0.00002, limit: 40, dedupe: 0, layer: 'address'
      };
      if (opt.countryCodes) p.countrycodes = opt.countryCodes;
      if (opt.viewbox) { p.viewbox = viewboxParam(opt.viewbox); p.bounded = parts.city ? 0 : 1; }
      const rows = await get(Object.assign({}, opt, { timeoutMs: 20000 }), '/search', p);
      return (rows || [])
        .filter((r) => r.category === 'highway' || (r.geojson && /Line/.test(r.geojson.type)))
        .flatMap((r) => linesFromGeojson(r.geojson));
    };
    let la = await run(parts.a);
    if (!la.length) return [];
    let lb = await run(parts.b);
    if (!lb.length) return [];
    let hits = findCrossings(la, lb, { center: opt.center });
    // OSM often names the stretch you mean "South Louise Avenue" while a
    // search for "Louise Ave" only returns pieces named exactly that, far
    // away. If the streets don't meet, try the direction prefixes that fit
    // the way the street runs, one at a time, and stop at the first hit.
    if (!hits.length) {
      for (const side of ['b', 'a']) {
        const name = parts[side];
        if (HAS_DIR.test(name)) continue;
        const lines = side === 'a' ? la : lb;
        for (const dir of runsNorthSouth(lines) ? ['South', 'North'] : ['West', 'East']) {
          const more = await run(dir + ' ' + name);
          if (!more.length) continue;
          if (side === 'a') la = la.concat(more); else lb = lb.concat(more);
          hits = findCrossings(la, lb, { center: opt.center });
          if (hits.length) break;
        }
        if (hits.length) break;
      }
    }
    const label = tidy(parts.a) + ' & ' + tidy(parts.b) + (parts.city ? ', ' + tidy(parts.city) : '');
    return hits.slice(0, 5).map((h) => ({ lat: h.lat, lng: h.lng, label, full: label, kind: 'intersection' }));
  }

  // Find an address, place or intersection. Returns [{lat, lng, label, full, kind}].
  async function search(q, opt) {
    opt = opt || {};
    const text = tidy(q);
    if (!text) return [];
    const inter = parseIntersection(text);
    if (inter) {
      // The street lookups ask for whole street shapes, which can be slow
      // or refused. If they fail, still try a plain search below.
      let hits = [];
      try { hits = await intersection(inter, opt); } catch (e) { hits = []; }
      if (hits.length) return hits;
    }
    const p = { format: 'jsonv2', q: text, limit: 6, addressdetails: 1 };
    if (opt.countryCodes) p.countrycodes = opt.countryCodes;
    if (opt.viewbox) { p.viewbox = viewboxParam(opt.viewbox); p.bounded = 0; }
    const rows = await get(opt, '/search', p);
    return (rows || []).filter((r) => isFinite(+r.lat) && isFinite(+r.lon) && r.lat !== undefined).map((r) => ({
      lat: round6(+r.lat), lng: round6(+r.lon), label: shortLabel(r), full: r.display_name, kind: 'place'
    }));
  }

  // Street name for a spot. Returns {short, full}.
  async function reverse(lat, lng, opt) {
    const r = await get(opt || {}, '/reverse', { format: 'jsonv2', lat, lon: lng, zoom: 17, addressdetails: 1 });
    if (!r || r.error) return { short: '', full: '' };
    const a = r.address || {};
    const road = a.road || a.pedestrian || a.footway || a.cycleway || r.name || '';
    const town = townOf(a);
    const short = road ? 'Near ' + road + (town ? ', ' + town : '') : (town || String(r.display_name || '').split(',')[0]);
    return { short, full: r.display_name || short };
  }

  function _resetThrottle() { last = 0; chain = Promise.resolve(); }

  return { segClosest, linesFromGeojson, findCrossings, parseIntersection, shortLabel,
    search, reverse, distM, _resetThrottle };
});
