(function () {
'use strict';

var root = document.getElementById('root');
var CATS = ['Salsa & sauces', 'Soups', 'Rice & sides', 'Mains', 'Other'];
var FR = [[0, ''], [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
var UF = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
// US unit -> [metric unit, factor]; tbsp and tsp stay as they are
var METRIC = { cup: ['ml', 236.6], oz: ['g', 28.35], lb: ['g', 453.6], quart: ['ml', 946.4] };

/* Data lives in this artifact's database:
   recipes/{id}  the recipes, with every version
   ideas/{id}    improvement ideas: {forVersion, generated, items: [{title, why, change}]}
   photos/{id}   your own photo of a dish: {asset, url, updated}; it replaces the color cover
   prefs/me      favorites, cooked counts, tried ideas and the metric setting, shared by your devices
   imports/{id}  links pasted on the home page: {url, status: queued|working|done|failed, created, kicked, recipe, title, error, dismissed} */
var db = null, sample = null, mcp = null;
// The scheduled task that reads pasted links and saves them as recipes; the page starts it through Claude Code Remote
var IMPORT_TASK = 'trig_019gkRBEVm9NS42bQdLFFS8E';
var recipes = [], ideas = {}, imports = [], loaded = { recipes: false, ideas: false, prefs: false }, loadErr = '';
var store = { favs: {}, made: {}, tried: {} };
var ui = { q: '', cat: 'All', sort: 'recent', cur: null, ver: null, cmp: undefined, scale: 1, metric: false };

/* Cooking progress per recipe version, kept on this device: {'id@v': {ing: {i: 1}, step: {i: 1}}} */
var prog = {};
try { prog = JSON.parse(localStorage.getItem('ra-prog') || '{}') || {}; } catch (e) { /* storage is optional */ }
function progOf(r, v) { var k = r.id + '@' + v.v; return prog[k] || (prog[k] = { ing: {}, step: {} }); }
function keepProg() { try { localStorage.setItem('ra-prog', JSON.stringify(prog)); } catch (e) { /* storage is optional */ } }
function count(o) { return Object.keys(o).length; }

// Wide screens show the open recipe next to the list
var wide = window.matchMedia('(min-width: 1100px)');
function isSplit() { return wide.matches && !/^improve$/.test(location.hash.replace(/^#/, '')); }

var saving = false, saveAgain = false;
function save() {
  if (!db || !loaded.prefs) { toast('Not connected, so this was not saved.'); return; }
  if (saving) { saveAgain = true; return; }
  saving = true;
  db.doc('prefs/me').set({ favs: store.favs, made: store.made, tried: store.tried, metric: ui.metric }).then(done, function (e) { toast('Could not save (' + ((e && e.code) || 'error') + ').'); done(); });
  function done() { saving = false; if (saveAgain) { saveAgain = false; save(); } }
}

function h(tag, attrs) {
  var e = document.createElement(tag), k, v, kids = Array.prototype.slice.call(arguments, 2);
  for (k in (attrs || {})) {
    v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  (function add(list) {
    list.forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) add(c); else e.append(c.nodeType ? c : document.createTextNode(String(c)));
    });
  })(kids);
  return e;
}
function show() {
  var old = root.querySelector('.pane'), top = old ? old.scrollTop : 0, id = old && old.dataset.id;
  root.replaceChildren.apply(root, Array.prototype.slice.call(arguments).filter(function (x) { return x != null && x !== false; }));
  var pane = root.querySelector('.pane');
  root.classList.toggle('split', !!pane);
  if (pane && id && pane.dataset.id === id) pane.scrollTop = top;
}
function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 3500); }

/* Lucide-style icons, 24px grid, 1.75 stroke */
var ICONS = {
  plus: 'M12 5v14M5 12h14',
  shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  play: 'M7 4.5v15l12-7.5z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
  x: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  link: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5'
};
function icon(name, filled) {
  var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'ic'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]); path.setAttribute('fill', filled ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.75'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
  svg.append(path); return svg;
}

/* ---------- quantities ---------- */
function fmtQty(n) {
  if (n == null || isNaN(n)) return '';
  if (n >= 10) return String(Math.round(n));
  var w = Math.floor(n + 0.0001), f = n - w, best = FR[0];
  FR.forEach(function (x) { if (Math.abs(x[0] - f) < Math.abs(best[0] - f)) best = x; });
  if (best[0] === 1) { w += 1; best = FR[0]; }
  if (w === 0 && !best[1]) return n < 0.1 ? '' : String(Math.round(n * 100) / 100);
  return (w ? String(w) : '') + best[1];
}
function qtyUnit(t, s) {
  if (t[0] == null) return '';
  var q = t[0] * s, u = t[1] || '';
  if (ui.metric && METRIC[u]) {
    var m = METRIC[u], x = q * m[1];
    if (m[0] === 'g' && x >= 1000) return (Math.round(x / 100) / 10) + ' kg';
    if (m[0] === 'ml' && x >= 1000) return (Math.round(x / 100) / 10) + ' l';
    return (x < 20 ? Math.round(x * 2) / 2 : Math.round(x / 5) * 5) + ' ' + m[0];
  }
  return [fmtQty(q), u].filter(Boolean).join(' ');
}
function keyOf(name) { return String(name).toLowerCase().replace(/\(.*?\)/g, '').split(',')[0].replace(/\s+/g, ' ').trim(); }
function qtyVal(s) {
  s = s.trim();
  var m = s.match(/^(\d+)\s*([¼½¾⅓⅔⅛])$/); if (m) return +m[1] + UF[m[2]];
  m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/); if (m) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\/(\d+)$/); if (m) return m[1] / m[2];
  if (UF[s]) return UF[s];
  return parseFloat(s);
}
function parseLine(line) {
  var t = line.trim(), m = t.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+\s*[¼½¾⅓⅔⅛]?|[¼½¾⅓⅔⅛])\s*(.*)$/), u;
  if (!m) return [null, '', t];
  u = m[2].match(/^(cups?|tbsp|tsp|oz|lbs?|g|kg|ml|l|pinch|quarts?)\b\.?\s*(.*)$/i);
  if (u) return [qtyVal(m[1]), u[1].toLowerCase().replace(/^cups$/, 'cup').replace(/^lbs$/, 'lb').replace(/^quarts$/, 'quart'), u[2]];
  return [qtyVal(m[1]), '', m[2]];
}
function lineOf(t) { return [[fmtQty(t[0]), t[1]].filter(Boolean).join(' '), t[2]].filter(Boolean).join(' '); }
function fmtDate(s) { var d = new Date(s + 'T12:00:00'); return isNaN(d) ? (s || '') : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function fmtSecs(n) { return n >= 3600 ? (Math.round(n / 360) / 10) + ' hr' : Math.round(n / 60) + ' min'; }
function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'recipe'; }

/* ---------- recipes ---------- */
function getV(r, n) { return r.versions.filter(function (v) { return v.v === n; })[0]; }
function cur(r) { return getV(r, r.current) || r.versions[r.versions.length - 1]; }
function stepsOf(r, v) { if (v.steps && v.steps.length) return v.steps; var s = v.stepsSame && getV(r, v.stepsSame); return s ? stepsOf(r, s) : []; }
function totalTime(steps) { return steps.reduce(function (a, s) { return a + (s[2] || 0); }, 0); }
function diffIng(a, b) {
  var am = {}, bm = {}, out = [];
  (a || []).forEach(function (t) { am[keyOf(t[2])] = t; });
  (b || []).forEach(function (t) { bm[keyOf(t[2])] = t; });
  (b || []).forEach(function (t) {
    var o = am[keyOf(t[2])];
    if (!o) out.push({ k: 'add', t: lineOf(t) });
    else if (o[0] !== t[0] || o[1] !== t[1]) out.push({ k: 'chg', t: keyOf(t[2]) + ': ' + (lineOf([o[0], o[1], '']) || 'unspecified') + ' to ' + (lineOf([t[0], t[1], '']) || 'unspecified') });
  });
  (a || []).forEach(function (t) { if (!bm[keyOf(t[2])]) out.push({ k: 'del', t: lineOf(t) }); });
  return out;
}
function recipeText(r, v, s) {
  var L = [r.title + (v.label && v.label !== r.title ? ' (' + v.label + ')' : ''), 'Version ' + v.v + ', ' + fmtDate(v.date)];
  if (v.servings) L.push('Serves ' + fmtQty(v.servings * s));
  L.push('', 'Ingredients');
  (v.ing || []).forEach(function (t) { L.push('- ' + [qtyUnit(t, s), t[2]].filter(Boolean).join(' ')); });
  L.push('', 'Method');
  stepsOf(r, v).forEach(function (st, i) { L.push((i + 1) + '. ' + (st[0] ? st[0] + ': ' : '') + st[1]); });
  if (v.notes) L.push('', 'Notes: ' + v.notes);
  if (r.src) L.push('', 'Source: ' + r.src);
  return L.join('\n');
}
function copy(text) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Copied'); }, function () { showText(text); });
  else showText(text);
}
function showText(t) {
  var ta = h('textarea', { readonly: true, style: 'width:100%;min-height:240px' }, t);
  modal(h('div', { class: 'sheet' }, h('h2', null, 'Copy this text'), ta, h('p', null, h('button', { class: 'btn', type: 'button', onclick: function () { closeModal(); } }, 'Close'))));
  ta.focus(); ta.select();
}

/* ---------- list ---------- */
function haystack(r) {
  return (r.title + ' ' + r.cat + ' ' + (r.tags || []).join(' ') + ' ' + (r.summary || '') + ' ' + r.versions.map(function (v) {
    return v.label + ' ' + (v.ing || []).map(function (t) { return t[2]; }).join(' ');
  }).join(' ')).toLowerCase();
}
function selected() { var m = location.hash.match(/^#r-(.+)$/); return m && recipes.filter(function (x) { return x.id === m[1]; })[0]; }

/* ---------- covers and photos ---------- */
// Each dish gets a color cover: [background, ink, the word set large]. Your own photo replaces it.
var COVERS = {
  'salsa-morita': ['#6E1A12', '#F09A7A', 'Morita'], 'copycat-chili-crisp': ['#B3261E', '#FFD3BD', 'Crisp'],
  'pantry-dried-chile-salsa': ['#8C2F1B', '#F5B48F', 'Chile'], 'watermelon-habanero-salsa': ['#E8506B', '#FFE3E8', 'Melon'],
  'salsa-blanca': ['#ECE6D8', '#AD9C78', 'Blanca'], 'green-enchilada-sauce': ['#3F6B2A', '#D3E6A8', 'Verde'],
  'roasted-cherry-tomato-basil-sauce': ['#D2412A', '#FFD8CA', 'Tomato'], 'coconut-rice': ['#EFE8D8', '#9A8862', 'Coconut'],
  'cilantro-lime-rice': ['#A9C23F', '#2C4210', 'Lime'], 'veggie-mexican-rice': ['#E07B2E', '#FFE2C6', 'Arroz'],
  'improved-stuffing': ['#8A6A3E', '#F4DEB8', 'Stuffing'], 'chicken-soup': ['#E9C46A', '#6E5110', 'Broth'],
  'beef-mushroom-soup': ['#4A2E22', '#DDAE90', 'Beef'], 'lemony-white-bean-kale-soup': ['#F2D54B', '#4B5718', 'Lemon'],
  'mirepoix-cube-soups': ['#E2833A', '#40220C', 'Mirepoix'], 'chicken-shawarma-bowls': ['#C98A1C', '#FFF1CC', 'Shawarma'],
  'spicy-coconut-chicken-curry': ['#D9A21B', '#5A3A06', 'Curry'], 'shin-ramyun': ['#C8102E', '#FFE1E6', 'Ramyun'],
  'baked-feta-pasta': ['#F3EFE7', '#C24E2E', 'Feta'], 'braised-chuck-roast-gravy': ['#5B3A26', '#E8C3A0', 'Gravy'],
  'cake-fudge-icing': ['#3B2219', '#E9B68C', 'Fudge']
};
var SPARE = [['#2F5D50', '#BFE3D2'], ['#7A3B69', '#F4C9E6'], ['#C4572B', '#FFDCC9'], ['#1F4E79', '#C9DFF4'], ['#6B6B1F', '#EAEAB8'], ['#8E3B2E', '#F7C9BE']];
var photos = {}, credits = {}, assets = null;
function coverOf(r) {
  var c = COVERS[r.id];
  if (c) return c;
  var n = 0, i, words = r.title.replace(/\(.*?\)/g, '').split(/\s+/).filter(function (w) { return w.length > 3; });
  for (i = 0; i < r.id.length; i++) n = (n * 31 + r.id.charCodeAt(i)) >>> 0;
  var p = SPARE[n % SPARE.length];
  return [p[0], p[1], (words[0] || r.title).replace(/^\w/, function (x) { return x.toUpperCase(); })];
}
function cover(r, cls, extra) {
  var c = coverOf(r), url = photos[r.id];
  var el = h('div', { class: 'cover ' + (cls || ''), style: '--cb:' + c[0] + ';--ci:' + c[1] },
    url ? h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' }) : h('span', { class: 'word', 'aria-hidden': 'true', style: '--len:' + Math.max(5, c[2].length) }, c[2]), extra);
  return el;
}
function photoBtn(r) {
  if (!assets || !db) return null;
  var input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  var has = !!photos[r.id];
  var btn = h('button', { class: 'btn', type: 'button', onclick: function () { input.click(); } }, icon('camera'), has ? 'Change photo' : 'Add photo');
  input.addEventListener('change', function () {
    var f = input.files && input.files[0];
    if (!f) return;
    btn.disabled = true; btn.lastChild.textContent = 'Uploading…';
    shrink(f).then(function (blob) { return assets.upload(blob); })
      .then(function (a) { return db.doc('photos/' + r.id).set({ asset: a.id, url: a.url, updated: today() }); }) // your own photo needs no credit
      .then(function () { toast('Photo saved'); },
        function (e) { btn.disabled = false; btn.lastChild.textContent = has ? 'Change photo' : 'Add photo'; toast((e && e.message) || 'Could not save the photo.'); });
  });
  return h('div', { class: 'photoacts' }, input, btn,
    has ? h('button', { class: 'btn quiet', type: 'button', onclick: function () {
      db.doc('photos/' + r.id).delete().then(function () { toast('Photo removed'); }, function () { toast('Could not remove the photo.'); });
    } }, 'Remove') : null);
}
// Credit for a stock photo: photographer, license and a link to its page
function creditLine(r) {
  var c = credits[r.id];
  if (!c || !photos[r.id]) return null;
  var text = 'Photo: ' + c.credit + (c.license ? ', ' + c.license : '');
  return h('p', { class: 'credit' }, /^https:\/\//.test(c.source || '') ? h('a', { href: c.source, target: '_blank', rel: 'noopener' }, text) : text);
}
// Scale a photo to at most 1800px on its long side before uploading it
function shrink(file) {
  if (!window.createImageBitmap) return Promise.resolve(file);
  return createImageBitmap(file).then(function (bmp) {
    var k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise(function (res) { c.toBlob(function (b) { res(b || file); }, 'image/jpeg', 0.86); });
  }, function () { return file; });
}

/* ---------- list ---------- */
function filtered() {
  var q = ui.q.toLowerCase().trim(), terms = q ? q.split(/\s+/) : [];
  var test = (groups().filter(function (g) { return g[0] === ui.cat; })[0] || groups()[0])[1];
  var shown = recipes.filter(function (r) {
    if (!test(r)) return false;
    var hs = haystack(r);
    return terms.every(function (t) { return hs.indexOf(t) >= 0; });
  });
  return shown.sort(function (a, b) {
    if (ui.sort === 'az') return a.title.localeCompare(b.title);
    if (ui.sort === 'rev') return b.versions.length - a.versions.length || a.title.localeCompare(b.title);
    if (ui.sort === 'made') return (store.made[b.id] || 0) - (store.made[a.id] || 0) || a.title.localeCompare(b.title);
    return (b.updated || '').localeCompare(a.updated || '');
  });
}
function groups() {
  return [['All', function () { return true; }], ['Favorites', function (r) { return store.favs[r.id]; }], ['Revised', function (r) { return r.versions.length > 1; }]]
    .concat(CATS.map(function (c) { return [c, function (r) { return r.cat === c; }]; }));
}
function toolbar(compact) {
  var search = h('input', { type: 'search', placeholder: 'Search recipes or ingredients', 'aria-label': 'Search recipes', value: ui.q });
  search.addEventListener('input', function () { ui.q = search.value; var p = search.selectionStart; render(); var s = root.querySelector('input[type=search]'); s.focus(); s.setSelectionRange(p, p); });
  var sort = h('select', { 'aria-label': 'Sort', onchange: function (e) { ui.sort = e.target.value; render(); } },
    [['recent', 'Recently updated'], ['rev', 'Most revisions'], ['made', 'Most cooked'], ['az', 'A to Z']].map(function (o) { return h('option', { value: o[0], selected: ui.sort === o[0] }, o[1]); }));
  return h('div', { class: 'tools' + (compact ? ' compact' : '') },
    h('div', { class: 'toolrow' }, h('div', { class: 'searchbox' }, icon('search'), search, compact ? null : h('kbd', { 'aria-hidden': 'true' }, '/')), compact ? null : sort),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Categories' }, groups().map(function (g) {
      var n = recipes.filter(g[1]).length;
      if (!n && g[0] !== 'All' && g[0] !== ui.cat) return null;
      return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.cat === g[0]), onclick: function () { ui.cat = g[0]; render(); } }, g[0], h('span', { class: 'n' }, n));
    })));
}
function tonight() {
  var pool = recipes.filter(function (r) { return !r.partial; });
  if (!pool.length) return null;
  if (ui.pick == null) { var d = today(), n = 0, i; for (i = 0; i < d.length; i++) n = (n * 31 + d.charCodeAt(i)) >>> 0; ui.pick = n; }
  return pool[ui.pick % pool.length];
}
function minutes(r) { return totalTime(stepsOf(r, cur(r))); }
function metaLine(r) {
  var v = cur(r), t = minutes(r), n = (v.ing || []).length;
  return h('div', { class: 'meta' },
    r.partial ? h('span', null, 'Summary only') : h('span', null, icon('list'), n + ' ingredients'),
    t ? h('span', null, icon('clock'), fmtSecs(t)) : null,
    r.versions.length > 1 ? h('span', null, icon('layers'), r.versions.length + ' versions') : null);
}
// A recipe can be cooked once it has ingredients; steps are optional
function canCook(r, v) { return !!(v.ing && v.ing.length); }
function cookLabel(r, v) { var p = progOf(r, v); return count(p.step) || count(p.ing) ? 'Resume cooking' : 'Start cooking'; }
function cookBtn(r, v, cls) {
  return canCook(r, v) ? h('button', { class: 'btn pri cookbtn ' + (cls || ''), type: 'button', onclick: function () { cookMode(r, v); } }, icon('play'), cookLabel(r, v)) : null;
}
function ingNames(v) {
  return (v.ing || []).map(function (t) { return t[2].replace(/\(.*?\)/g, '').split(',')[0].trim(); }).filter(Boolean).join(' · ');
}
function card(r) {
  var v = cur(r);
  return h('li', { class: 'card' },
    h('div', { class: 'cardimg' }, cover(r), favBtn(r, function () { render(); })),
    h('a', { class: 't', href: '#r-' + r.id }, r.title),
    metaLine(r),
    h('p', { class: 'ingpre' }, canCook(r, v) ? ingNames(v) : r.summary || v.label),
    cookBtn(r, v, 'sm'));
}
function row(r, sel) {
  var on = sel && sel.id === r.id;
  return h('li', { class: 'row' + (on ? ' on' : '') },
    cover(r, 'thumb'),
    h('div', { class: 'rt' }, h('a', { class: 't', href: '#r-' + r.id, 'aria-current': on ? 'true' : null }, r.title), metaLine(r)));
}
function renderList() {
  setNav('list');
  var split = isSplit(), sel = split && selected(), shown = filtered();
  var empty = h('div', { class: 'empty' }, h('p', null, recipes.length ? 'Nothing matches "' + ui.q + '" here.' : 'No recipes yet.'),
    ui.q || ui.cat !== 'All' ? h('button', { class: 'btn', type: 'button', onclick: function () { ui.q = ''; ui.cat = 'All'; render(); } }, 'Show all recipes') : null);
  if (sel) {
    show(h('div', { class: 'splitview' },
      h('div', { class: 'side' }, h('a', { class: 'back', href: '#' }, icon('back'), 'All recipes'), toolbar(true),
        shown.length ? h('ul', { class: 'rows' }, shown.map(function (r) { return row(r, sel); })) : empty),
      h('article', { class: 'pane', 'aria-label': sel.title, 'data-id': sel.id }, detailNodes(sel, true))));
    return;
  }
  var t = tonight(), filtering = ui.q || ui.cat !== 'All';
  show(
    t && !filtering ? h('section', { class: 'feature', 'aria-label': 'Cook tonight' },
      h('a', { class: 'fimg', href: '#r-' + t.id, tabindex: '-1', 'aria-hidden': 'true' }, cover(t, 'big')),
      h('div', { class: 'ftext' },
        h('p', { class: 'kicker' }, 'Cook tonight'),
        h('h1', null, h('a', { href: '#r-' + t.id }, t.title)),
        metaLine(t),
        h('p', { class: 'ingpre' }, ingNames(cur(t))),
        h('div', { class: 'acts' },
          cookBtn(t, cur(t)),
          h('button', { class: 'btn', type: 'button', onclick: function () { ui.pick = (ui.pick || 0) + 1; render(); } }, icon('shuffle'), 'Another one')))) :
      h('h1', { class: 'pagetitle' }, 'Recipes'),
    filtering ? null : importBox(),
    h('div', { class: 'listhead' },
      h('div', null, h('h2', null, filtering ? shown.length + (shown.length === 1 ? ' recipe' : ' recipes') : 'All recipes'),
        h('p', { class: 'mute' }, recipes.length + ' recipes from your chats with Claude, every version kept.')),
      h('button', { class: 'btn', type: 'button', onclick: function () { openEditor(null); } }, icon('plus'), 'Add a recipe')),
    toolbar(false),
    shown.length ? h('ul', { class: 'grid' }, shown.map(card)) : empty);
}
function favBtn(r, after) {
  var on = !!store.favs[r.id];
  return h('button', { class: 'star', type: 'button', 'aria-pressed': String(on), 'aria-label': (on ? 'Remove ' : 'Add ') + r.title + (on ? ' from' : ' to') + ' favorites',
    onclick: function () { if (on) delete store.favs[r.id]; else store.favs[r.id] = 1; save(); after(); } }, icon('heart', on));
}

/* ---------- add from a link ---------- */
// A pasted link is queued in imports/; a Claude task reads the page (schema.org Recipe data first, else the
// page text; for YouTube the description and any recipe page it links to) and saves the recipe.
// Pasted recipe text is turned into a recipe right here with Claude.
function urlId(u) { var n = 5381, i; for (i = 0; i < u.length; i++) n = (n * 33 + u.charCodeAt(i)) >>> 0; return 'u' + n.toString(36); }
function cleanUrl(s) {
  try { var u = new URL(s.trim()); } catch (e) { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  u.protocol = 'https:'; u.hash = '';
  // One address per YouTube video, so the same video is never imported twice
  var yt = /(^|\.)youtu\.be$/.test(u.hostname) ? u.pathname.slice(1) : /(^|\.)youtube\.com$/.test(u.hostname) ? (u.searchParams.get('v') || (u.pathname.match(/^\/(shorts|live|embed)\/([\w-]+)/) || [])[2]) : '';
  if (yt) return 'https://www.youtube.com/watch?v=' + yt;
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'si', 'feature'].forEach(function (k) { u.searchParams.delete(k); });
  return u.href;
}
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
function isVideo(u) { return /(^|\.)(youtube\.com|youtu\.be)$/.test(hostOf(u)); }
// The task reads every queued link, so starting it needs no arguments
function startImport() {
  if (!mcp || !IMPORT_TASK) return Promise.resolve(false);
  return mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: IMPORT_TASK }).then(function () { return true; });
}
function kick(imp) {
  return startImport().then(function (ok) {
    if (ok) return db.doc('imports/' + imp.id).update({ kicked: new Date().toISOString(), kickErr: '' });
  }, function (e) {
    return db.doc('imports/' + imp.id).update({ kickErr: (e && e.code) || 'error' });
  });
}
function addLink(url, err, btn) {
  var id = urlId(url), old = imports.filter(function (x) { return x.id === id; })[0];
  var have = old && old.recipe && recipes.filter(function (r) { return r.id === old.recipe; })[0];
  if (have) { toast('Already in your archive'); location.hash = 'r-' + have.id; return; }
  var imp = { url: url, kind: isVideo(url) ? 'video' : 'page', status: 'queued', created: new Date().toISOString(), kicked: '', kickErr: '', recipe: '', title: '', error: '', dismissed: false };
  btn.disabled = true;
  db.doc('imports/' + id).set(imp).then(function () {
    root.querySelector('#imp').value = '';
    btn.disabled = false;
    return kick(Object.assign({ id: id }, imp));
  }).catch(function (e) { btn.disabled = false; err.textContent = 'Could not save the link (' + ((e && e.code) || 'error') + ').'; });
}
// Pasted recipe text: Claude turns it into a recipe card in the page
function addText(text, err, btn) {
  if (!sample) { err.textContent = 'Paste a link, or open this page in claude.ai to turn pasted text into a recipe.'; return; }
  btn.disabled = true; btn.lastChild.textContent = 'Reading the recipe…'; err.textContent = '';
  var prompt = 'Turn the recipe in the text below into JSON for a recipe card. Use only what the text says: never invent or estimate amounts, times or steps. ' +
    'Answer with only one JSON object: {"title": string (the dish, sentence case), "cat": one of ' + JSON.stringify(CATS) + ', "tags": up to 4 short lowercase strings, ' +
    '"summary": one sentence, "servings": number or null, "ing": [[amount as a number or null, unit (one of cup, tbsp, tsp, oz, lb, g, ml, pinch, quart, or ""), "the rest of the line"]], ' +
    '"steps": [["short step title or \\"\\"", "what to do", seconds of waiting or cooking time named in the step, else 0]], "notes": string}. ' +
    'If the text holds no recipe, answer {"title": ""}.\n\n' + text.slice(0, 40000);
  sample.json(prompt, { modelTier: 'default' }).then(function (d) {
    if (!d || !d.title || !Array.isArray(d.ing) || !d.ing.length) throw { code: 'no_recipe' };
    return saveRecipe(d, '');
  }).then(function (id) {
    root.querySelector('#imp').value = '';
    toast('Recipe added'); location.hash = 'r-' + id;
  }, function (e) {
    btn.disabled = false; btn.lastChild.textContent = 'Make recipe card';
    err.textContent = e && e.code === 'no_recipe' ? 'Claude found no ingredient list in that text.' :
      e && e.code === 'not_granted' ? 'This page needs your OK to ask Claude.' : 'Could not read that (' + ((e && e.code) || 'error') + '). Try again.';
  });
}
function saveRecipe(d, src) {
  var id = slug(String(d.title));
  while (recipes.some(function (x) { return x.id === id; })) id += '-2';
  var num = function (x) { return x == null || x === '' || isNaN(+x) ? null : +x; };
  var ver = { v: 1, label: String(d.title), date: today(), changes: src ? 'Imported from ' + hostOf(src) + '.' : 'Added from pasted text.',
    servings: num(d.servings),
    ing: d.ing.filter(Array.isArray).map(function (t) { return [num(t[0]), String(t[1] || ''), String(t[2] || '')]; }),
    steps: (Array.isArray(d.steps) ? d.steps : []).filter(Array.isArray).map(function (s) { return [String(s[0] || ''), String(s[1] || ''), num(s[2]) || 0]; }),
    notes: String(d.notes || '') };
  return db.doc('recipes/' + id).set({ title: String(d.title), cat: CATS.indexOf(d.cat) >= 0 ? d.cat : 'Other', tags: (Array.isArray(d.tags) ? d.tags : []).slice(0, 4).map(String),
    src: src, srcTitle: '', summary: String(d.summary || ''), current: 1, updated: today(), partial: false, versions: [ver] }).then(function () { return id; });
}
function importRow(x) {
  var r = x.recipe && recipes.filter(function (y) { return y.id === x.recipe; })[0];
  var age = (Date.now() - new Date(x.created)) / 60000, stuck = (x.status === 'queued' || x.status === 'working') && age > 15;
  var dismiss = h('button', { class: 'linkbtn', type: 'button', onclick: function () { db.doc('imports/' + x.id).update({ dismissed: true }); } }, 'Dismiss');
  var retry = h('button', { class: 'linkbtn', type: 'button', onclick: function () { retry.disabled = true; db.doc('imports/' + x.id).update({ status: 'queued', error: '' }).then(function () { return kick(x); }); } }, 'Try again');
  var msg;
  if (x.status === 'done' && r) msg = [h('span', null, 'Added '), h('a', { href: '#r-' + r.id }, r.title)];
  else if (x.status === 'failed') msg = h('span', { class: 'err' }, x.error || 'No recipe found on that page.', ' You can paste the recipe text instead.');
  else if (x.kickErr) msg = h('span', { class: 'err' }, x.kickErr === 'not_in_manifest' || x.kickErr === 'approval_required' ? 'Allow this page to use Claude Code Remote, then try again.' :
    x.kickErr === 'server_not_connected' || x.kickErr === 'needs_reauth' ? 'Connect Claude Code Remote in claude.ai Settings, Connectors, then try again.' : 'Could not start Claude (' + x.kickErr + ').');
  else if (stuck) msg = h('span', null, 'This is taking longer than usual.');
  else if (x.kicked || x.status === 'working') msg = h('span', null, h('i', { class: 'spin', 'aria-hidden': 'true' }), 'Claude is reading the ' + (x.kind === 'video' ? 'video' : 'page') + '. This takes a minute or two.');
  else msg = h('span', null, mcp ? 'Starting Claude…' : 'Saved. Open this page in claude.ai to have Claude read it.');
  return h('li', null,
    h('a', { class: 'host', href: x.url, target: '_blank', rel: 'noopener' }, isVideo(x.url) ? 'YouTube' : hostOf(x.url)),
    h('div', { class: 'st', 'aria-live': 'polite' }, msg),
    h('div', { class: 'ia' }, x.status === 'failed' || x.kickErr || stuck ? retry : null, x.status === 'working' && !stuck ? null : dismiss));
}
function importBox() {
  if (!db) return null;
  var err = h('p', { class: 'err', role: 'alert' });
  var input = h('input', { id: 'imp', type: 'text', inputmode: 'url', autocomplete: 'off', placeholder: 'Paste a YouTube or recipe link', 'aria-label': 'Recipe link or recipe text' });
  var btn = h('button', { class: 'btn pri', type: 'submit' }, icon('plus'), 'Make recipe card');
  var form = h('form', { class: 'impform', onsubmit: function (e) {
    e.preventDefault(); err.textContent = '';
    var v = input.value.trim(), url = /^\S+$/.test(v) ? cleanUrl(/^[\w-]+(\.[\w-]+)+\//.test(v) ? 'https://' + v : v) : '';
    if (!v) { input.focus(); return; }
    if (url) addLink(url, err, btn);
    else if (v.length > 60) addText(v, err, btn);
    else err.textContent = 'That does not look like a link. Paste the whole address, starting with https://';
  } }, h('div', { class: 'searchbox' }, icon('link'), input), btn);
  var list = imports.filter(function (x) { return !x.dismissed; }).sort(function (a, b) { return (b.created || '').localeCompare(a.created || ''); }).slice(0, 5);
  return h('section', { class: 'importer', 'aria-label': 'Add a recipe from a link' },
    h('h2', null, 'Add a recipe from a link'),
    h('p', { class: 'mute' }, 'Paste a YouTube video or any recipe page and Claude makes the recipe card. You can paste the recipe text itself too.'),
    form, err,
    list.length ? h('ul', { class: 'imports' }, list.map(importRow)) : null);
}

/* ---------- detail ---------- */
function renderDetail(r) { setNav('list'); show(h('article', { class: 'page' }, detailNodes(r, false))); }
// Redraw after a change inside a recipe
function redraw() { render(); }
function detailNodes(r, inPane) {
  if (ui.cur !== r.id) { ui.cur = r.id; ui.ver = r.current; ui.cmp = undefined; ui.scale = 1; }
  var v = getV(r, ui.ver) || cur(r), prev = getV(r, v.v - 1);
  var cmpN = ui.cmp === undefined ? (prev ? prev.v : 0) : ui.cmp, cv = cmpN ? getV(r, cmpN) : null;
  var steps = stepsOf(r, v), diff = cv && v.ing && cv.ing && cv.ing.length ? diffIng(cv.ing, v.ing) : null;
  var full = v.ing && v.ing.length, time = totalTime(steps);

  var rail = r.versions.length > 1 ? h('div', { class: 'rail', role: 'group', 'aria-label': 'Versions' }, r.versions.slice().sort(function (a, b) { return a.v - b.v; }).map(function (x) {
    return h('button', { class: 'ver', type: 'button', 'aria-pressed': String(x.v === v.v), onclick: function () { ui.ver = x.v; ui.cmp = undefined; redraw(r); } },
      h('b', null, 'Version ' + x.v + (x.v === r.current ? ', latest' : '')), h('span', null, x.label), h('span', null, fmtDate(x.date)));
  })) : null;
  var cmpSel = h('select', { id: 'cmp', onchange: function (e) { ui.cmp = +e.target.value; redraw(r); } },
    h('option', { value: 0, selected: !cmpN }, 'Nothing'),
    r.versions.filter(function (x) { return x.v !== v.v; }).map(function (x) { return h('option', { value: x.v, selected: x.v === cmpN }, 'Version ' + x.v + ': ' + x.label); }));

  var custom = h('input', { type: 'number', min: '0.25', step: '0.25', value: ui.scale, 'aria-label': 'Batch multiplier',
    onchange: function (e) { var n = +e.target.value; if (n > 0) { ui.scale = n; redraw(r); } } });
  var ctrl = full ? h('div', { class: 'ctrl' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Batch size' }, [0.5, 1, 2, 3].map(function (s) { return h('button', { type: 'button', 'aria-pressed': String(ui.scale === s), onclick: function () { ui.scale = s; redraw(r); } }, s === 0.5 ? '½×' : s + '×'); })),
    custom,
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.metric), onclick: function () { ui.metric = !ui.metric; save(); redraw(r); } }, 'Metric')) : null;

  var fact = function (ic, big, small) { return h('div', { class: 'fact' }, icon(ic), h('b', null, big), h('span', null, small)); };
  return [
    inPane ? null : h('a', { class: 'back', href: '#' }, icon('back'), 'All recipes'),
    h('header', { class: 'rhead' },
      h('div', { class: 'heroimg' }, cover(r, 'hero'), creditLine(r)),
      h('div', { class: 'rtitle' },
        h('p', { class: 'kicker' }, r.cat),
        h(inPane ? 'h2' : 'h1', { class: 'title' }, r.title),
        h('p', { class: 'lede' }, v.changes || r.summary || v.label)),
      h('div', { class: 'rbody' },
        h('div', { class: 'facts' },
          time ? fact('clock', fmtSecs(time), 'timed steps') : null,
          v.servings ? fact('users', fmtQty(v.servings * ui.scale), 'servings') : null,
          full ? fact('list', String(v.ing.length), 'ingredients') : null,
          store.made[r.id] ? fact('check', String(store.made[r.id]), store.made[r.id] === 1 ? 'time cooked' : 'times cooked') : null),
        h('div', { class: 'acts' },
          cookBtn(r, v),
          favBtn(r, function () { redraw(r); }),
          h('button', { class: 'btn', type: 'button', onclick: function () { copy(recipeText(r, v, ui.scale)); } }, icon('copy'), 'Copy'),
          h('button', { class: 'btn', type: 'button', onclick: function () { openEditor(r); } }, icon('plus'), 'New version'),
          photoBtn(r),
          r.src && /^https:\/\//.test(r.src) ? h('a', { class: 'btn quiet', href: r.src, target: '_blank', rel: 'noopener' }, icon('link'), /^https:\/\/claude\.ai\//.test(r.src) ? 'Source chat' : 'Source') : null))),
    !full ? h('div', { class: 'banner' }, h('b', null, 'Summary only. '), r.summary || '', ' The full recipe is in the source chat. Add it here with New version.') : null,
    full ? h('div', { class: 'cols' },
      h('section', { class: 'panel ingp' }, h('h2', null, 'Ingredients'), ctrl, ingChecklist(r, v)),
      steps.length ? h('section', { class: 'panel' }, h('h2', null, 'Method'), stepChecklist(r, v, steps)) : null) : null,
    v.notes ? h('section', { class: 'panel' }, h('h2', null, 'Notes'), h('p', { style: 'margin:0' }, v.notes)) : null,
    r.versions.length > 1 ? h('section', { class: 'panel' },
      h('h2', null, 'Versions'),
      h('p', { class: 'mute' }, 'Showing version ' + v.v + ', ' + fmtDate(v.date) + ': ' + v.label + '.'),
      rail,
      h('div', { class: 'ctrl noprint', style: 'margin:12px 0 0' }, h('label', { for: 'cmp', class: 'mute' }, 'Compare with'), cmpSel),
      diff ? (diff.length ? h('ul', { class: 'diff noprint' }, diff.map(function (d) {
        return h('li', { class: d.k }, h('span', { class: 'k' }, d.k === 'add' ? 'Added' : d.k === 'del' ? 'Removed' : 'Changed'), d.t);
      })) : h('p', { class: 'mute noprint' }, 'Same ingredients and amounts.')) : null) : null,
    ideasPanel(r)];
}

/* ---------- cooking checklists ---------- */
// A progress line with a Clear button; paint() refreshes it without redrawing the page
function progLine(total, done, noun, onClear) {
  var txt = h('span', { 'aria-live': 'polite' }), clr = h('button', { class: 'linkbtn', type: 'button', onclick: onClear }, 'Clear');
  var bar = h('i'), el = h('div', { class: 'prog' }, h('div', { class: 'track', 'aria-hidden': 'true' }, bar), h('div', { class: 'pl' }, txt, clr));
  el.paint = function () {
    var n = done();
    txt.textContent = (n === total ? 'All ' : n + ' of ') + total + ' ' + noun;
    bar.style.width = (total ? n / total * 100 : 0) + '%';
    clr.hidden = !n; el.classList.toggle('full', n === total);
  };
  el.paint();
  return el;
}
function ingChecklist(r, v, pre) {
  var p = progOf(r, v), boxes = [];
  var line = progLine(v.ing.length, function () { return count(p.ing); }, 'gathered', function () {
    p.ing = {}; keepProg(); boxes.forEach(function (b) { b.checked = false; }); line.paint(); paintCookBtn(r, v);
  });
  var list = h('ul', { class: 'ing' }, v.ing.map(function (t, i) {
    var id = (pre || 'i') + '-' + r.id + '-' + i, box = h('input', { type: 'checkbox', id: id, checked: !!p.ing[i] });
    box.addEventListener('change', function () { if (box.checked) p.ing[i] = 1; else delete p.ing[i]; keepProg(); line.paint(); paintCookBtn(r, v); });
    boxes.push(box);
    return h('li', null, h('label', { for: id }, box, h('span', null, h('b', null, qtyUnit(t, ui.scale)), ' ', t[2])));
  }));
  line.paint();
  return [line, list];
}
function paintCookBtn(r, v) { var cb = root.querySelector('.rhead .cookbtn'); if (cb) cb.lastChild.textContent = cookLabel(r, v); }
function stepChecklist(r, v, steps) {
  var p = progOf(r, v), items = [], finish;
  function paintAll() {
    var next = -1;
    items.forEach(function (li, i) {
      var d = !!p.step[i]; li.classList.toggle('done', d); li.querySelector('input').checked = d;
      if (!d && next < 0) next = i;
    });
    items.forEach(function (li, i) { li.classList.toggle('now', i === next && count(p.step) > 0); });
    finish.hidden = count(p.step) !== steps.length;
    paintCookBtn(r, v);
    line.paint();
  }
  var line = progLine(steps.length, function () { return count(p.step); }, 'steps done', function () { p.step = {}; keepProg(); paintAll(); });
  var list = h('ol', { class: 'steps' }, steps.map(function (s, i) {
    var box = h('input', { type: 'checkbox', 'aria-label': 'Step ' + (i + 1) + ' done' });
    box.addEventListener('change', function () { if (box.checked) p.step[i] = 1; else delete p.step[i]; keepProg(); paintAll(); });
    var li = h('li', null, h('label', { class: 'sn' }, box, h('span', { 'aria-hidden': 'true' }, i + 1)),
      h('div', null, s[0] ? h('b', null, s[0]) : null, h('div', null, s[1]), s[2] ? timerBtn(s) : null));
    items.push(li);
    return li;
  }));
  finish = h('div', { class: 'finish' }, h('p', null, 'Every step is done.'),
    h('button', { class: 'btn pri', type: 'button', onclick: function () { markCooked(r, v); } }, icon('check'), 'Mark as cooked'));
  paintAll();
  return [line, list, finish];
}
function markCooked(r, v) {
  store.made[r.id] = (store.made[r.id] || 0) + 1; save();
  var p = progOf(r, v); p.ing = {}; p.step = {}; keepProg();
  redraw(r); toast('Marked as cooked');
}

/* ---------- improvement ideas ---------- */
function ideaKey(r, it) { return r.id + '|' + it.title; }
function ideaList(r, compact) {
  var s = ideas[r.id];
  return h('ul', { class: 'ideas' }, s.items.map(function (it) {
    var tried = store.tried[ideaKey(r, it)];
    return h('li', null,
      h('h3', null, it.title, tried ? h('span', { class: 'tag rev', style: 'margin-left:8px;vertical-align:middle' }, 'Tried') : null),
      compact ? null : h('p', { class: 'mute' }, it.why),
      h('p', null, it.change),
      h('button', { class: 'btn quiet noprint', type: 'button', onclick: function () { openEditor(r, it); } }, icon('spark'), 'Try this as a new version'));
  }));
}
function ideasPanel(r) {
  var s = ideas[r.id], has = s && s.items && s.items.length;
  var err = h('p', { class: 'err', role: 'alert' });
  var btn = sample && db ? h('button', { class: 'btn', type: 'button', onclick: function () { suggest(r, btn, err); } }, icon('spark'), has ? 'Suggest more ideas' : 'Suggest ideas') : null;
  return h('section', { class: 'panel noprint', id: 'ideas' },
    h('h2', null, 'Ways to make it better'),
    has && s.forVersion < r.current ? h('p', { class: 'mute' }, 'Written for version ' + s.forVersion + '. Some ideas may already be in the latest version.') : null,
    has ? ideaList(r, false) : h('p', { class: 'mute' }, btn ? 'No ideas yet. Ask Claude for a few specific changes to this version.' : 'No ideas yet.'),
    err, btn);
}
function suggest(r, btn, err) {
  var v = cur(r), s = ideas[r.id], keep = s && s.forVersion === r.current ? s.items : [];
  btn.disabled = true; btn.lastChild.textContent = 'Asking Claude…'; err.textContent = '';
  var prompt = 'You improve home recipes. Suggest 3 specific, cooking-accurate improvements to the recipe below. ' +
    'Each must give amounts or times, must not repeat what the recipe already does, and must not repeat these existing ideas: ' +
    (keep.map(function (x) { return x.title; }).join('; ') || 'none') + '.\n' +
    'Answer with only a JSON array of objects with string fields "title" (under 60 characters, sentence case), "why" (one sentence) and "change" (one or two sentences, what to do).\n\n' +
    recipeText(r, v, 1);
  sample.json(prompt, { modelTier: 'default' }).then(function (out) {
    var items = (Array.isArray(out) ? out : []).filter(function (x) { return x && typeof x.title === 'string' && typeof x.change === 'string'; })
      .slice(0, 3).map(function (x) { return { title: x.title.slice(0, 80), why: String(x.why || ''), change: x.change }; });
    if (!items.length) throw { code: 'empty' };
    return db.doc('ideas/' + r.id).set({ forVersion: r.current, generated: today(), items: keep.concat(items) });
  }).then(function () { toast('Added new ideas'); }, function (e) {
    btn.disabled = false; btn.lastChild.textContent = 'Try again';
    err.textContent = e && e.code === 'not_granted' ? 'Claude is not allowed to answer from this page.' :
      e && e.code === 'rate_limited' ? 'Too many requests. Wait a minute, then try again.' : 'Claude could not suggest ideas this time.';
  });
}
function renderImprove() {
  setNav('improve');
  var list = recipes.filter(function (r) { return ideas[r.id] && ideas[r.id].items.length; }).sort(function (a, b) { return a.title.localeCompare(b.title); });
  var total = list.reduce(function (n, r) { return n + ideas[r.id].items.length; }, 0);
  var tried = list.reduce(function (n, r) { return n + ideas[r.id].items.filter(function (it) { return store.tried[ideaKey(r, it)]; }).length; }, 0);
  show(
    h('section', { class: 'hero' }, h('div', null, h('h1', null, 'Make them better'),
      h('p', { class: 'mute' }, total ? total + ' ideas for ' + list.length + ' recipes. You have tried ' + tried + '. Choose Try this to start a new version with the change filled in.' : ''))),
    list.length ? h('div', null, list.map(function (r) {
      return h('section', { class: 'panel' },
        h('div', { class: 'mini' }, cover(r, 'thumb'),
          h('div', { class: 'rt' }, h('h2', null, h('a', { href: '#r-' + r.id }, r.title)), metaLine(r)),
          cookBtn(r, cur(r))),
        ideaList(r, true));
    })) : h('div', { class: 'empty' }, h('p', null, 'No ideas yet. Open a recipe and choose Suggest ideas.')));
}

/* ---------- timers ---------- */
var timers = {};
function timerBtn(s) {
  var key = s[1], b = h('button', { class: 'btn quiet timer', type: 'button' });
  function paint() {
    var t = timers[key];
    if (!t) { b.textContent = 'Start ' + fmtSecs(s[2]) + ' timer'; return; }
    var left = Math.max(0, Math.round((t.end - Date.now()) / 1000));
    b.textContent = left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' left, tap to stop' : 'Done';
    if (left && b.isConnected) setTimeout(paint, 1000);
  }
  b.addEventListener('click', function () {
    if (timers[key]) { clearTimeout(timers[key].id); delete timers[key]; paint(); return; }
    timers[key] = { end: Date.now() + s[2] * 1000, id: setTimeout(function () { ding(s[0] || 'Timer'); delete timers[key]; }, s[2] * 1000) };
    paint();
  });
  paint();
  return b;
}
function ding(label) {
  toast(label + ': time is up');
  try {
    var a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
    o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = 0.2; o.start(); o.stop(a.currentTime + 0.6);
  } catch (e) { /* sound is optional */ }
  if (navigator.vibrate) navigator.vibrate([300, 100, 300]);
}

/* ---------- cook mode ---------- */
// Gather the ingredients first, then one step at a time; progress is kept per recipe version
function cookMode(r, v) {
  var steps = stepsOf(r, v), p = progOf(r, v), lock = null, el, showIng = false;
  var gather = v.ing && v.ing.length ? 1 : 0, n = gather + steps.length;
  var i = gather && !count(p.step) && count(p.ing) < v.ing.length ? 0 : gather;
  while (i >= gather && i < n - 1 && p.step[i - gather]) i++;
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {});
  function close() { if (lock) lock.release(); el.remove(); document.removeEventListener('keydown', key); document.body.classList.remove('locked'); redraw(r); }
  function finish() { close(); markCooked(r, v); }
  function key(e) {
    if (e.target.tagName === 'INPUT' && e.key !== 'Escape') return;
    if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') close();
  }
  function go(d) { if (d > 0 && i >= gather) { p.step[i - gather] = 1; keepProg(); } jump(i + d); }
  function jump(to) { i = Math.min(n - 1, Math.max(0, to)); paint(); var b = el.querySelector('footer .pri'); if (b) b.focus({ preventScroll: true }); }
  function toggleDone() { var k = i - gather; if (p.step[k]) delete p.step[k]; else p.step[k] = 1; keepProg(); paint(); }
  function paint() {
    var k = i - gather, s = k >= 0 ? steps[k] : null, last = i === n - 1, doneN = count(p.step);
    var segs = [];
    if (gather) segs.push(h('button', { type: 'button', class: 'seg-i' + (count(p.ing) === v.ing.length ? ' done' : '') + (i === 0 ? ' now' : ''), 'aria-label': 'Ingredients', 'aria-current': i === 0 ? 'step' : null, onclick: function () { jump(0); } }, h('i')));
    steps.forEach(function (x, j) {
      segs.push(h('button', { type: 'button', class: 'seg-i' + (p.step[j] ? ' done' : '') + (j === k ? ' now' : ''), 'aria-label': 'Step ' + (j + 1) + (p.step[j] ? ', done' : ''), 'aria-current': j === k ? 'step' : null, onclick: function () { jump(j + gather); } }, h('i')));
    });
    el.classList.toggle('with-ing', showIng && !!s);
    el.replaceChildren(h('div', { style: 'display:contents' },
      h('header', null, h('b', null, r.title), h('div', { class: 'acts' },
        s && gather ? h('button', { class: 'btn', type: 'button', 'aria-expanded': String(showIng), onclick: function () { showIng = !showIng; paint(); } }, icon('list'), 'Ingredients') : null,
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Exit'))),
      h('div', { class: 'cprog' },
        h('div', { class: 'segs', role: 'group', 'aria-label': 'Progress' }, segs),
        h('p', { class: 'mute' }, steps.length ? (doneN === steps.length ? 'All ' : doneN + ' of ') + steps.length + ' steps done' : count(p.ing) + ' of ' + v.ing.length + ' ingredients gathered')),
      s && showIng ? h('aside', { class: 'cing panel', 'aria-label': 'Ingredients' }, ingChecklist(r, v, 'c')) : null,
      s ? h('div', { class: 'stage' },
        h('div', { class: 'num' }, 'Step ' + (k + 1) + ' of ' + steps.length),
        s[0] ? h('h2', null, s[0]) : null,
        h('div', { class: 'txt' }, s[1]),
        h('div', { class: 'acts stepacts' },
          h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!!p.step[k]), onclick: toggleDone }, icon('check'), p.step[k] ? 'Done' : 'Mark done'),
          s[2] ? timerBtn(s) : null)) :
        h('div', { class: 'stage gather' },
          h('div', { class: 'num' }, steps.length ? 'Before you start' : 'Ingredients'),
          h('h2', null, 'Gather your ingredients'),
          h('div', { class: 'panel' }, ingChecklist(r, v, 'g'))),
      h('footer', null,
        h('button', { class: 'btn', type: 'button', disabled: i === 0, onclick: function () { go(-1); } }, 'Previous'),
        last ? h('button', { class: 'btn pri', type: 'button', onclick: finish }, icon('check'), 'Finish')
          : h('button', { class: 'btn pri', type: 'button', onclick: function () { go(1); } }, k < 0 ? 'Start step 1' : 'Next step'))));
  }
  el = h('div', { class: 'cook', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cooking ' + r.title });
  document.body.append(el); document.body.classList.add('locked');
  document.addEventListener('keydown', key);
  paint();
  var f = el.querySelector('footer .pri'); if (f) f.focus({ preventScroll: true });
}

/* ---------- editor ---------- */
var modalReturn = null, modalGuard = null;
function modal(node, guard) {
  closeModal(true);
  modalReturn = document.activeElement; modalGuard = guard || null;
  var close = h('button', { class: 'iconbtn close', type: 'button', 'aria-label': 'Close', onclick: function () { closeModal(); } }, icon('x'));
  node.prepend(close);
  var m = h('div', { class: 'modal', id: 'modal', role: 'dialog', 'aria-modal': 'true', onclick: function (e) { if (e.target === m) closeModal(); } }, node);
  document.body.append(m); document.body.classList.add('locked');
}
function closeModal(force) {
  var m = document.getElementById('modal');
  if (!m) return;
  if (!force && modalGuard && modalGuard()) {
    var sh = m.querySelector('.sheet'), bar = sh.querySelector('.discard');
    if (!bar) {
      bar = h('div', { class: 'banner discard', role: 'alert' }, 'Discard your changes? ',
        h('button', { class: 'btn', type: 'button', onclick: function () { closeModal(true); } }, 'Discard'), ' ',
        h('button', { class: 'btn quiet', type: 'button', onclick: function () { bar.remove(); } }, 'Keep editing'));
      sh.insertBefore(bar, sh.children[1]);
    }
    bar.querySelector('button').focus();
    return;
  }
  m.remove(); document.body.classList.remove('locked'); modalGuard = null;
  if (modalReturn && modalReturn.isConnected) modalReturn.focus();
}
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.getElementById('modal')) { closeModal(); return; }
  var t = e.target.tagName;
  if (e.key === '/' && t !== 'INPUT' && t !== 'TEXTAREA' && t !== 'SELECT' && !document.getElementById('modal')) {
    var s = root.querySelector('input[type=search]'); if (s) { e.preventDefault(); s.focus(); }
  }
});
function openEditor(r, idea) {
  var b = r ? cur(r) : null, f = {}, errP = h('p', { class: 'err', role: 'alert' }), sheetSave;
  function field(label, el, id) { el.id = id; f[id] = el; return h('label', { for: id }, label, el); }
  var steps0 = b ? stepsOf(r, b) : [];
  modal(h('div', { class: 'sheet' },
    h('h2', { style: 'margin-bottom:14px' }, r ? 'New version of ' + r.title : 'Add a recipe'),
    r ? null : field('Title', h('input', { type: 'text' }), 'e_title'),
    r ? null : field('Category', h('select', null, CATS.map(function (c) { return h('option', { value: c }, c); })), 'e_cat'),
    r ? null : field('Source chat link (optional)', h('input', { type: 'url', placeholder: 'https://claude.ai/chat/…' }), 'e_src'),
    idea ? h('p', { class: 'banner' }, h('b', null, 'Idea: '), idea.change, ' Edit the ingredients and method below to match, then save.') : null,
    field('Version name', h('input', { type: 'text', value: idea ? idea.title : b ? b.label : '' }), 'e_label'),
    field(r ? 'What changed' : 'About this version', h('textarea', { style: 'min-height:70px' }, idea ? idea.change : ''), 'e_changes'),
    field('Servings', h('input', { type: 'number', min: '0', step: 'any', value: b && b.servings ? b.servings : '' }), 'e_serv'),
    field('Ingredients, one per line (for example: 1 cup coconut milk)', h('textarea', null, b && b.ing ? b.ing.map(lineOf).join('\n') : ''), 'e_ing'),
    field('Method, one step per line (Title: what to do, add "(10 min)" for a timer)', h('textarea', null, steps0.map(function (s) { return (s[0] ? s[0] + ': ' : '') + s[1]; }).join('\n')), 'e_steps'),
    field('Notes', h('textarea', { style: 'min-height:70px' }, b && b.notes ? b.notes : ''), 'e_notes'),
    errP,
    h('div', { class: 'acts' }, sheetSave = h('button', { class: 'btn pri', type: 'button', onclick: submit }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: function () { closeModal(); } }, 'Cancel'))),
    function () { return snap() !== start; });
  function snap() { return Object.keys(f).map(function (k) { return f[k].value; }).join('\u0000'); }
  var start = snap();
  (f.e_title || f.e_label).focus();
  function submit() {
    var label = f.e_label.value.trim();
    if (!r && !f.e_title.value.trim()) { errP.textContent = 'Give the recipe a title.'; return; }
    if (!label) { errP.textContent = 'Give this version a name.'; return; }
    var ing = f.e_ing.value.split('\n').filter(function (l) { return l.trim(); }).map(parseLine);
    var st = f.e_steps.value.split('\n').filter(function (l) { return l.trim(); }).map(function (l) {
      var m = l.match(/^(.{1,40}?):\s+(.*)$/), t = m ? m[1] : '', x = m ? m[2] : l.trim(), tm = x.match(/(\d+)\s*(min|minutes|hr|hours?)\b/i);
      return [t, x, tm ? +tm[1] * (/^h/i.test(tm[2]) ? 3600 : 60) : 0];
    });
    var ver = { v: r ? Math.max.apply(null, r.versions.map(function (x) { return x.v; })) + 1 : 1, label: label, date: today(), changes: f.e_changes.value.trim(),
      servings: f.e_serv.value ? +f.e_serv.value : null, ing: ing, steps: st, notes: f.e_notes.value.trim() };
    if (!db) { errP.textContent = 'Not connected, so nothing can be saved. Open this page signed in on claude.ai.'; return; }
    var id, p, btn = sheetSave;
    if (r) {
      id = r.id;
      p = db.doc('recipes/' + id).update({ versions: r.versions.concat([ver]), current: ver.v, updated: today(), partial: false });
    } else {
      var src = f.e_src.value.trim();
      id = slug(f.e_title.value);
      while (recipes.some(function (x) { return x.id === id; })) id += '-2';
      p = db.doc('recipes/' + id).set({ title: f.e_title.value.trim(), cat: f.e_cat.value, tags: [], src: /^https:\/\//.test(src) ? src : '', srcTitle: '', current: 1, updated: today(), partial: false, versions: [ver] });
    }
    btn.disabled = true; btn.textContent = 'Saving…'; errP.textContent = '';
    p.then(function () {
      if (r && idea) { store.tried[ideaKey(r, idea)] = 1; save(); }
      closeModal(true); ui.cur = null; location.hash = 'r-' + id; render(); toast('Saved');
    }, function (e) { btn.disabled = false; btn.textContent = 'Save'; errP.textContent = 'Could not save (' + ((e && e.code) || 'error') + '). Try again.'; });
  }
}

/* ---------- router ---------- */
function setNav(which) { document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === which) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); }
function render() {
  var hash = location.hash.replace(/^#/, '');
  if (hash === 'improve') return renderImprove();
  if (!loaded.recipes) {
    if (loadErr) show(h('div', { class: 'empty' }, h('p', { class: 'err' }, loadErr)));
    return;
  }
  root.removeAttribute('aria-busy');
  var m = hash.match(/^r-(.+)$/), r = m && recipes.filter(function (x) { return x.id === m[1]; })[0];
  if (r && !isSplit()) renderDetail(r); else renderList();
}
wide.addEventListener('change', function () { if (!busy()) render(); });
function busy() {
  var ae = document.activeElement;
  return document.getElementById('modal') || document.querySelector('.cook') || (ae && ae.tagName === 'INPUT' && (ae.type === 'search' || ae.id === 'imp'));
}
function refresh() { if (!busy()) render(); }
window.addEventListener('hashchange', function () {
  if (!isSplit()) window.scrollTo(0, 0);
  render();
  var pane = root.querySelector('.pane');
  if (pane) pane.scrollTop = 0;
  var t = pane && selected() ? pane.querySelector('.title') : root.querySelector('h1');
  if (t) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }
});
var loadTimer = setTimeout(function () {
  if (!loaded.recipes) { loadErr = 'Still connecting to your recipes. Check your connection; this page keeps trying.'; render(); }
}, 10000);
function fail(e) { loadErr = 'Could not load your recipes (' + ((e && e.code) || 'error') + ').'; render(); }
function start(d) {
  if (!d) { loadErr = 'Open this page signed in to claude.ai to see your recipes.'; render(); return; }
  db = d;
  db.collection('recipes').onSnapshot(function (snap) {
    recipes = snap.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); }).filter(function (r) { return r.versions && r.versions.length; });
    loaded.recipes = true; loadErr = ''; clearTimeout(loadTimer); refresh();
  }, fail);
  db.collection('ideas').onSnapshot(function (snap) {
    ideas = {}; snap.docs.forEach(function (x) { ideas[x.id] = x.data(); });
    loaded.ideas = true; refresh();
  }, function () { /* ideas are optional */ });
  db.collection('photos').onSnapshot(function (snap) {
    photos = {}; credits = {};
    snap.docs.forEach(function (x) { var d = x.data(); if (d.asset) { photos[x.id] = d.url || '/_blob/' + d.asset; if (d.credit) credits[x.id] = d; } });
    refresh();
  }, function () { /* photos are optional */ });
  db.collection('imports').onSnapshot(function (snap) {
    imports = snap.docs.map(function (x) { return Object.assign({ id: x.id }, x.data()); });
    refresh();
  }, function () { /* imports are optional */ });
  db.doc('prefs/me').onSnapshot(function (snap) {
    var d = snap.exists ? snap.data() : {};
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) return;
    store = { favs: Object.assign({}, d.favs), made: Object.assign({}, d.made), tried: Object.assign({}, d.tried) };
    ui.metric = !!d.metric; loaded.prefs = true; refresh();
  }, function () { /* prefs are optional */ });
}
if (window.claude && window.claude.use) {
  window.claude.use('db').then(start, function () { start(null); });
  window.claude.use('assets').then(function (x) { assets = x; if (assets && loaded.recipes) refresh(); }, function () {});
  window.claude.use('sample').then(function (x) { sample = x; if (sample && loaded.recipes) refresh(); }, function () {});
  window.claude.use('mcp').then(function (x) { mcp = x; }, function () {});
} else start(null);
})();
