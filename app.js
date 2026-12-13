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
   prefs/me      favorites, cooked counts, tried ideas and the metric setting, shared by your devices */
var db = null, sample = null;
var recipes = [], ideas = {}, loaded = { recipes: false, ideas: false, prefs: false }, loadErr = '';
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
  check: 'M5 12.5l4.5 4.5L19 7.5'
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
function renderList() {
  setNav('list');
  var split = isSplit(), sel = split && selected();
  var q = ui.q.toLowerCase().trim(), terms = q ? q.split(/\s+/) : [];
  var groups = [['All', function () { return true; }], ['Favorites', function (r) { return store.favs[r.id]; }], ['Revised', function (r) { return r.versions.length > 1; }]]
    .concat(CATS.map(function (c) { return [c, function (r) { return r.cat === c; }]; }));
  var test = (groups.filter(function (g) { return g[0] === ui.cat; })[0] || groups[0])[1];
  var shown = recipes.filter(function (r) {
    if (!test(r)) return false;
    var hs = haystack(r);
    return terms.every(function (t) { return hs.indexOf(t) >= 0; });
  });
  shown.sort(function (a, b) {
    if (ui.sort === 'az') return a.title.localeCompare(b.title);
    if (ui.sort === 'rev') return b.versions.length - a.versions.length || a.title.localeCompare(b.title);
    if (ui.sort === 'made') return (store.made[b.id] || 0) - (store.made[a.id] || 0) || a.title.localeCompare(b.title);
    return (b.updated || '').localeCompare(a.updated || '');
  });
  if (split && !sel) sel = shown[0] || null;
  var revs = recipes.reduce(function (a, r) { return a + r.versions.length; }, 0);
  var search = h('input', { type: 'search', placeholder: 'Search titles, ingredients, tags', 'aria-label': 'Search recipes', value: ui.q });
  search.addEventListener('input', function () { ui.q = search.value; var p = search.selectionStart; renderList(); var s = root.querySelector('input[type=search]'); s.focus(); s.setSelectionRange(p, p); });
  var sort = h('select', { 'aria-label': 'Sort', onchange: function (e) { ui.sort = e.target.value; renderList(); } },
    [['recent', 'Recently updated'], ['rev', 'Most revisions'], ['made', 'Most cooked'], ['az', 'A to Z']].map(function (o) { return h('option', { value: o[0], selected: ui.sort === o[0] }, o[1]); }));
  show(
    h('section', { class: 'hero' },
      h('div', null, h('h1', null, 'What Claude cooked up'),
        h('p', { class: 'mute' }, recipes.length + ' recipes, ' + revs + ' versions kept. Each one links back to the chat it came from.')),
      h('div', { class: 'acts' },
        h('button', { class: 'btn pri', type: 'button', onclick: function () { openEditor(null); } }, icon('plus'), 'Add a recipe'),
        h('button', { class: 'btn', type: 'button', onclick: surprise }, icon('shuffle'), 'Pick one for me'))),
    h('div', { class: 'layout' },
      h('nav', { class: 'cats', 'aria-label': 'Categories' }, groups.map(function (g) {
        var n = recipes.filter(g[1]).length;
        if (!n && g[0] !== 'All' && g[0] !== ui.cat) return null;
        return h('button', { type: 'button', 'aria-pressed': String(ui.cat === g[0]), onclick: function () { ui.cat = g[0]; renderList(); } }, h('span', null, g[0]), h('span', { class: 'n' }, n));
      })),
      h('div', null,
        h('div', { class: 'tools' }, h('div', { class: 'searchbox' }, icon('search'), search, h('kbd', { 'aria-hidden': 'true' }, '/')), sort),
        shown.length ? h('ul', { class: 'rows' }, shown.map(function (r) { return row(r, sel); })) :
          h('div', { class: 'empty' }, h('p', null, recipes.length ? 'Nothing matches "' + ui.q + '" here.' : 'No recipes yet.'),
            ui.q || ui.cat !== 'All' ? h('button', { class: 'btn', type: 'button', onclick: function () { ui.q = ''; ui.cat = 'All'; renderList(); } }, 'Show all recipes') : null)),
      split ? h('aside', { class: 'pane', 'aria-label': sel ? sel.title : 'Recipe', 'data-id': sel ? sel.id : '' },
        sel ? detailNodes(sel, true) : h('div', { class: 'empty' }, h('p', { class: 'mute' }, 'Pick a recipe to see it here.'))) : null));
}
function row(r, sel) {
  var v = cur(r), n = r.versions.length, ing = (v.ing || []).map(function (t) { return keyOf(t[2]); }).filter(Boolean);
  var on = sel && sel.id === r.id;
  return h('li', { class: 'row' + (on ? ' on' : '') },
    h('a', { class: 't', href: '#r-' + r.id, 'aria-current': on ? 'true' : null }, r.title),
    h('div', { class: 'sub' }, r.partial ? 'Summary only: ' + (r.summary || 'full card in the source chat') : ing.slice(0, 6).join(', ') + (ing.length > 6 ? ', and ' + (ing.length - 6) + ' more' : '')),
    h('div', { class: 'side' },
      r.partial ? h('span', { class: 'meta' }, 'Summary') : h('span', { class: 'meta' }, ing.length + ' ingredients'),
      totalTime(stepsOf(r, v)) ? h('span', { class: 'meta' }, icon('clock'), fmtSecs(totalTime(stepsOf(r, v)))) : null,
      n > 1 ? h('span', { class: 'tag rev' }, n + ' versions') : null,
      favBtn(r, function () { render(); })));
}
function favBtn(r, after) {
  var on = !!store.favs[r.id];
  return h('button', { class: 'star', type: 'button', 'aria-pressed': String(on), 'aria-label': (on ? 'Remove ' : 'Add ') + r.title + (on ? ' from' : ' to') + ' favorites',
    onclick: function () { if (on) delete store.favs[r.id]; else store.favs[r.id] = 1; save(); after(); } }, icon('star', on));
}
function surprise() {
  var pool = recipes.filter(function (r) { return !r.partial; });
  if (pool.length) location.hash = 'r-' + pool[Math.floor(Math.random() * pool.length)].id;
}

/* ---------- detail ---------- */
function renderDetail(r) { setNav('list'); show.apply(null, detailNodes(r, false)); }
// Redraw after a change inside a recipe: the whole split view, or the recipe page
function redraw(r) { if (isSplit()) render(); else renderDetail(r); }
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
    [0.5, 1, 2, 3].map(function (s) { return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.scale === s), onclick: function () { ui.scale = s; redraw(r); } }, s === 0.5 ? '½×' : s + '×'); }),
    custom,
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.metric), onclick: function () { ui.metric = !ui.metric; save(); redraw(r); } }, 'Metric')) : null;

  var H = inPane ? 'h3' : 'h2', p = progOf(r, v);
  return [
    inPane ? null : h('a', { class: 'back', href: '#' }, icon('back'), 'All recipes'),
    h('div', { class: 'dhead' },
      h('div', null,
        h(inPane ? 'h2' : 'h1', { class: 'title' }, r.title),
        h('div', { class: 'facts' },
          h('span', { class: 'tag' }, r.cat),
          (r.tags || []).map(function (t) { return h('span', { class: 'tag' }, t); }),
          v.servings ? h('span', { class: 'tag' }, 'Serves ' + fmtQty(v.servings * ui.scale)) : null,
          time ? h('span', { class: 'tag' }, 'Timed steps: ' + fmtSecs(time)) : null,
          store.made[r.id] ? h('span', { class: 'tag' }, 'Cooked ' + store.made[r.id] + (store.made[r.id] === 1 ? ' time' : ' times')) : null)),
      h('div', { class: 'acts' },
        favBtn(r, function () { redraw(r); }),
        full ? h('button', { class: 'btn pri cookbtn', type: 'button', onclick: function () { cookMode(r, v); } }, icon('play'), count(p.step) ? 'Resume cooking' : 'Start cooking') : null,
        h('button', { class: 'btn', type: 'button', onclick: function () { copy(recipeText(r, v, ui.scale)); } }, icon('copy'), 'Copy'),
        h('button', { class: 'btn', type: 'button', onclick: function () { openEditor(r); } }, icon('plus'), 'New version'))),
    rail,
    h('div', { class: 'panel' },
      h(H, null, v.label),
      h('div', { class: 'mute' }, 'Version ' + v.v + ', ' + fmtDate(v.date),
        r.src && /^https:\/\//.test(r.src) ? [' · ', h('a', { href: r.src, target: '_blank', rel: 'noopener' }, 'Open the source chat')] : null),
      v.changes ? h('p', { style: 'margin:10px 0 0' }, v.changes) : null,
      r.versions.length > 1 ? h('div', { class: 'ctrl noprint', style: 'margin:12px 0 0' }, h('label', { for: 'cmp', class: 'mute' }, 'Compare with'), cmpSel) : null,
      diff ? (diff.length ? h('ul', { class: 'diff noprint' }, diff.map(function (d) {
        return h('li', { class: d.k }, h('span', { class: 'k' }, d.k === 'add' ? 'Added' : d.k === 'del' ? 'Removed' : 'Changed'), d.t);
      })) : h('p', { class: 'mute noprint' }, 'Same ingredients and amounts.')) : null),
    !full ? h('div', { class: 'banner' }, h('b', null, 'Summary only. '), r.summary || '', ' The full recipe is in the source chat. Add it here with New version.') : null,
    full ? h('div', { class: 'cols' },
      h('section', { class: 'panel' }, h(H, null, 'Ingredients'), ctrl, ingChecklist(r, v)),
      h('section', { class: 'panel' }, h(H, null, 'Method'), stepChecklist(r, v, steps))) : null,
    v.notes ? h('section', { class: 'panel' }, h(H, null, 'Notes'), h('p', { style: 'margin:0' }, v.notes)) : null,
    ideasPanel(r, H)];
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
    p.ing = {}; keepProg(); boxes.forEach(function (b) { b.checked = false; }); line.paint();
  });
  var list = h('ul', { class: 'ing' }, v.ing.map(function (t, i) {
    var id = (pre || 'i') + '-' + r.id + '-' + i, box = h('input', { type: 'checkbox', id: id, checked: !!p.ing[i] });
    box.addEventListener('change', function () { if (box.checked) p.ing[i] = 1; else delete p.ing[i]; keepProg(); line.paint(); });
    boxes.push(box);
    return h('li', null, h('label', { for: id }, box, h('span', null, h('b', null, qtyUnit(t, ui.scale)), ' ', t[2])));
  }));
  line.paint();
  return [line, list];
}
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
    var cb = root.querySelector('.cookbtn');
    if (cb) cb.lastChild.textContent = count(p.step) ? 'Resume cooking' : 'Start cooking';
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
function ideasPanel(r, H) {
  var s = ideas[r.id], has = s && s.items && s.items.length;
  var err = h('p', { class: 'err', role: 'alert' });
  var btn = sample && db ? h('button', { class: 'btn', type: 'button', onclick: function () { suggest(r, btn, err); } }, icon('spark'), has ? 'Suggest more ideas' : 'Suggest ideas') : null;
  return h('section', { class: 'panel noprint', id: 'ideas' },
    h(H || 'h2', null, 'Ways to make it better'),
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
      return h('section', { class: 'panel' }, h('h2', null, h('a', { href: '#r-' + r.id, style: 'color:inherit' }, r.title)), ideaList(r, true));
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
function cookMode(r, v) {
  var steps = stepsOf(r, v), p = progOf(r, v), i = 0, lock = null, el, showIng = false;
  while (p.step[i] && i < steps.length - 1) i++;
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }, function () {});
  function close() { if (lock) lock.release(); el.remove(); document.removeEventListener('keydown', key); redraw(r); }
  function key(e) { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') close(); }
  function go(d) { if (d > 0) { p.step[i] = 1; keepProg(); } i = Math.min(steps.length - 1, Math.max(0, i + d)); paint(); }
  function paint() {
    var s = steps[i], last = i === steps.length - 1;
    el.classList.toggle('with-ing', showIng);
    el.replaceChildren(h('div', { style: 'display:contents' },
      h('header', null, h('b', null, r.title), h('div', { class: 'acts' },
        h('button', { class: 'btn', type: 'button', 'aria-expanded': String(showIng), onclick: function () { showIng = !showIng; paint(); } }, icon('list'), 'Ingredients'),
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Exit'))),
      showIng ? h('aside', { class: 'cing panel', 'aria-label': 'Ingredients' }, ingChecklist(r, v, 'c')) : null,
      h('div', { class: 'stage' },
        h('div', { class: 'num' }, (i + 1) + ' of ' + steps.length),
        s[0] ? h('h2', { style: 'font-size:28px;margin-top:12px' }, s[0]) : null,
        h('div', { class: 'txt' }, s[1]),
        s[2] ? h('div', { style: 'margin-top:20px' }, timerBtn(s)) : null),
      h('footer', null,
        h('button', { class: 'btn', type: 'button', disabled: i === 0, onclick: function () { go(-1); } }, 'Previous'),
        last ? h('button', { class: 'btn pri', type: 'button', onclick: function () { close(); markCooked(r, v); } }, 'Finish')
          : h('button', { class: 'btn pri', type: 'button', onclick: function () { go(1); } }, 'Next step'))));
  }
  el = h('div', { class: 'cook', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cooking ' + r.title });
  document.body.append(el);
  document.addEventListener('keydown', key);
  paint();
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
  return document.getElementById('modal') || document.querySelector('.cook') || (ae && ae.tagName === 'INPUT' && ae.type === 'search');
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
  db.doc('prefs/me').onSnapshot(function (snap) {
    var d = snap.exists ? snap.data() : {};
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) return;
    store = { favs: Object.assign({}, d.favs), made: Object.assign({}, d.made), tried: Object.assign({}, d.tried) };
    ui.metric = !!d.metric; loaded.prefs = true; refresh();
  }, function () { /* prefs are optional */ });
}
if (window.claude && window.claude.use) {
  window.claude.use('db').then(start, function () { start(null); });
  window.claude.use('sample').then(function (x) { sample = x; if (sample && loaded.recipes) refresh(); }, function () {});
} else start(null);
})();
