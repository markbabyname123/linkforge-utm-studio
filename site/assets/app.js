/* LinkForge UTM Studio: client-side app. Nothing is sent to a server. */
(function () {
  'use strict';

  var STORE_KEY = 'linkforge_utm_sheet_v1';
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_term', 'utm_content'];

  var PRESETS = [
    { id: 'google_ads', label: 'Google Ads', source: 'google', medium: 'cpc' },
    { id: 'meta_ads', label: 'Meta Ads', source: 'facebook', medium: 'paid_social' },
    { id: 'x', label: 'X / Twitter', source: 'x', medium: 'social' },
    { id: 'linkedin', label: 'LinkedIn', source: 'linkedin', medium: 'social' },
    { id: 'email', label: 'Email Newsletter', source: 'newsletter', medium: 'email' },
    { id: 'youtube', label: 'YouTube', source: 'youtube', medium: 'video' },
    { id: 'podcast_qr', label: 'Podcast / QR', source: 'podcast', medium: 'qr' }
  ];

  /* ---------------- helpers ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }
  function flash(btn, label) {
    if (!btn) return;
    var old = btn.dataset.label || btn.textContent;
    btn.dataset.label = old;
    btn.textContent = label;
    setTimeout(function () { btn.textContent = old; }, 1400);
  }

  /* Naming hygiene: trim, lowercase, collapse spaces to the chosen separator,
     drop characters that are awkward in URLs, collapse repeated separators. */
  function sanitizeTag(raw, opts) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    if (!opts || !opts.hygiene) return s;
    var sep = opts.separator === '-' ? '-' : '_';
    if (s.normalize) s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    s = s.toLowerCase();
    s = s.replace(/\s+/g, sep);
    s = s.replace(/[^a-z0-9._~+-]/g, '');
    var rep = sep === '_' ? /_+/g : /-+/g;
    s = s.replace(rep, sep);
    s = s.replace(/^[_\-.]+|[_\-.]+$/g, '');
    return s;
  }

  /* Parse a destination. Returns {url} or {error}. Fragment (#...) and existing
     query parameters are kept by the URL API. */
  function parseDestination(raw) {
    var s = String(raw || '').trim();
    if (!s) return { error: 'Add a destination URL to get started.' };
    var addedScheme = false;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^:/?#]+\.[^:/?#]+:\d+/.test(s)) {
        return { error: 'Only http:// and https:// destinations are supported.' };
      }
      s = 'https://' + s.replace(/^\/+/, '');
      addedScheme = true;
    }
    var u;
    try { u = new URL(s); } catch (e) { return { error: 'That destination is not a valid URL. Example: https://example.com/pricing' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: 'Only http:// and https:// destinations are supported.' };
    if (!u.hostname || (u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost')) {
      return { error: 'The destination needs a full domain, such as example.com.' };
    }
    return { url: u, addedScheme: addedScheme };
  }

  /* Build a tagged URL. tags = {utm_source:..., ...}. Non-UTM query params and the fragment are preserved. */
  function buildTaggedUrl(destRaw, tags, opts) {
    var parsed = parseDestination(destRaw);
    if (parsed.error) return { error: parsed.error };
    var u = parsed.url;
    var notes = [];
    if (parsed.addedScheme) notes.push({ type: 'ok', text: 'Added https:// to the destination.' });
    var replaced = [];
    /* Work on the raw query string so existing parameters keep their exact original encoding. */
    var pairs = u.search ? u.search.slice(1).split('&').filter(Boolean) : [];
    function keyOf(pair) { var k = pair.split('=')[0]; try { return decodeURIComponent(k.replace(/\+/g, ' ')); } catch (e) { return k; } }
    UTM_KEYS.forEach(function (k) {
      var clean = sanitizeTag(tags[k], opts);
      if (!clean) return;
      if (u.searchParams.has(k) && u.searchParams.get(k) !== clean) replaced.push(k);
      pairs = pairs.filter(function (pr) { return keyOf(pr) !== k; });
      pairs.push(k + '=' + encodeURIComponent(clean));
    });
    u.search = pairs.length ? '?' + pairs.join('&') : '';
    if (replaced.length) notes.push({ type: 'warn', text: 'Replaced existing ' + replaced.join(', ') + ' on the destination.' });
    if (opts && opts.hygiene) {
      var changed = UTM_KEYS.some(function (k) {
        var raw = String(tags[k] == null ? '' : tags[k]);
        return raw.trim() && sanitizeTag(raw, opts) !== raw.trim();
      });
      if (changed) notes.push({ type: 'ok', text: 'Naming hygiene cleaned one or more tag values.' });
    }
    var existingOther = [];
    u.searchParams.forEach(function (v, k) { if (UTM_KEYS.indexOf(k) === -1 && existingOther.indexOf(k) === -1) existingOther.push(k); });
    if (existingOther.length) notes.push({ type: 'ok', text: 'Kept existing parameter' + (existingOther.length > 1 ? 's' : '') + ': ' + existingOther.join(', ') + '.' });
    if (u.hash) notes.push({ type: 'ok', text: 'Kept the #fragment at the end of the URL.' });
    return { url: u.toString(), parsed: u, notes: notes };
  }

  /* Guess GA4 default channel (manual traffic rules, simplified for tagged links). */
  var SOCIAL_SOURCES = ['facebook', 'fb', 'instagram', 'ig', 'meta', 'x', 'twitter', 't.co', 'linkedin', 'lnkd.in', 'tiktok', 'pinterest', 'reddit', 'threads', 'snapchat', 'tumblr'];
  var VIDEO_SOURCES = ['youtube', 'youtu.be', 'vimeo', 'dailymotion', 'twitch'];
  var SEARCH_SOURCES = ['google', 'bing', 'yahoo', 'duckduckgo', 'baidu', 'yandex', 'ecosia', 'aol'];
  var SHOPPING_SOURCES = ['amazon', 'ebay', 'etsy', 'walmart', 'shopify'];
  function inList(v, list) { return list.indexOf(String(v || '').toLowerCase()) !== -1; }
  function guessChannel(source, medium, campaign) {
    var s = String(source || '').toLowerCase(), m = String(medium || '').toLowerCase(), c = String(campaign || '').toLowerCase();
    var paid = /^(.*cp.*|ppc|retargeting|paid.*)$/.test(m);
    var shopCampaign = /^(.*(([^a-df-z]|^)shop|shopping).*)$/.test(c);
    if (!s && !m) return 'Direct';
    if (s === '(direct)' && (m === '(none)' || m === '(not set)' || !m)) return 'Direct';
    if (c.indexOf('cross-network') !== -1) return 'Cross-network';
    if (m === 'ai-assistant') return 'AI Assistant';
    if (inList(s, SHOPPING_SOURCES) || shopCampaign) {
      if (paid) return 'Paid Shopping';
    }
    if (paid) {
      if (inList(s, SEARCH_SOURCES)) return 'Paid Search';
      if (inList(s, SOCIAL_SOURCES)) return 'Paid Social';
      if (inList(s, VIDEO_SOURCES)) return 'Paid Video';
      if (inList(s, SHOPPING_SOURCES) || shopCampaign) return 'Paid Shopping';
      return 'Paid Other';
    }
    if (inList(m, ['display', 'banner', 'expandable', 'interstitial', 'cpm'])) return 'Display';
    if (inList(m, ['email', 'e-mail', 'e_mail', 'e mail']) || inList(s, ['email', 'e-mail', 'e_mail', 'e mail'])) return 'Email';
    if (m === 'affiliate') return 'Affiliates';
    if (m === 'audio') return 'Audio';
    if (m === 'sms' || s === 'sms') return 'SMS';
    if (/push$/.test(m) || m.indexOf('mobile') !== -1 || m.indexOf('notification') !== -1 || s === 'firebase') return 'Mobile Push Notifications';
    if (inList(s, SHOPPING_SOURCES)) return 'Organic Shopping';
    if (inList(s, SOCIAL_SOURCES) || inList(m, ['social', 'social-network', 'social-media', 'sm', 'social network', 'social media'])) return 'Organic Social';
    if (inList(s, VIDEO_SOURCES) || /video/.test(m)) return 'Organic Video';
    if (m === 'organic' || inList(s, SEARCH_SOURCES)) return 'Organic Search';
    if (inList(m, ['referral', 'app', 'link'])) return 'Referral';
    return 'Unassigned';
  }

  /* CSV: RFC 4180 quoting. Every field is quoted when it contains a comma, quote, or line break. */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^https?:\/\//i.test(s)) s = "'" + s; /* spreadsheet formula guard */
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function toCsv(rows) {
    return '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }
  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    var href = URL.createObjectURL(blob);
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(href); }, 500);
  }
  function downloadCsv(rows, filename) {
    downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), filename);
  }
  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }
  function localDateTime(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function splitList(text) {
    return String(text || '').split(/[\r\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function splitLines(text) {
    return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function uniqueKeepOrder(arr) {
    var seen = {}, out = [];
    arr.forEach(function (x) { var k = x.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(x); } });
    return out;
  }

  /* ---------------- saved sheet storage ---------------- */
  function loadSheet() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveSheet(arr) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(arr)); return true; }
    catch (e) { toast('Could not save in this browser (storage is full or blocked).'); return false; }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function addToSheet(entries) {
    var sheet = loadSheet();
    var existing = {};
    sheet.forEach(function (r) { existing[r.url] = 1; });
    var added = 0, dup = 0;
    entries.forEach(function (e) {
      if (existing[e.url]) { dup++; return; }
      existing[e.url] = 1;
      sheet.unshift({
        id: uid(),
        savedAt: new Date().toISOString(),
        destination: e.destination || '',
        utm_source: e.utm_source || '',
        utm_medium: e.utm_medium || '',
        utm_campaign: e.utm_campaign || '',
        utm_id: e.utm_id || '',
        utm_term: e.utm_term || '',
        utm_content: e.utm_content || '',
        label: e.label || '',
        url: e.url
      });
      added++;
    });
    saveSheet(sheet);
    renderSheet();
    return { added: added, dup: dup };
  }

  var SHEET_HEADER = ['Saved', 'Label', 'Destination', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_term', 'utm_content', 'Tracked URL'];
  function sheetRows(list) {
    return [SHEET_HEADER].concat(list.map(function (r) {
      return [r.savedAt || '', r.label || '', r.destination || '', r.utm_source || '', r.utm_medium || '', r.utm_campaign || '', r.utm_id || '', r.utm_term || '', r.utm_content || '', r.url || ''];
    }));
  }

  /* ---------------- QR ---------------- */
  var qrState = { text: '', fg: '#0f1a16', bg: '#ffffff', ecl: 'M', px: 1024, quiet: 4 };

  function makeQr(text, ecl) {
    if (typeof qrcode !== 'function') throw new Error('QR library not loaded');
    var qr = qrcode(0, ecl || 'M');
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }
  function qrSvgString(qr, fg, bg, quiet) {
    var n = qr.getModuleCount();
    var size = n + quiet * 2;
    var d = '';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) d += 'M' + (c + quiet) + ' ' + (r + quiet) + 'h1v1h-1z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges" role="img" aria-label="QR code for the tracked link">' +
      '<rect width="' + size + '" height="' + size + '" fill="' + bg + '"/>' +
      '<path d="' + d + '" fill="' + fg + '"/></svg>';
  }
  function qrCanvas(qr, fg, bg, quiet, px) {
    var n = qr.getModuleCount();
    var cells = n + quiet * 2;
    var scale = Math.max(1, Math.ceil(px / cells));
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = cells * scale;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
    return canvas;
  }
  function relLuminance(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join('');
    var rgb = [0, 2, 4].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  function contrastRatio(a, b) {
    var l1 = relLuminance(a), l2 = relLuminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function renderQr() {
    var box = document.getElementById('qrPreview');
    var msg = document.getElementById('qrMsg');
    if (!box) return;
    qrState.fg = val('qrFg') || '#0f1a16';
    qrState.bg = val('qrBg') || '#ffffff';
    qrState.ecl = val('qrEcl') || 'M';
    qrState.px = parseInt(val('qrSize') || '1024', 10);
    qrState.quiet = parseInt(val('qrQuiet') || '4', 10);
    var buttons = ['qrSvgBtn', 'qrPngBtn'].map(function (id) { return document.getElementById(id); });
    if (!qrState.text) {
      box.innerHTML = '<p class="qr-empty">Build a valid tracked link and its QR code appears here.</p>';
      buttons.forEach(function (b) { if (b) b.disabled = true; });
      if (msg) msg.textContent = '';
      return;
    }
    try {
      var qr = makeQr(qrState.text, qrState.ecl);
      box.innerHTML = qrSvgString(qr, qrState.fg, qrState.bg, qrState.quiet);
      buttons.forEach(function (b) { if (b) b.disabled = false; });
      if (msg) {
        var ratio = contrastRatio(qrState.fg, qrState.bg);
        var parts = [qr.getModuleCount() + ' x ' + qr.getModuleCount() + ' modules', qrState.text.length + ' characters'];
        if (ratio < 3) parts.push('low contrast: scanners may fail, use a darker foreground on a light background');
        msg.textContent = parts.join(' · ');
      }
    } catch (e) {
      box.innerHTML = '<p class="qr-empty">This link is too long for one QR code. Shorten the destination or tag values, or lower the error correction level.</p>';
      buttons.forEach(function (b) { if (b) b.disabled = true; });
      if (msg) msg.textContent = '';
    }
  }
  function setQrText(text) {
    qrState.text = text || '';
    renderQr();
  }

  /* ---------------- single builder ---------------- */
  var currentSingle = null;
  function hygieneOpts() {
    var h = document.getElementById('hygieneToggle');
    var sep = $('input[name="separator"]:checked');
    return { hygiene: h ? h.checked : true, separator: sep ? sep.value : '_' };
  }
  function readSingleTags() {
    return {
      utm_source: val('utmSource'),
      utm_medium: val('utmMedium'),
      utm_campaign: val('utmCampaign'),
      utm_id: val('utmId'),
      utm_term: val('utmTerm'),
      utm_content: val('utmContent')
    };
  }
  function renderHighlighted(out, url) {
    out.textContent = '';
    var u = new URL(url);
    var base = u.origin + u.pathname;
    out.appendChild(document.createTextNode(base));
    var first = true;
    u.searchParams.forEach(function (v, k) {
      out.appendChild(document.createTextNode(first ? '?' : '&'));
      first = false;
      var ks = document.createElement('span'); ks.className = 'k'; ks.textContent = k;
      var vs = document.createElement('span'); vs.className = 'v'; vs.textContent = v;
      out.appendChild(ks); out.appendChild(document.createTextNode('=')); out.appendChild(vs);
    });
    if (u.hash) out.appendChild(document.createTextNode(u.hash));
  }
  function buildSingle() {
    var out = document.getElementById('singleOutput');
    if (!out) return;
    var tags = readSingleTags();
    var res = buildTaggedUrl(val('destination'), tags, hygieneOpts());
    var notes = document.getElementById('singleNotes');
    var channel = document.getElementById('singleChannel');
    notes.innerHTML = '';
    if (res.error) {
      currentSingle = null;
      out.className = 'output err';
      out.textContent = res.error;
      setButtons(['copySingleBtn', 'saveSingleBtn', 'openSingleBtn'], false);
      channel.textContent = '';
      setQrText('');
      return;
    }
    currentSingle = res.url;
    out.className = 'output';
    renderHighlighted(out, res.url);
    setButtons(['copySingleBtn', 'saveSingleBtn', 'openSingleBtn'], true);
    var opts = hygieneOpts();
    var missing = [];
    if (!sanitizeTag(tags.utm_source, opts)) missing.push('utm_source');
    if (!sanitizeTag(tags.utm_medium, opts)) missing.push('utm_medium');
    if (!sanitizeTag(tags.utm_campaign, opts)) missing.push('utm_campaign');
    if (missing.length) res.notes.push({ type: 'warn', text: 'Missing ' + missing.join(', ') + '. GA4 reports work best when all three are filled in.' });
    res.notes.forEach(function (n) {
      var li = document.createElement('li');
      li.className = n.type;
      li.textContent = n.text;
      notes.appendChild(li);
    });
    var ch = guessChannel(sanitizeTag(tags.utm_source, opts), sanitizeTag(tags.utm_medium, opts), sanitizeTag(tags.utm_campaign, opts));
    channel.innerHTML = '';
    channel.appendChild(document.createTextNode('Likely GA4 default channel: '));
    var pill = document.createElement('span');
    pill.className = 'pill' + (ch === 'Unassigned' ? ' alt' : '');
    pill.textContent = ch;
    channel.appendChild(pill);
    setQrText(res.url);
  }
  function setButtons(ids, on) {
    ids.forEach(function (id) { var b = document.getElementById(id); if (b) b.disabled = !on; });
  }
  function currentTagsClean() {
    var tags = readSingleTags(), opts = hygieneOpts(), out = {};
    UTM_KEYS.forEach(function (k) { out[k] = sanitizeTag(tags[k], opts); });
    var p = parseDestination(val('destination'));
    if (p.url) { var c = new URL(p.url.toString()); out.destination = c.origin + c.pathname; }
    return out;
  }

  function initSingle() {
    if (!document.getElementById('destination')) return;
    var presetBox = document.getElementById('presets');
    PRESETS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p.label;
      b.dataset.preset = p.id;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        document.getElementById('utmSource').value = p.source;
        document.getElementById('utmMedium').value = p.medium;
        $all('.chip', presetBox).forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
        buildSingle();
      });
      presetBox.appendChild(b);
    });
    ['destination', 'utmSource', 'utmMedium', 'utmCampaign', 'utmId', 'utmTerm', 'utmContent'].forEach(function (id) {
      var el = document.getElementById(id);
      el.addEventListener('input', function () {
        if (id === 'utmSource' || id === 'utmMedium') $all('.chip', presetBox).forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
        buildSingle();
      });
    });
    $all('#hygieneToggle, input[name="separator"]').forEach(function (el) { el.addEventListener('change', buildSingle); });

    document.getElementById('copySingleBtn').addEventListener('click', function () {
      var b = this;
      copyText(currentSingle).then(function () { flash(b, 'Copied'); }).catch(function () { toast('Copy failed. Select the link and copy it manually.'); });
    });
    document.getElementById('openSingleBtn').addEventListener('click', function () {
      if (currentSingle) window.open(currentSingle, '_blank', 'noopener');
    });
    document.getElementById('saveSingleBtn').addEventListener('click', function () {
      if (!currentSingle) return;
      var t = currentTagsClean();
      t.url = currentSingle;
      var r = addToSheet([t]);
      toast(r.added ? 'Saved to your campaign sheet.' : 'That link is already in your campaign sheet.');
    });
    document.getElementById('clearSingleBtn').addEventListener('click', function () {
      ['destination', 'utmSource', 'utmMedium', 'utmCampaign', 'utmId', 'utmTerm', 'utmContent'].forEach(function (id) { document.getElementById(id).value = ''; });
      $all('.chip', presetBox).forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
      buildSingle();
    });

    /* QR controls */
    ['qrFg', 'qrBg', 'qrEcl', 'qrSize', 'qrQuiet'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', renderQr);
    });
    document.getElementById('qrSvgBtn').addEventListener('click', function () {
      if (!qrState.text) return;
      try {
        var qr = makeQr(qrState.text, qrState.ecl);
        var svg = '<?xml version="1.0" encoding="UTF-8"?>\n' + qrSvgString(qr, qrState.fg, qrState.bg, qrState.quiet);
        downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'utm-qr-' + stamp() + '.svg');
      } catch (e) { toast('Could not build the QR code.'); }
    });
    document.getElementById('qrPngBtn').addEventListener('click', function () {
      if (!qrState.text) return;
      try {
        var qr = makeQr(qrState.text, qrState.ecl);
        var canvas = qrCanvas(qr, qrState.fg, qrState.bg, qrState.quiet, qrState.px);
        canvas.toBlob(function (blob) { if (blob) downloadBlob(blob, 'utm-qr-' + stamp() + '-' + canvas.width + 'px.png'); }, 'image/png');
      } catch (e) { toast('Could not build the QR code.'); }
    });
    buildSingle();
  }

  /* ---------------- inspector ---------------- */
  function initInspector() {
    var input = document.getElementById('inspectInput');
    if (!input) return;
    var result = document.getElementById('inspectResult');
    function run() {
      var raw = input.value.trim();
      result.innerHTML = '';
      if (!raw) return;
      var p = parseDestination(raw);
      if (p.error) {
        var e = document.createElement('p');
        e.className = 'notes';
        e.textContent = p.error;
        result.appendChild(e);
        return;
      }
      var u = p.url;
      var dl = document.createElement('dl');
      dl.className = 'kv';
      function row(k, v) {
        var dt = document.createElement('dt'); dt.textContent = k;
        var dd = document.createElement('dd'); dd.textContent = v || '(none)';
        dl.appendChild(dt); dl.appendChild(dd);
      }
      row('Scheme', u.protocol.replace(':', ''));
      row('Host', u.host);
      row('Path', u.pathname);
      row('Fragment', u.hash ? u.hash : '');
      result.appendChild(dl);

      var utm = {}, other = [];
      u.searchParams.forEach(function (v, k) {
        if (k.toLowerCase().indexOf('utm_') === 0) { (utm[k] = utm[k] || []).push(v); }
        else other.push([k, v]);
      });
      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      wrap.style.marginTop = '14px';
      var table = document.createElement('table');
      table.innerHTML = '<thead><tr><th>Parameter</th><th>Value</th><th>Role</th></tr></thead>';
      var tb = document.createElement('tbody');
      var found = 0;
      UTM_KEYS.concat(Object.keys(utm).filter(function (k) { return UTM_KEYS.indexOf(k) === -1; })).forEach(function (k) {
        var vals = utm[k] || [];
        if (vals.length) found++;
        var tr = document.createElement('tr');
        [k, vals.length ? vals.join(' | ') : '(missing)', UTM_KEYS.indexOf(k) === -1 ? 'custom utm_*' : (k === 'utm_id' ? 'campaign ID' : 'standard')].forEach(function (txt, i) {
          var td = document.createElement('td');
          td.textContent = txt;
          if (i === 0) td.style.fontFamily = 'var(--mono)';
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      other.forEach(function (pair) {
        var tr = document.createElement('tr');
        [pair[0], pair[1], 'other query parameter'].forEach(function (txt) { var td = document.createElement('td'); td.textContent = txt; tr.appendChild(td); });
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      wrap.appendChild(table);
      result.appendChild(wrap);

      var notes = document.createElement('ul');
      notes.className = 'notes';
      function note(type, text) { var li = document.createElement('li'); li.className = type; li.textContent = text; notes.appendChild(li); }
      var issues = 0;
      Object.keys(utm).forEach(function (k) {
        if (k !== k.toLowerCase()) { note('warn', k + ' uses uppercase letters. GA4 treats utm_Source and utm_source as different parameters, so keep keys lowercase.'); issues++; }
        utm[k].forEach(function (v) {
          if (v !== v.toLowerCase()) { note('warn', k + ' = "' + v + '" mixes letter case. Reports will split it from the lowercase version.'); issues++; }
          if (/\s/.test(v)) { note('warn', k + ' contains a space, which becomes %20 or + in the URL.'); issues++; }
        });
        if (utm[k].length > 1) { note('warn', k + ' appears ' + utm[k].length + ' times.'); issues++; }
      });
      if (!found) note('warn', 'No UTM parameters found on this link.');
      if (u.hash && /utm_/.test(u.hash)) note('warn', 'UTM tags appear after the #. Analytics tools read the query string before the #, so move the tags in front of it.');
      var src = (utm.utm_source || [''])[0], med = (utm.utm_medium || [''])[0], cmp = (utm.utm_campaign || [''])[0];
      if (found) note('ok', 'Likely GA4 default channel: ' + guessChannel(src, med, cmp) + '.');
      if (found && !issues) note('ok', 'No naming problems detected.');
      result.appendChild(notes);

      var actions = document.createElement('div');
      actions.className = 'actions';
      if (found) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-ghost btn-sm';
        b.textContent = 'Load into Single Builder';
        b.addEventListener('click', function () {
          var clean = new URL(u.toString());
          Object.keys(utm).forEach(function (k) { clean.searchParams.delete(k); });
          var map = { utm_source: 'utmSource', utm_medium: 'utmMedium', utm_campaign: 'utmCampaign', utm_id: 'utmId', utm_term: 'utmTerm', utm_content: 'utmContent' };
          var destEl = document.getElementById('destination');
          if (!destEl) { toast('The builder is on the home page.'); return; }
          destEl.value = clean.toString();
          Object.keys(map).forEach(function (k) { document.getElementById(map[k]).value = (utm[k] || [''])[0]; });
          buildSingle();
          selectTab('single');
          document.getElementById('tool').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        actions.appendChild(b);
      }
      result.appendChild(actions);
    }
    input.addEventListener('input', run);
    var sample = document.getElementById('inspectSample');
    if (sample) sample.addEventListener('click', function () {
      input.value = 'https://shop.example.com/sale?ref=partner&utm_source=Facebook&utm_medium=Paid_Social&utm_campaign=Holiday%20Push#reviews';
      run();
    });
  }

  /* ---------------- bulk matrix ---------------- */
  var bulkResults = [];
  function cartesian(lists) {
    return lists.reduce(function (acc, list) {
      var next = [];
      acc.forEach(function (a) { list.forEach(function (b) { next.push(a.concat([b])); }); });
      return next;
    }, [[]]);
  }
  function bulkHygiene() {
    var h = document.getElementById('bulkHygiene');
    var sep = $('input[name="bulkSeparator"]:checked');
    return { hygiene: h ? h.checked : true, separator: sep ? sep.value : '_' };
  }
  function generateBulk() {
    var dests = uniqueKeepOrder(splitLines(val('bulkDestinations')));
    var dims = [
      { key: 'utm_source', list: uniqueKeepOrder(splitList(val('bulkSources'))) },
      { key: 'utm_medium', list: uniqueKeepOrder(splitList(val('bulkMediums'))) },
      { key: 'utm_campaign', list: uniqueKeepOrder(splitList(val('bulkCampaigns'))) },
      { key: 'utm_content', list: uniqueKeepOrder(splitList(val('bulkContents'))) },
      { key: 'utm_term', list: uniqueKeepOrder(splitList(val('bulkTerms'))) },
      { key: 'utm_id', list: uniqueKeepOrder(splitList(val('bulkIds'))) }
    ];
    var status = document.getElementById('bulkStatus');
    bulkResults = [];
    var errors = [];
    if (!dests.length) errors.push('Add at least one destination URL.');
    if (!dims[0].list.length && !dims[1].list.length && !dims[2].list.length) errors.push('Add at least one source, medium, or campaign value.');
    var validDests = [];
    dests.forEach(function (d) {
      var p = parseDestination(d);
      if (p.error) errors.push('Skipped "' + d + '": ' + p.error);
      else validDests.push(d);
    });
    if (errors.length && !validDests.length) {
      renderBulk(errors);
      return;
    }
    var active = dims.map(function (d) { return d.list.length ? d.list : ['']; });
    var combos = cartesian(active);
    var total = combos.length * validDests.length;
    if (total > 5000) {
      errors.push('That matrix would create ' + total.toLocaleString() + ' links. The limit is 5,000 per run; remove some values.');
      renderBulk(errors);
      return;
    }
    var opts = bulkHygiene();
    var seen = {};
    validDests.forEach(function (d) {
      combos.forEach(function (combo) {
        var tags = {};
        dims.forEach(function (dim, i) { tags[dim.key] = sanitizeTag(combo[i], opts); });
        var res = buildTaggedUrl(d, tags, { hygiene: false });
        if (res.error || seen[res.url]) return;
        seen[res.url] = 1;
        var p = parseDestination(d).url;
        bulkResults.push({
          destination: p.origin + p.pathname,
          utm_source: tags.utm_source, utm_medium: tags.utm_medium, utm_campaign: tags.utm_campaign,
          utm_id: tags.utm_id, utm_term: tags.utm_term, utm_content: tags.utm_content,
          channel: guessChannel(tags.utm_source, tags.utm_medium, tags.utm_campaign),
          url: res.url
        });
      });
    });
    renderBulk(errors);
  }
  var BULK_HEADER = ['Destination', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_term', 'utm_content', 'Likely GA4 channel', 'Tracked URL'];
  function bulkRows() {
    return [BULK_HEADER].concat(bulkResults.map(function (r) {
      return [r.destination, r.utm_source, r.utm_medium, r.utm_campaign, r.utm_id, r.utm_term, r.utm_content, r.channel, r.url];
    }));
  }
  function renderBulk(errors) {
    var status = document.getElementById('bulkStatus');
    var body = document.getElementById('bulkBody');
    body.innerHTML = '';
    status.innerHTML = '';
    var strong = document.createElement('strong');
    strong.textContent = bulkResults.length.toLocaleString();
    status.appendChild(strong);
    status.appendChild(document.createTextNode(' tagged link' + (bulkResults.length === 1 ? '' : 's') + ' ready'));
    (errors || []).forEach(function (e) {
      var s = document.createElement('span');
      s.style.display = 'block';
      s.style.color = '#8a4b08';
      s.textContent = e;
      status.appendChild(s);
    });
    if (!bulkResults.length) {
      var tr = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'empty';
      td.textContent = 'Your generated links will appear here.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    var limit = 500;
    bulkResults.slice(0, limit).forEach(function (r, i) {
      var tr = document.createElement('tr');
      var cells = [String(i + 1), r.utm_source, r.utm_medium, r.utm_campaign, r.utm_content, r.channel];
      cells.forEach(function (c) { var td = document.createElement('td'); td.textContent = c; tr.appendChild(td); });
      var tdUrl = document.createElement('td');
      tdUrl.className = 'url';
      tdUrl.textContent = r.url;
      tr.appendChild(tdUrl);
      var tdAct = document.createElement('td');
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-ghost btn-sm'; b.textContent = 'Copy';
      b.addEventListener('click', function () { copyText(r.url).then(function () { flash(b, 'Copied'); }); });
      tdAct.appendChild(b);
      tr.appendChild(tdAct);
      body.appendChild(tr);
    });
    if (bulkResults.length > limit) {
      var tr2 = document.createElement('tr');
      var td2 = document.createElement('td');
      td2.colSpan = 8;
      td2.className = 'empty';
      td2.textContent = 'Showing the first ' + limit + ' rows. The CSV export includes all ' + bulkResults.length.toLocaleString() + ' links.';
      tr2.appendChild(td2);
      body.appendChild(tr2);
    }
    setButtons(['bulkCsvBtn', 'bulkSaveBtn', 'bulkCopyBtn'], bulkResults.length > 0);
  }
  function initBulk() {
    if (!document.getElementById('bulkDestinations')) return;
    var form = document.getElementById('bulkForm');
    form.addEventListener('submit', function (e) { e.preventDefault(); generateBulk(); });
    $all('#bulkForm textarea').forEach(function (t) {
      t.addEventListener('input', function () { clearTimeout(t._d); t._d = setTimeout(generateBulk, 250); });
    });
    $all('#bulkHygiene, input[name="bulkSeparator"]').forEach(function (el) { el.addEventListener('change', generateBulk); });
    document.getElementById('bulkCsvBtn').addEventListener('click', function () {
      if (bulkResults.length) downloadCsv(bulkRows(), 'bulk-utm-links-' + stamp() + '.csv');
    });
    document.getElementById('bulkCopyBtn').addEventListener('click', function () {
      var b = this;
      copyText(bulkResults.map(function (r) { return r.url; }).join('\n')).then(function () { flash(b, 'Copied all'); });
    });
    document.getElementById('bulkSaveBtn').addEventListener('click', function () {
      var r = addToSheet(bulkResults);
      toast('Saved ' + r.added + ' link' + (r.added === 1 ? '' : 's') + ' to your sheet' + (r.dup ? ' (' + r.dup + ' already saved)' : '') + '.');
    });
    document.getElementById('bulkExampleBtn').addEventListener('click', function () {
      document.getElementById('bulkDestinations').value = 'https://example.com/pricing\nhttps://example.com/demo?plan=pro#form';
      document.getElementById('bulkSources').value = 'google, facebook, linkedin, newsletter';
      document.getElementById('bulkMediums').value = 'cpc, paid_social, email';
      document.getElementById('bulkCampaigns').value = 'spring_launch';
      document.getElementById('bulkContents').value = 'video_a, carousel_b';
      generateBulk();
    });
    document.getElementById('bulkClearBtn').addEventListener('click', function () {
      $all('#bulkForm textarea').forEach(function (t) { t.value = ''; });
      bulkResults = [];
      renderBulk([]);
    });
    renderBulk([]);
  }

  /* ---------------- saved sheet ---------------- */
  var sheetFilter = '';
  function filteredSheet() {
    var sheet = loadSheet();
    if (!sheetFilter) return sheet;
    var q = sheetFilter.toLowerCase();
    return sheet.filter(function (r) {
      return [r.label, r.destination, r.utm_source, r.utm_medium, r.utm_campaign, r.utm_id, r.utm_term, r.utm_content, r.url].some(function (v) {
        return String(v || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  }
  function renderSheet() {
    var total = loadSheet().length;
    $all('[data-sheet-count]').forEach(function (el) { el.textContent = total; });
    var body = document.getElementById('sheetBody');
    if (!body) return;
    var list = filteredSheet();
    body.innerHTML = '';
    var stat = document.getElementById('sheetStat');
    if (stat) stat.textContent = sheetFilter ? list.length + ' of ' + total + ' saved links match' : total + ' saved link' + (total === 1 ? '' : 's');
    if (!list.length) {
      var tr = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'empty';
      td.textContent = total ? 'No saved links match that search.' : 'Nothing saved yet. Use "Save to sheet" in the builder or "Save all to sheet" in the bulk generator.';
      tr.appendChild(td);
      body.appendChild(tr);
    }
    list.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.dataset.id = r.id;
      function td(text, cls) { var c = document.createElement('td'); c.textContent = text || ''; if (cls) c.className = cls; tr.appendChild(c); return c; }
      var labelCell = td('');
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.value = r.label || '';
      inp.placeholder = 'Add label';
      inp.setAttribute('aria-label', 'Label for saved link');
      inp.style.minWidth = '110px';
      inp.style.padding = '5px 8px';
      inp.addEventListener('change', function () {
        var sheet = loadSheet();
        sheet.forEach(function (x) { if (x.id === r.id) x.label = inp.value.trim(); });
        saveSheet(sheet);
      });
      labelCell.appendChild(inp);
      td(localDateTime(r.savedAt));
      td(r.utm_source);
      td(r.utm_medium);
      td(r.utm_campaign);
      td(r.utm_content);
      td(r.url, 'url');
      var act = td('');
      var box = document.createElement('div');
      box.className = 'row-actions';
      var copy = document.createElement('button');
      copy.type = 'button'; copy.className = 'btn btn-ghost btn-sm'; copy.textContent = 'Copy';
      copy.addEventListener('click', function () { copyText(r.url).then(function () { flash(copy, 'Copied'); }); });
      var qr = document.createElement('button');
      qr.type = 'button'; qr.className = 'btn btn-ghost btn-sm'; qr.textContent = 'QR';
      qr.addEventListener('click', function () {
        setQrText(r.url);
        selectTab('single');
        var panel = document.getElementById('qrPreview');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-danger btn-sm'; del.textContent = 'Delete';
      del.setAttribute('aria-label', 'Delete saved link');
      del.addEventListener('click', function () {
        saveSheet(loadSheet().filter(function (x) { return x.id !== r.id; }));
        renderSheet();
        toast('Deleted one saved link.');
      });
      box.appendChild(copy); box.appendChild(qr); box.appendChild(del);
      act.appendChild(box);
      body.appendChild(tr);
    });
    setButtons(['sheetCsvBtn', 'sheetCsvFilteredBtn', 'sheetClearBtn'], total > 0);
  }
  function initSheet() {
    renderSheet();
    var search = document.getElementById('sheetSearch');
    if (search) search.addEventListener('input', function () { sheetFilter = search.value.trim(); renderSheet(); });
    var csv = document.getElementById('sheetCsvBtn');
    if (csv) csv.addEventListener('click', function () { downloadCsv(sheetRows(loadSheet()), 'utm-campaign-sheet-' + stamp() + '.csv'); });
    var csvF = document.getElementById('sheetCsvFilteredBtn');
    if (csvF) csvF.addEventListener('click', function () { downloadCsv(sheetRows(filteredSheet()), 'utm-campaign-sheet-filtered-' + stamp() + '.csv'); });
    var clear = document.getElementById('sheetClearBtn');
    if (clear) clear.addEventListener('click', function () {
      var n = loadSheet().length;
      if (!n) return;
      if (window.confirm('Delete all ' + n + ' saved links from this browser? Export a CSV first if you need a backup.')) {
        saveSheet([]);
        renderSheet();
        toast('Campaign sheet cleared.');
      }
    });
    window.addEventListener('storage', function (e) { if (e.key === STORE_KEY) renderSheet(); });
  }

  /* ---------------- tabs ---------------- */
  function selectTab(name) {
    var tabs = $all('[role=tab][data-tab]');
    if (!tabs.length) return;
    tabs.forEach(function (t) {
      var on = t.dataset.tab === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (history.replaceState) history.replaceState(null, '', '#' + name);
  }
  function initTabs() {
    var tabs = $all('[role=tab][data-tab]');
    if (!tabs.length) return;
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { selectTab(t.dataset.tab); });
      t.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (next) { e.preventDefault(); next.focus(); selectTab(next.dataset.tab); }
      });
    });
    var hash = (location.hash || '').replace('#', '');
    var valid = tabs.some(function (t) { return t.dataset.tab === hash; });
    selectTab(valid ? hash : tabs[0].dataset.tab);
    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace('#', '');
      if (tabs.some(function (t) { return t.dataset.tab === h; })) selectTab(h);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTabs();
    initSingle();
    initInspector();
    initBulk();
    initSheet();
  });

  /* Exposed for automated tests only. */
  window.LinkForge = { sanitizeTag: sanitizeTag, buildTaggedUrl: buildTaggedUrl, toCsv: toCsv, guessChannel: guessChannel };
})();
