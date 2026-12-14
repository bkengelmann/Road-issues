// Close Call: screens and wiring.
(function () {
  'use strict';
  const VERSION = '1.1.0';
  const C = window.CC_CONFIG || {};
  const G = window.CCGeo;
  const S = window.CCStore;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const CATS = [
    { id: 'near_miss', label: 'Near miss', color: '#e4572e' },
    { id: 'sight', label: "Can't see traffic", color: '#7b4fb4' },
    { id: 'speed', label: 'Speeding', color: '#c2185b' },
    { id: 'signal', label: 'Signal or sign', color: '#1f7a8c' },
    { id: 'layout', label: 'Confusing lanes', color: '#d18b00' },
    { id: 'walk_bike', label: 'Walking or biking', color: '#2e8b57' },
    { id: 'backup', label: 'Backups or merging', color: '#3b5bdb' },
    { id: 'surface', label: 'Surface, ice or water', color: '#6d5a4b' },
    { id: 'other', label: 'Other', color: '#5f6368' }
  ];
  const WHEN = [
    { id: 'am_rush', label: 'Morning rush' }, { id: 'midday', label: 'Midday' },
    { id: 'pm_rush', label: 'Evening rush' }, { id: 'night', label: 'Night' },
    { id: 'weekend', label: 'Weekends' }, { id: 'always', label: 'All the time' }
  ];
  const CONDITIONS = [
    { id: 'any', label: 'Any weather' }, { id: 'rain', label: 'Rain' },
    { id: 'snow_ice', label: 'Snow or ice' }, { id: 'dark', label: 'Dark' },
    { id: 'glare', label: 'Sun glare' }, { id: 'fog', label: 'Fog' }
  ];
  const MODES = [
    { id: 'drive', label: 'Driving' }, { id: 'walk', label: 'Walking' },
    { id: 'bike', label: 'Biking' }, { id: 'truck', label: 'Truck or bus' },
    { id: 'moto', label: 'Motorcycle' }
  ];
  const LISTS = { category: CATS, when: WHEN, conditions: CONDITIONS, modes: MODES };
  const catOf = (id) => CATS.find((c) => c.id === id) || CATS[CATS.length - 1];
  const labelsOf = (name, ids) => (ids || []).map((id) => (LISTS[name].find((x) => x.id === id) || { label: id }).label);

  const state = { loc: null, place: '', placeFull: '', searchText: '', photo: null, reports: [] };

  // ---------- small helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  let toastTimer;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 3600);
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  function makeRef() {
    const A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    const rnd = new Uint8Array(5);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(rnd) : rnd.forEach((_, i) => { rnd[i] = Math.random() * 255; });
    return 'CC-' + Array.from(rnd, (b) => A[b % A.length]).join('');
  }
  const coordsText = (l) => l.lat.toFixed(5) + ', ' + l.lng.toFixed(5);
  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  // ---------- chips ----------
  function buildChips() {
    $$('.chips').forEach((box) => {
      const name = box.dataset.name;
      box.innerHTML = LISTS[name].map((o) =>
        '<button type="button" class="chip" aria-pressed="false" data-id="' + o.id + '">' +
        (name === 'category' ? '<i style="background:' + o.color + '"></i>' : '') + esc(o.label) + '</button>').join('');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        const on = b.getAttribute('aria-pressed') !== 'true';
        if (box.hasAttribute('data-single')) $$('.chip', box).forEach((x) => x.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', String(on));
        if (name === 'conditions' && on) { // "Any weather" and the specific ones don't mix
          $$('.chip', box).forEach((x) => {
            if (x !== b && (b.dataset.id === 'any' || x.dataset.id === 'any')) x.setAttribute('aria-pressed', 'false');
          });
        }
        if (name === 'when' && on) {
          $$('.chip', box).forEach((x) => {
            if (x !== b && (b.dataset.id === 'always' || x.dataset.id === 'always')) x.setAttribute('aria-pressed', 'false');
          });
        }
        clearErr(name);
        saveDraft();
      });
    });
  }
  const chipVals = (name) => $$('.chips[data-name="' + name + '"] .chip[aria-pressed="true"]').map((b) => b.dataset.id);
  function setChips(name, ids) {
    $$('.chips[data-name="' + name + '"] .chip').forEach((b) => b.setAttribute('aria-pressed', String((ids || []).includes(b.dataset.id))));
  }

  // ---------- views and steps ----------
  function show(view) {
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    if (view === 'reports') renderReports(true);
    if (view === 'report' && $('#step-map').classList.contains('active')) setTimeout(() => map.invalidateSize(), 0);
  }
  function step(name) {
    $$('#view-report .step').forEach((s) => s.classList.toggle('active', s.id === 'step-' + name));
    if (name === 'map') setTimeout(() => map.invalidateSize(), 0);
    if (name === 'form') { $('#formPlace').textContent = state.place || coordsText(state.loc); $('#step-form').scrollTop = 0; }
    if (name === 'done') $('#step-done').scrollTop = 0;
  }

  // ---------- report map ----------
  let map, pin;
  const pinIcon = L.divIcon({ className: 'pin', html: '<span class="pin-head"></span><span class="pin-stem"></span>', iconSize: [34, 48], iconAnchor: [17, 46] });

  // Street map / aerial photo switch. The choice is shared by both maps and remembered.
  const layerMaps = [];
  let baseChoice = localStorage.getItem('cc_layer') === 'aerial' ? 'aerial' : 'street';

  function addBaseLayers(m) {
    const street = L.tileLayer(C.tileUrl, { maxZoom: 19, attribution: C.tileAttribution });
    const aerial = C.aerialUrl ? L.tileLayer(C.aerialUrl, {
      maxZoom: 19, maxNativeZoom: C.aerialMaxNativeZoom || 16, attribution: C.aerialAttribution || ''
    }) : null;
    const entry = { m, street, aerial, ctl: null };
    layerMaps.push(entry);
    if (aerial) {
      const Ctl = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
          const box = L.DomUtil.create('div', 'cc-layers leaflet-bar');
          box.setAttribute('role', 'group');
          box.setAttribute('aria-label', 'Map style');
          box.innerHTML = '<button type="button" data-layer="street" aria-pressed="false">Map</button>' +
            '<button type="button" data-layer="aerial" aria-pressed="false">Aerial</button>';
          L.DomEvent.disableClickPropagation(box);
          L.DomEvent.disableScrollPropagation(box);
          box.addEventListener('click', (e) => {
            const b = e.target.closest('button[data-layer]');
            if (b) setBase(b.dataset.layer);
          });
          return box;
        }
      });
      entry.ctl = new Ctl().addTo(m);
    }
    applyBase(entry);
  }

  function applyBase(entry) {
    const useAerial = baseChoice === 'aerial' && entry.aerial;
    const on = useAerial ? entry.aerial : entry.street;
    const off = useAerial ? entry.street : entry.aerial;
    if (off && entry.m.hasLayer(off)) entry.m.removeLayer(off);
    if (!entry.m.hasLayer(on)) on.addTo(entry.m);
    entry.m.getContainer().classList.toggle('is-aerial', !!useAerial);
    if (entry.ctl) {
      entry.ctl.getContainer().querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.layer === (useAerial ? 'aerial' : 'street')));
      });
    }
  }

  function setBase(which) {
    baseChoice = which === 'aerial' ? 'aerial' : 'street';
    try { localStorage.setItem('cc_layer', baseChoice); } catch (e) { /* ignore */ }
    layerMaps.forEach(applyBase);
  }

  function initMap() {
    let last = null;
    try { last = JSON.parse(localStorage.getItem('cc_view') || 'null'); } catch (e) { /* ignore */ }
    map = L.map('map', { doubleClickZoom: false, zoomControl: true, attributionControl: true })
      .setView(last ? last.c : C.defaultCenter, last ? last.z : C.defaultZoom);
    map.zoomControl.setPosition('bottomright');
    addBaseLayers(map);
    map.on('click', (e) => setLoc(e.latlng, 'tap'));
    map.on('moveend', () => {
      const c = map.getCenter();
      localStorage.setItem('cc_view', JSON.stringify({ c: [c.lat, c.lng], z: map.getZoom() }));
    });
  }

  let revTimer = null, revSeq = 0;
  function setLoc(ll, how, label) {
    const lat = Math.round(ll.lat * 1e6) / 1e6, lng = Math.round(ll.lng * 1e6) / 1e6;
    state.loc = { lat, lng };
    if (!pin) {
      pin = L.marker([lat, lng], { draggable: true, icon: pinIcon, autoPan: true, keyboard: false }).addTo(map);
      pin.on('dragend', () => setLoc(pin.getLatLng(), 'drag'));
    } else pin.setLatLng([lat, lng]);
    if (how === 'search' || how === 'locate') map.setView([lat, lng], Math.max(map.getZoom(), 17));
    $('#toForm').disabled = false;
    $('#placeCoords').textContent = coordsText(state.loc);
    $('#mapHint').hidden = true;
    revSeq++;
    clearTimeout(revTimer);
    if (label) {
      state.place = label;
      state.placeFull = label;
      $('#placeLabel').textContent = label;
    } else {
      state.searchText = '';
      state.place = '';
      $('#placeLabel').textContent = 'Finding the street…';
      const seq = revSeq;
      revTimer = setTimeout(async () => {
        let short = '', full = '';
        try { ({ short, full } = await G.reverse(lat, lng, C)); } catch (e) { /* offline or busy */ }
        if (seq !== revSeq) return;
        state.place = short || 'Pinned spot';
        state.placeFull = full || '';
        $('#placeLabel').textContent = state.place;
        saveDraft();
      }, 800);
    }
    saveDraft();
  }

  function viewbox() {
    const b = map.getBounds().pad(0.5);
    return [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map((n) => n.toFixed(5));
  }

  async function doSearch(e) {
    e.preventDefault();
    const q = $('#q').value.trim();
    hideResults();
    if (!q) return;
    $('#q').blur();
    const btn = $('#findBtn');
    btn.disabled = true;
    btn.textContent = '…';
    try {
      const res = await G.search(q, Object.assign({}, C, { viewbox: viewbox(), center: map.getCenter() }));
      if (!res.length) toast("Couldn't find that. Try adding the city, or tap the map.");
      else if (res.length === 1) pickResult(res[0], q);
      else showResults(res, q);
    } catch (err) {
      toast("Search isn't answering right now. You can still tap the map to place the pin.");
    } finally {
      btn.disabled = false;
      btn.textContent = 'Find';
    }
  }
  function pickResult(r, q) {
    hideResults();
    setLoc({ lat: r.lat, lng: r.lng }, 'search', r.label);
    state.searchText = q;
    saveDraft();
  }
  function showResults(res, q) {
    const ul = $('#results');
    ul.innerHTML = res.map((r, i) => '<li><button type="button" data-i="' + i + '"><strong>' + esc(r.label) +
      '</strong><span>' + esc(r.kind === 'intersection' ? 'Intersection · ' + coordsText(r) : r.full) + '</span></button></li>').join('');
    ul.hidden = false;
    ul.onclick = (ev) => {
      const b = ev.target.closest('button[data-i]');
      if (b) pickResult(res[+b.dataset.i], q);
    };
  }
  function hideResults() { $('#results').hidden = true; }

  function locate() {
    if (!navigator.geolocation) { toast("This browser can't share your location."); return; }
    const btn = $('#locate');
    btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition((pos) => {
      btn.classList.remove('busy');
      setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'locate');
    }, () => {
      btn.classList.remove('busy');
      toast('Location is off for this site. Search or tap the map instead.');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }

  // ---------- photo ----------
  function readPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1280;
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h); // redrawing drops EXIF, including GPS
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a photo this browser can read')); };
      img.src = url;
    });
  }
  async function onPhoto(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      state.photo = await readPhoto(f);
      showPhoto();
    } catch (err) { toast("That photo couldn't be opened. Try a JPEG or PNG."); }
  }
  function showPhoto() {
    const img = $('#photoPreview');
    if (state.photo) { img.src = state.photo; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; }
    $('#photoRemove').hidden = !state.photo;
    $('#photoBtnText').textContent = state.photo ? 'Change photo' : 'Add a photo';
  }

  // ---------- form ----------
  const F = () => $('#reportForm').elements;
  function collect() {
    const f = F();
    return {
      category: chipVals('category')[0] || '',
      description: f.description.value.trim(),
      improvement: f.improvement.value.trim(),
      when: chipVals('when'),
      conditions: chipVals('conditions'),
      modes: chipVals('modes'),
      contact: {
        name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
        okToContact: f.okToContact.checked
      },
      website: f.website.value
    };
  }
  function validate(d) {
    const errs = {};
    if (!d.category) errs.category = 'Pick the closest match. "Other" is fine.';
    if (d.description.length < 10) errs.description = 'Tell us a little about it (a sentence is enough).';
    if (d.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contact.email)) errs.email = "That email doesn't look right.";
    if (d.contact.okToContact && !d.contact.email && !d.contact.phone) errs.okToContact = 'Add an email or phone so a reviewer can reach you.';
    return errs;
  }
  function clearErr(name) {
    const p = $('.err[data-err="' + name + '"]');
    if (p) p.textContent = '';
  }
  function showErrs(errs) {
    $$('.err').forEach((p) => { p.textContent = errs[p.dataset.err] || ''; });
    const first = $$('.err').find((p) => p.textContent);
    if (first) first.closest('.block, .field').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function submit(e) {
    e.preventDefault();
    const d = collect();
    const errs = validate(d);
    showErrs(errs);
    if (Object.keys(errs).length) return;
    const btn = $('#sendBtn');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    const report = {
      id: uuid(), ref: makeRef(), createdAt: new Date().toISOString(),
      lat: state.loc.lat, lng: state.loc.lng, place: state.place || coordsText(state.loc),
      placeFull: state.placeFull, searchText: state.searchText,
      category: d.category, categoryLabel: catOf(d.category).label,
      description: d.description, improvement: d.improvement,
      when: d.when, whenLabels: labelsOf('when', d.when),
      conditions: d.conditions, conditionsLabels: labelsOf('conditions', d.conditions),
      modes: d.modes, modesLabels: labelsOf('modes', d.modes),
      photo: state.photo || null,
      contact: d.contact,
      website: d.website || '',
      appVersion: VERSION, status: 'new', sent: false
    };
    let outcome = 'local';
    try {
      if (d.website) { outcome = C.endpoint ? 'sent' : 'local'; } // honeypot: act normal, keep nothing
      else {
        await S.put(report);
        if (C.endpoint) {
          try { await S.send(report, C); outcome = 'sent'; }
          catch (err) { outcome = 'queued'; report.sendError = String(err.message || err); await S.put(report); }
        }
      }
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Send report';
      toast("The report couldn't be saved. Check that this browser allows storage, then try again.", 6000);
      return;
    }
    btn.disabled = false;
    btn.textContent = 'Send report';
    $('#doneRef').textContent = report.ref;
    $('#doneTitle').textContent = outcome === 'sent' ? 'Report sent' : 'Report saved';
    $('#doneMsg').textContent = outcome === 'sent' ? 'It went to the review list.'
      : outcome === 'queued' ? "It's saved on this device and will send on its own once you're back online."
        : 'This preview keeps reports on this device. Find it under Reports.';
    resetForm();
    step('done');
    refreshBadge();
  }

  function resetForm() {
    $('#reportForm').reset();
    $$('.chip').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    $$('.err').forEach((p) => { p.textContent = ''; });
    state.photo = null;
    showPhoto();
    state.loc = null; state.place = ''; state.placeFull = ''; state.searchText = '';
    if (pin) { map.removeLayer(pin); pin = null; }
    $('#placeLabel').textContent = 'No spot picked yet';
    $('#placeCoords').textContent = '';
    $('#toForm').disabled = true;
    $('#q').value = '';
    $('#mapHint').hidden = false;
    localStorage.removeItem('cc_draft');
  }

  // ---------- draft (so a half-done report survives closing the app) ----------
  let draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      if (!state.loc) return;
      const d = collect();
      delete d.website;
      localStorage.setItem('cc_draft', JSON.stringify({
        loc: state.loc, place: state.place, placeFull: state.placeFull, searchText: state.searchText, form: d
      }));
    }, 250);
  }
  function restoreDraft() {
    let dr = null;
    try { dr = JSON.parse(localStorage.getItem('cc_draft') || 'null'); } catch (e) { /* ignore */ }
    if (!dr || !dr.loc) return;
    setLoc(dr.loc, 'restore', dr.place || 'Pinned spot');
    state.placeFull = dr.placeFull || '';
    state.searchText = dr.searchText || '';
    map.setView([dr.loc.lat, dr.loc.lng], Math.max(map.getZoom(), 16));
    const f = F(), d = dr.form || {};
    f.description.value = d.description || '';
    f.improvement.value = d.improvement || '';
    setChips('category', d.category ? [d.category] : []);
    setChips('when', d.when); setChips('conditions', d.conditions); setChips('modes', d.modes);
    const c = d.contact || {};
    f.name.value = c.name || ''; f.email.value = c.email || ''; f.phone.value = c.phone || '';
    f.okToContact.checked = !!c.okToContact;
  }

  // ---------- reports list and review map ----------
  let rmap = null, rlayer = null, rFitted = false;
  function initReviewMap() {
    rmap = L.map('rmap', { doubleClickZoom: false, zoomControl: true }).setView(C.defaultCenter, C.defaultZoom);
    rmap.zoomControl.setPosition('bottomright');
    addBaseLayers(rmap);
    rlayer = L.featureGroup().addTo(rmap);
  }

  function filtered() {
    const f = $('#fCat').value;
    return state.reports.filter((r) => f === 'all' || (f === 'new' ? (r.status || 'new') === 'new' : r.category === f));
  }

  async function renderReports(refit) {
    state.reports = await S.all();
    if (!rmap) initReviewMap();
    const rows = filtered();
    $('#rCount').textContent = state.reports.length === 0 ? 'Nothing reported yet'
      : rows.length + ' of ' + state.reports.length + ' report' + (state.reports.length === 1 ? '' : 's') +
        (C.endpoint ? '' : ' on this device');
    $('#rEmpty').hidden = state.reports.length > 0;
    rlayer.clearLayers();
    rows.forEach((r) => {
      const cat = catOf(r.category);
      L.circleMarker([r.lat, r.lng], {
        radius: 9, color: '#1b1d20', weight: 2, fillColor: cat.color, fillOpacity: 0.95,
        dashArray: (r.status || 'new') === 'new' ? null : '3 3'
      }).on('click', () => openDetail(r.id)).addTo(rlayer);
    });
    $('#rlist').innerHTML = rows.map((r) => {
      const cat = catOf(r.category);
      return '<li><button type="button" data-id="' + esc(r.id) + '">' +
        '<i class="dot" style="background:' + cat.color + '"></i>' +
        '<span class="rmain"><strong>' + esc(cat.label) + '</strong> · ' + esc(r.place) +
        '<span class="rdesc">' + esc(r.description) + '</span></span>' +
        '<span class="rmeta">' + esc(fmtDate(r.createdAt)) +
        ((r.status || 'new') === 'reviewed' ? '<em class="pill ok">Reviewed</em>' : '<em class="pill">New</em>') +
        (C.endpoint && !r.sent ? '<em class="pill warn">Not sent</em>' : '') + '</span></button></li>';
    }).join('');
    setTimeout(() => {
      rmap.invalidateSize();
      if ((refit || !rFitted) && rows.length) {
        rmap.fitBounds(rlayer.getBounds().pad(0.2), { maxZoom: 16 });
        rFitted = true;
      }
    }, 0);
    const unsent = state.reports.filter((r) => !r.sent).length;
    $('#outbox').hidden = !(C.endpoint && unsent);
    $('#outboxText').textContent = unsent + ' waiting to send';
    refreshBadge();
  }

  function refreshBadge() {
    S.all().then((rows) => {
      const n = rows.filter((r) => (r.status || 'new') === 'new').length;
      const b = $('#badge');
      b.hidden = !n;
      b.textContent = n > 99 ? '99+' : String(n);
    }).catch(() => {});
  }

  function row(label, val) {
    return val ? '<div class="drow"><span>' + esc(label) + '</span><p>' + esc(val) + '</p></div>' : '';
  }
  async function openDetail(id) {
    const r = await S.get(id);
    if (!r) return;
    const cat = catOf(r.category);
    const c = r.contact || {};
    const contact = [c.name, c.email, c.phone].filter(Boolean).join(' · ');
    $('#detail').innerHTML =
      '<p class="eyebrow"><i class="dot" style="background:' + cat.color + '"></i>' + esc(cat.label) + ' · ' + esc(r.ref) + '</p>' +
      '<h2 id="dTitle">' + esc(r.place) + '</h2>' +
      '<p class="muted small">' + esc(fmtDate(r.createdAt)) + ' · ' + esc(coordsText(r)) + '</p>' +
      (r.photo ? '<img class="dphoto" alt="Photo with this report" src="' + r.photo + '">' : '') +
      row("What's dangerous", r.description) +
      row('What would make it safer', r.improvement) +
      row('When', (r.whenLabels || []).join(', ')) +
      row('Conditions', (r.conditionsLabels || []).join(', ')) +
      row('Travel', (r.modesLabels || []).join(', ')) +
      row('Contact', contact ? contact + (c.okToContact ? ' (OK to contact)' : ' (did not ask to be contacted)') : '') +
      (C.endpoint ? row('Sent', r.sent ? 'Yes, ' + fmtDate(r.sentAt) : 'Not yet' + (r.sendError ? ' (' + r.sendError + ')' : '')) : '') +
      '<div class="dactions">' +
      '<button type="button" class="btn primary" data-act="status">' + ((r.status || 'new') === 'new' ? 'Mark reviewed' : 'Mark as new') + '</button>' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(S.mapLink(r)) + '">Open in Maps</a>' +
      '<button type="button" class="btn danger" data-act="delete">Delete</button></div>';
    $('#detail').onclick = async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'status') {
        r.status = (r.status || 'new') === 'new' ? 'reviewed' : 'new';
        await S.put(r);
        closeDetail();
        renderReports(false);
      } else if (b.dataset.act === 'delete') {
        if (!window.confirm('Delete report ' + r.ref + ' from this device?')) return;
        await S.del(r.id);
        closeDetail();
        renderReports(false);
        toast('Deleted ' + r.ref);
      }
    };
    $('#sheet').hidden = false;
  }
  function closeDetail() { $('#sheet').hidden = true; }

  // ---------- export / import ----------
  async function shareOrDownload(blob, name) {
    const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: name }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  async function exportAs(kind) {
    const rows = filtered();
    if (!rows.length) { toast('No reports to export.'); return; }
    if (kind === 'csv') await shareOrDownload(new Blob([S.toCSV(rows)], { type: 'text/csv' }), 'close-call-reports-' + stamp() + '.csv');
    if (kind === 'geo') await shareOrDownload(new Blob([JSON.stringify(S.toGeoJSON(rows), null, 1)], { type: 'application/geo+json' }), 'close-call-reports-' + stamp() + '.geojson');
    if (kind === 'bak') await shareOrDownload(new Blob([JSON.stringify(S.toBackup(state.reports))], { type: 'application/json' }), 'close-call-backup-' + stamp() + '.json');
  }
  async function importFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const rows = S.fromBackup(JSON.parse(await f.text()));
      const have = new Set(state.reports.map((r) => r.id));
      let added = 0;
      for (const r of rows) if (!have.has(r.id)) { r.sent = true; await S.put(r); added++; }
      toast(added ? 'Added ' + added + ' report' + (added === 1 ? '' : 's') + '.' : 'Nothing new in that file.');
      renderReports(true);
    } catch (err) { toast(err.message || "That file couldn't be read."); }
  }

  // ---------- sending queue ----------
  async function flushOutbox(manual) {
    if (!C.endpoint) return;
    const r = await S.flush(C);
    if (manual) toast(r.left ? "Couldn't reach the server. Will try again later." : 'Sent ' + r.sent + '.');
    if ($('#view-reports').classList.contains('active')) renderReports(false);
  }

  // ---------- start ----------
  function start() {
    $('#ver').textContent = VERSION;
    $('#storageNote').textContent = C.endpoint
      ? 'Reports are sent to the project\'s review list, and a copy stays on your device.'
      : 'Right now reports stay on the device they were made on. Nothing is sent anywhere.';
    $('#fCat').innerHTML = '<option value="all">All types</option><option value="new">Not reviewed</option>' +
      CATS.map((c) => '<option value="' + c.id + '">' + esc(c.label) + '</option>').join('');
    buildChips();
    initMap();
    restoreDraft();

    $$('.tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
    $('#searchForm').addEventListener('submit', doSearch);
    $('#q').addEventListener('input', () => { if (!$('#q').value) hideResults(); });
    $('#locate').addEventListener('click', locate);
    $('#toForm').addEventListener('click', () => { if (state.loc) step('form'); });
    $('#changeSpot').addEventListener('click', () => step('map'));
    $('#photo').addEventListener('change', onPhoto);
    $('#photoRemove').addEventListener('click', () => { state.photo = null; showPhoto(); });
    $('#reportForm').addEventListener('submit', submit);
    $('#reportForm').addEventListener('input', (e) => { if (e.target.name) clearErr(e.target.name); saveDraft(); });
    $('#another').addEventListener('click', () => step('map'));
    $('#seeReports').addEventListener('click', () => { step('map'); show('reports'); });
    $('#fCat').addEventListener('change', () => renderReports(true));
    $('#rlist').addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b) openDetail(b.dataset.id); });
    $('#sheetClose').addEventListener('click', closeDetail);
    $('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeDetail(); });
    $('#expCsv').addEventListener('click', () => exportAs('csv'));
    $('#expGeo').addEventListener('click', () => exportAs('geo'));
    $('#expBak').addEventListener('click', () => exportAs('bak'));
    $('#impFile').addEventListener('change', importFile);
    $('#sendNow').addEventListener('click', () => flushOutbox(true));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDetail(); hideResults(); } });

    if (!localStorage.getItem('cc_safety_ok')) {
      $('#safety').hidden = false;
      $('#safetyOk').addEventListener('click', () => { localStorage.setItem('cc_safety_ok', '1'); $('#safety').hidden = true; });
    }
    refreshBadge();
    window.addEventListener('online', () => flushOutbox(false));
    flushOutbox(false);

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  start();
  window.CloseCall = { version: VERSION, state };
})();
