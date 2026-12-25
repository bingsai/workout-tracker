/* app.js — state controller, tab routing, live workout logger, rest timer, routines and sheets. */

import {
  MUSCLES, EQUIPMENT, SET_TYPES, STORAGE_KEY,
  loadState, saveState, createDefaultState, normalizeState, downloadBackup, importJSON,
  getExercise, allExercises, restFor, newSet, uid,
} from './data.js?v=2';
import {
  PR_TYPES, METRICS, HOLD_SECONDS_PER_REP, metricsFor, epley, detectPRs, buildPRIndex, summarizePRs, workoutTotals,
  muscleVolume, exerciseSeries, weeklyTotals, weekStreak, renderLineChart, renderBarChart,
} from './stats.js?v=2';

/* ================================================================== */
/* State                                                               */
/* ================================================================== */

let state = loadState();

const ui = {
  tab: 'workout',
  workoutOpen: false,
  draft: null,          // routine or past workout being edited
  range: '7',           // profile heatmap filter
  filter: { q: '', muscle: '', equipment: '' },
};

let prCache = null;
let saveWarned = false;

function save() {
  if (!saveState(state) && !saveWarned) {
    saveWarned = true;
    toast('Couldn’t save. Your browser’s storage is full or blocked.', 'bad');
  }
}

/** Call after any change to finished workouts. */
function historyChanged() {
  prCache = null;
  save();
}

const prIndex = () => (prCache ||= buildPRIndex(state.workouts, getEx));
const getEx = (id) => getExercise(state, id);
const totals = (w) => workoutTotals(w, getEx, state.settings.bodyweight);
const prsOf = (w) => summarizePRs(w.exercises, prIndex().byWorkout.get(w.id) || new Map());

/* ================================================================== */
/* Formatting                                                          */
/* ================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const LB = 2.2046226218;
const unit = () => state.settings.unit;
const toDisplay = (kg) => (unit() === 'lbs' ? kg * LB : kg);
const fromDisplay = (v) => (unit() === 'lbs' ? v / LB : v);
const round = (v, places) => Number(v.toFixed(places));
const weightNum = (kg) => (kg === null ? '' : round(toDisplay(kg), unit() === 'lbs' ? 1 : 2));
const fmtWeight = (kg) => `${weightNum(kg)} ${unit()}`;
const fmtVolume = (kg) => `${Math.round(toDisplay(kg)).toLocaleString()} ${unit()}`;
const fmtSecs = (n) => (n < 60 ? `${Math.round(n)}s` : `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`);
/** Timed holds keep their seconds in `reps`. */
function fmtSet(s, timed = false) {
  const amount = timed ? fmtSecs(s.reps) : s.reps;
  if (s.weight) return `${fmtWeight(s.weight)} × ${amount}`;
  return timed ? amount : plural(s.reps, 'rep');
}

const fmtDate = (t, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => {
  const d = new Date(t);
  return d.toLocaleDateString(undefined, d.getFullYear() === new Date().getFullYear() ? opts : { ...opts, weekday: undefined, year: 'numeric' });
};
const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const fmtDuration = (ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const fmtClock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};
const fmtRest = (sec) => (sec ? fmtClock(sec * 1000) : 'Off');

const PR_ICON = 'Trophy';
const prBadge = (type) =>
  `<span class="pr pr-${PR_TYPES[type].tone}">${icon(PR_ICON, 13)}${PR_TYPES[type].label}</span>`;
function prValue({ type, set, exerciseId }) {
  if (type === 'weight' || type === 'hold') return fmtSet(set, getEx(exerciseId).timed);
  if (type === 'e1rm') return `${round(toDisplay(epley(set.weight, set.reps)), 1)} ${unit()}`;
  if (type === 'volume') return `${fmtVolume(set.weight * set.reps)} (${fmtSet(set)})`;
  return plural(set.reps, 'rep');
}

/** Inline SVG markup from the Lucide library. Empty if the CDN didn't load; every button also has a label. */
const iconCache = new Map();
function icon(name, size = 20) {
  const key = name + size;
  if (iconCache.has(key)) return iconCache.get(key);
  const node = window.lucide?.icons?.[name];
  if (!node) return '';
  const shapes = Array.isArray(node[2]) && typeof node[0] === 'string' ? node[2] : node;
  const inner = shapes.map(([tag, attrs]) =>
    `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  const html = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0">${inner}</svg>`;
  iconCache.set(key, html);
  return html;
}

/* ================================================================== */
/* Toasts and sheets                                                   */
/* ================================================================== */

function toast(message, tone = '', iconName = '') {
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `${iconName ? icon(iconName, 18) : ''}<span>${esc(message)}</span>`;
  $('#toasts').append(el);
  while ($('#toasts').children.length > 2) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), tone === 'bad' ? 4000 : 2200);
}

const sheets = [];

/**
 * Opens a bottom sheet (or a full-screen one). `on` maps data-on="name" buttons to handlers.
 * Returns { el, body, close }.
 */
function openSheet({ title = '', body = '', foot = '', full = false, action = '', on = {}, onClose, beforeClose }) {
  const el = document.createElement('div');
  el.className = `sheet${full ? ' full' : ''}`;
  el.innerHTML = `
    <div class="sheet-back" data-on="dismiss"></div>
    <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(title || 'Dialog')}" tabindex="-1">
      <header class="sheet-head">
        <h2 class="section-title flex-1 ${full ? 'clip' : 'py-2'}">${esc(title)}</h2>
        ${action}
        <button type="button" class="icon-btn" data-on="dismiss" aria-label="Close">${icon('X', 22)}</button>
      </header>
      <div class="sheet-body">${body}</div>
      ${foot ? `<footer class="sheet-foot">${foot}</footer>` : ''}
    </div>`;
  const returnFocus = document.activeElement;
  let closed = false;
  const sheet = {
    el,
    body: $('.sheet-body', el),
    close(result) {
      if (closed) return;
      closed = true;
      sheets.splice(sheets.indexOf(sheet), 1);
      el.classList.add('closing');
      setTimeout(() => el.remove(), 200);
      document.documentElement.classList.toggle('locked', sheets.length > 0 || ui.workoutOpen);
      if (returnFocus?.isConnected && returnFocus.tagName === 'BUTTON') returnFocus.focus({ preventScroll: true });
      onClose?.(result);
    },
    async dismiss() {
      if (!beforeClose || (await beforeClose())) sheet.close();
    },
  };
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-on]');
    if (!btn) return;
    if (btn.dataset.on === 'dismiss') sheet.dismiss();
    else on[btn.dataset.on]?.(btn, sheet);
  });
  $('#sheets').append(el);
  sheets.push(sheet);
  document.documentElement.classList.add('locked');
  $('.sheet-panel', el).focus({ preventScroll: true });
  return sheet;
}

const closeAllSheets = () => [...sheets].reverse().forEach((s) => s.close());

/** Action menu. items: [{ label, icon, danger, disabled, run }] */
function openMenu(title, items) {
  const list = items.filter(Boolean);
  openSheet({
    title,
    body: `<div class="divide">${list.map((it, i) => `
      <button type="button" class="row-btn ${it.danger ? 'text-danger' : ''}" data-on="pick" data-i="${i}" ${it.disabled ? 'disabled' : ''}>
        ${icon(it.icon)}<span class="flex-1">${esc(it.label)}</span>${it.checked ? icon('Check', 18) : ''}
      </button>`).join('')}</div>`,
    on: { pick: (btn, sheet) => { sheet.close(); list[btn.dataset.i].run(); } },
  });
}

function askConfirm({ title, message, ok = 'Confirm', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    openSheet({
      title,
      body: `<p class="mute mb-5">${esc(message)}</p>
        <div class="grid gap-2">
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-on="yes">${esc(ok)}</button>
          <button type="button" class="btn" data-on="no">${esc(cancel)}</button>
        </div>`,
      on: { yes: (_, s) => s.close(true), no: (_, s) => s.close(false) },
      onClose: (r) => resolve(r === true),
    });
  });
}

function askText({ title, label, value = '', ok = 'Save' }) {
  return new Promise((resolve) => {
    const submit = (sheet) => {
      const v = $('input', sheet.el).value.trim();
      if (v) sheet.close(v);
      else $('input', sheet.el).focus();
    };
    const sheet = openSheet({
      title,
      body: `<label class="label" for="ask-text">${esc(label)}</label>
        <input id="ask-text" class="field mb-4" maxlength="60" autocomplete="off" value="${esc(value)}">
        <button type="button" class="btn btn-primary w-full" data-on="ok">${esc(ok)}</button>`,
      on: { ok: (_, s) => submit(s) },
      onClose: (r) => resolve(r || null),
    });
    const input = $('input', sheet.el);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(sheet); });
    input.focus();
    input.select();
  });
}

/* ================================================================== */
/* Muscle map (3D module is fetched the first time it's needed)        */
/* ================================================================== */

const LEVEL_COLOR = { primary: 'var(--c-accent)', secondary: 'var(--c-sky)' };

const mapBlock = () => `
  <div class="map">
    <div class="map-canvas"><div class="map-msg">Loading 3D muscle map…</div></div>
    <div class="map-view seg" role="group" aria-label="Camera">
      <button type="button" data-view="front" aria-pressed="true">Front</button>
      <button type="button" data-view="back" aria-pressed="false">Back</button>
    </div>
    <div class="map-tag mute" aria-live="polite">Tap a muscle</div>
  </div>
  <div class="flex gap-4 mt-2 mb-3 text-[13px] mute">
    <span class="flex items-center gap-1.5"><i class="swatch" style="background:var(--c-accent)"></i>Primary</span>
    <span class="flex items-center gap-1.5"><i class="swatch" style="background:var(--c-sky)"></i>Secondary</span>
  </div>`;

/** Mounts the 3D map into a mapBlock(). Returns { update(data), dispose() }. */
function mountMap(root, data) {
  const host = $('.map-canvas', root);
  const tag = $('.map-tag', root);
  let map = null;
  let current = data;
  let dead = false;
  const describe = (m) => {
    const d = current[m];
    tag.innerHTML = m
      ? `<b class="text-fg">${MUSCLES[m]}</b><br>${d ? `${fmtVolume(d.volume)} ${d.level === 'secondary' ? '(assisting)' : ''}` : 'Not trained'}`
      : 'Tap a muscle';
  };
  import('./muscleMap3d.js').then(({ MuscleMap3D }) => {
    if (dead || !host.isConnected) return;
    map = new MuscleMap3D(host, { onSelect: describe });
    map.setData(current);
  }).catch((err) => {
    console.warn('3D muscle map unavailable', err);
    host.innerHTML = '<div class="map-msg">The 3D view couldn’t load here.<br>The list below has the same numbers.</div>';
    tag.textContent = '';
  });
  $('.map-view', root).addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]')?.dataset.view;
    if (!view) return;
    $$('[data-view]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === view));
    map?.setView(view);
  });
  return {
    update(next) { current = next; map?.setData(next); describe(null); },
    dispose() { dead = true; map?.dispose(); },
  };
}

function muscleList(data) {
  const rows = Object.entries(data).sort((a, b) => b[1].volume - a[1].volume);
  if (!rows.length) return '<p class="mute py-2">No sets logged in this period.</p>';
  return `<ul class="grid gap-3">${rows.map(([m, d]) => `
    <li>
      <div class="flex justify-between text-sm mb-1.5"><span class="font-semibold">${MUSCLES[m]}</span>
        <span class="mute num">${d.sets ? plural(d.sets, 'set') + ' · ' : ''}${fmtVolume(d.volume)}</span></div>
      <div class="meter"><i style="width:${Math.max(2, d.intensity * 100)}%;background:${LEVEL_COLOR[d.level]}"></i></div>
    </li>`).join('')}</ul>`;
}

/* ================================================================== */
/* Tabs                                                                */
/* ================================================================== */

let profileMap = null;

function render() {
  profileMap?.dispose();
  profileMap = null;
  $$('.nav-btn').forEach((b) => {
    if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  ({ workout: renderWorkoutTab, history: renderHistoryTab, exercises: renderExercisesTab, profile: renderProfileTab })[ui.tab]();
  renderChrome();
}

const view = () => $('#view');

const sampleBanner = () => (state.workouts.some((w) => w.sample) ? `
  <div class="card flex items-center gap-3 mb-4">
    <p class="flex-1 text-sm mute"><b class="text-fg">You’re looking at sample workouts.</b> Clear them before logging your own, so they don’t affect your PRs and auto-filled weights.</p>
    <button type="button" class="btn btn-sm btn-soft" data-act="clear-samples">Clear</button>
  </div>` : '');

/* ---------------- Workout tab ---------------- */

function routineCard(r) {
  const names = r.exercises.map((b) => getEx(b.exerciseId).name).join(', ');
  return `
    <li class="card">
      <div class="flex items-start gap-1">
        <button type="button" class="flex-1 min-w-0 text-left" data-act="routine-edit" data-id="${esc(r.id)}">
          <h3 class="font-bold text-base clip">${esc(r.name)}</h3>
          <p class="mute text-sm line-clamp-2 mt-0.5">${esc(names) || 'No exercises yet'}</p>
        </button>
        <button type="button" class="icon-btn -mt-2 -mr-2" data-act="routine-menu" data-id="${esc(r.id)}" aria-label="Options for ${esc(r.name)}">${icon('Ellipsis')}</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm w-full mt-3" data-act="routine-start" data-id="${esc(r.id)}" ${r.exercises.length ? '' : 'disabled'}>Start Routine</button>
    </li>`;
}

function renderWorkoutTab() {
  const section = (folder) => {
    const list = state.routines.filter((r) => r.folderId === (folder?.id ?? null));
    if (!folder && !list.length) return '';
    const open = !folder?.collapsed;
    return `
      <section class="mb-5">
        ${folder ? `
        <div class="flex items-center">
          <button type="button" class="row-btn flex-1 min-w-0" data-act="folder-toggle" data-id="${esc(folder.id)}" aria-expanded="${open}">
            <span class="mute">${icon(open ? 'ChevronDown' : 'ChevronRight', 18)}</span>
            <span class="font-semibold clip">${esc(folder.name)}</span><span class="mute num">${list.length}</span>
          </button>
          <button type="button" class="icon-btn" data-act="folder-menu" data-id="${esc(folder.id)}" aria-label="Options for folder ${esc(folder.name)}">${icon('Ellipsis')}</button>
        </div>` : (state.folders.length ? '<h3 class="font-semibold mute py-3 px-1">Not in a folder</h3>' : '')}
        ${open ? (list.length
      ? `<ul class="grid gap-3">${list.map(routineCard).join('')}</ul>`
      : '<p class="mute text-sm px-1 pb-2">Empty. Move a routine here from its ••• menu.</p>') : ''}
      </section>`;
  };
  view().innerHTML = `
    <h1 class="page-title mb-4">Workout</h1>
    ${state.active ? `
      <button type="button" class="btn btn-primary w-full mb-6" data-act="workout-open">${icon('Play', 18)}Resume ${esc(state.active.name)}</button>` : `
      <button type="button" class="btn btn-primary w-full mb-6" data-act="start-empty">${icon('Plus', 18)}Start Empty Workout</button>`}
    ${sampleBanner()}
    <div class="flex items-center justify-between mb-1">
      <h2 class="section-title">Routines</h2>
      <div class="flex">
        <button type="button" class="icon-btn" data-act="folder-new" aria-label="New folder">${icon('FolderPlus')}</button>
        <button type="button" class="icon-btn" data-act="routine-new" aria-label="New routine">${icon('FilePlus2')}</button>
      </div>
    </div>
    ${state.folders.map(section).join('')}${section(null)}
    ${state.routines.length ? '' : '<button type="button" class="btn w-full" data-act="routine-new">Create your first routine</button>'}`;
}

/* ---------------- History tab ---------------- */

function renderHistoryTab() {
  let month = '';
  const cards = state.workouts.map((w) => {
    const t = totals(w);
    const prs = prsOf(w).length;
    const m = new Date(w.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const head = m === month ? '' : `<h2 class="font-semibold mute px-1 pt-2">${m}</h2>`;
    month = m;
    return `${head}
      <button type="button" class="card block w-full text-left" data-act="workout-view" data-id="${esc(w.id)}">
        <div class="flex justify-between gap-3">
          <h3 class="font-bold text-base clip">${esc(w.name)}</h3>
          <span class="mute text-sm shrink-0">${fmtDate(w.start)}</span>
        </div>
        <div class="flex gap-4 mt-1 mb-2.5 text-sm mute num">
          <span class="flex items-center gap-1.5">${icon('Clock', 14)}${fmtDuration(w.end - w.start)}</span>
          <span class="flex items-center gap-1.5">${icon('Weight', 14)}${fmtVolume(t.volume)}</span>
          ${prs ? `<span class="flex items-center gap-1.5 text-gold font-semibold">${icon('Trophy', 14)}${plural(prs, 'PR')}</span>` : ''}
        </div>
        <ul class="grid gap-1 text-sm">
          ${w.exercises.slice(0, 4).map((b) => `<li class="clip"><span class="mute num">${b.sets.filter((s) => s.type !== 'W').length} ×</span> ${esc(getEx(b.exerciseId).name)}</li>`).join('')}
          ${w.exercises.length > 4 ? `<li class="mute">+${w.exercises.length - 4} more</li>` : ''}
        </ul>
      </button>`;
  });
  view().innerHTML = `
    <h1 class="page-title mb-4">History</h1>
    ${sampleBanner()}
    ${cards.length ? `<div class="grid gap-3">${cards.join('')}</div>` : `
      <div class="card text-center py-10">
        <p class="font-semibold mb-1">No workouts yet</p>
        <p class="mute text-sm mb-4">Finished workouts show up here.</p>
        <button type="button" class="btn btn-primary btn-sm" data-act="tab" data-tab="workout">Go to Workout</button>
      </div>`}`;
}

/* ---------------- Exercises tab (list shared with the picker) ---------------- */

const options = (entries, selected) =>
  entries.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`).join('');

const filterBar = (f) => `
  <div class="grid gap-2 mb-3">
    <input type="search" class="field" data-filter="q" placeholder="Search exercises" aria-label="Search exercises" autocomplete="off" value="${esc(f.q)}">
    <div class="grid grid-cols-2 gap-2">
      <select class="field" data-filter="muscle" aria-label="Filter by muscle">${options([['', 'All muscles'], ...Object.entries(MUSCLES)], f.muscle)}</select>
      <select class="field" data-filter="equipment" aria-label="Filter by equipment">${options([['', 'All equipment'], ...EQUIPMENT.map((e) => [e, e])], f.equipment)}</select>
    </div>
  </div>`;

function filterExercises(f) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return allExercises(state)
    .filter((e) => (!f.equipment || e.equipment === f.equipment)
      && (!f.muscle || e.primary === f.muscle || e.secondary.includes(f.muscle))
      && words.every((w) => `${e.name} ${e.equipment} ${MUSCLES[e.primary]}${e.equipment === 'Bodyweight' ? ' calisthenics' : ''}${e.timed ? ' timed hold' : ''}`.toLowerCase().replace(/-/g, ' ').includes(w.replace(/-/g, ' '))))
    // With a muscle filter, exercises that target it directly come first.
    .sort((a, b) => (f.muscle ? (b.primary === f.muscle) - (a.primary === f.muscle) : 0));
}

function exerciseRows(f, attr, selected = null) {
  const list = filterExercises(f);
  if (!list.length) return '<p class="mute text-center py-8">No exercises match. Try a different filter, or create your own.</p>';
  return `<div class="divide">${list.map((e) => {
    const on = selected?.has(e.id);
    return `
      <button type="button" class="row-btn" ${attr} data-id="${esc(e.id)}" ${selected ? `aria-pressed="${on}"` : ''}>
        <span class="flex-1 min-w-0"><span class="block font-semibold clip">${esc(e.name)}</span>
          <span class="block mute text-[13px] clip">${MUSCLES[e.primary]} · ${esc(e.equipment)}${e.timed ? ' · Timed' : ''}${e.custom ? ' · Custom' : ''}</span></span>
        ${selected ? `<span class="tap ${on ? 'text-accent-text' : 'mute'}">${icon(on ? 'Check' : 'Plus')}</span>` : `<span class="mute">${icon('ChevronRight', 18)}</span>`}
      </button>`;
  }).join('')}</div>`;
}

/** Keeps the list in sync with the search box and dropdowns without redrawing them. */
function bindFilters(root, f, redraw) {
  root.addEventListener('input', (e) => {
    const key = e.target.dataset?.filter;
    if (!key) return;
    f[key] = e.target.value;
    redraw();
  });
}

function renderExercisesTab() {
  view().innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h1 class="page-title">Exercises</h1>
      <button type="button" class="btn btn-sm btn-soft" data-act="exercise-new">${icon('Plus', 16)}Create</button>
    </div>
    <div id="ex-filter">${filterBar(ui.filter)}</div>
    <div id="ex-list"></div>`;
  const redraw = () => { $('#ex-list').innerHTML = exerciseRows(ui.filter, 'data-act="exercise-view"'); };
  bindFilters($('#ex-filter'), ui.filter, redraw);
  redraw();
}

/* ---------------- Profile tab ---------------- */

function rangeWorkouts() {
  if (ui.range === 'all') return state.workouts;
  const since = Date.now() - Number(ui.range) * 86400000;
  return state.workouts.filter((w) => w.start >= since);
}

const switchRow = (key, label, hint = '') => `
  <button type="button" class="row-btn" role="switch" aria-checked="${state.settings[key]}" data-act="setting-toggle" data-key="${key}">
    <span class="flex-1"><span class="block font-medium">${label}</span>${hint ? `<span class="block mute text-[13px]">${hint}</span>` : ''}</span>
    <span class="switch"></span>
  </button>`;

function renderProfileTab() {
  const all = state.workouts;
  const volume = all.reduce((sum, w) => sum + totals(w).volume, 0);
  const stat = (value, label) => `<div class="card text-center px-1"><div class="text-xl font-bold num">${value}</div><div class="mute text-[13px]">${label}</div></div>`;
  const kg = unit() === 'kg';
  view().innerHTML = `
    <h1 class="page-title mb-4">Profile</h1>
    <div class="grid grid-cols-3 gap-2 mb-4">
      ${stat(all.length, all.length === 1 ? 'Workout' : 'Workouts')}
      ${stat(weekStreak(all), 'Week streak')}
      ${stat(toDisplay(volume) >= 1000 ? `${round(toDisplay(volume) / 1000, 1)}k` : Math.round(toDisplay(volume)), `Total ${unit()}`)}
    </div>

    <section class="card mb-4" id="heat">
      <h2 class="section-title mb-3">Muscle heatmap</h2>
      <div class="seg mb-3" role="group" aria-label="Period">
        ${[['7', '7 days'], ['30', '30 days'], ['all', 'All time']].map(([v, l]) => `<button type="button" data-act="heat-range" data-range="${v}" aria-pressed="${ui.range === v}">${l}</button>`).join('')}
      </div>
      ${mapBlock()}
      <div id="heat-list"></div>
      <p class="mute text-[13px] mt-4">Each set’s volume counts fully for the primary muscle and half for the assisting ones. For timed holds, every ${HOLD_SECONDS_PER_REP} seconds counts as one rep.</p>
    </section>

    <section class="card mb-4">
      <div class="flex justify-between items-baseline mb-2"><h2 class="section-title">Weekly volume</h2><span id="week-read" class="mute text-sm num"></span></div>
      <div id="week-chart"></div>
    </section>

    <section class="card mb-4">
      <h2 class="section-title mb-1">Settings</h2>
      <div class="divide">
        <div class="row-btn">
          <span class="flex-1 font-medium">Units</span>
          <div class="seg w-32" role="group" aria-label="Units">
            <button type="button" data-act="unit" data-unit="kg" aria-pressed="${kg}">kg</button>
            <button type="button" data-act="unit" data-unit="lbs" aria-pressed="${!kg}">lbs</button>
          </div>
        </div>
        <label class="row-btn">
          <span class="flex-1"><span class="block font-medium">Bodyweight (${unit()})</span><span class="block mute text-[13px]">Counts bodyweight moves and holds toward volume</span></span>
          <input class="field num text-center" style="width:84px" inputmode="decimal" data-setting="bodyweight" value="${round(toDisplay(state.settings.bodyweight), 1)}">
        </label>
        ${switchRow('autoRest', 'Start rest timer after each set')}
        ${switchRow('sound', 'Rest timer sound')}
        ${switchRow('vibrate', 'Rest timer vibration', 'vibrate' in navigator ? '' : 'Not supported by this browser')}
        ${switchRow('keepAwake', 'Keep screen on during workouts', 'wakeLock' in navigator ? 'So the timer can chime' : 'Not supported by this browser')}
      </div>
    </section>

    <section class="card">
      <h2 class="section-title mb-1">Your data</h2>
      <p class="mute text-sm mb-2">Everything is stored in this browser only. Export a backup now and then.</p>
      <div class="divide">
        <button type="button" class="row-btn" data-act="export">${icon('Download')}<span class="flex-1">Export backup</span></button>
        <button type="button" class="row-btn" data-act="import">${icon('Upload')}<span class="flex-1">Import backup</span></button>
        ${all.some((w) => w.sample) ? `<button type="button" class="row-btn" data-act="clear-samples">${icon('Eraser')}<span class="flex-1">Clear sample workouts</span></button>` : ''}
        <button type="button" class="row-btn text-danger" data-act="erase">${icon('Trash2')}<span class="flex-1">Erase all data</span></button>
      </div>
    </section>`;

  renderWeekChart();
  const data = heatData();
  $('#heat-list').innerHTML = muscleList(data);
  profileMap = mountMap($('#heat'), data);
}

const heatData = () => muscleVolume(rangeWorkouts(), getEx, state.settings.bodyweight);

function renderWeekChart() {
  const weeks = weeklyTotals(state.workouts, getEx, state.settings.bodyweight)
    .map((w) => ({ ...w, value: toDisplay(w.value) }));
  renderBarChart($('#week-chart'), weeks, {
    label: 'Training volume for each of the last 8 weeks',
    onPick: (w) => {
      $('#week-read').textContent = `Week of ${fmtDate(w.t, { day: 'numeric', month: 'short' })}: ${Math.round(w.value).toLocaleString()} ${unit()}, ${plural(w.workouts, 'workout')}`;
    },
  });
}

/* ================================================================== */
/* Exercise block editor — shared by the live logger ("active") and    */
/* the routine / past-workout editors ("draft")                        */
/* ================================================================== */

const target = (scope) => (scope === 'active' ? state.active : ui.draft);
const persist = (scope) => { if (scope === 'active') save(); };

/** Sets from the last finished session of an exercise (before a point in time). */
function previousSets(exerciseId, before = Infinity) {
  for (const w of state.workouts) { // newest first
    if (w.start >= before) continue;
    const found = w.exercises.filter((b) => b.exerciseId === exerciseId).flatMap((b) => b.sets);
    if (found.length) return found;
  }
  return [];
}

/** Lines up warmups with warmups and working sets with working sets. */
function matchPrevious(prev, sets, si) {
  const warm = sets[si].type === 'W';
  const nth = sets.slice(0, si).filter((s) => (s.type === 'W') === warm).length;
  return prev.filter((s) => (s.type === 'W') === warm)[nth];
}

const draftBefore = (scope) => (scope === 'draft' && ui.draft.kind === 'past' ? ui.draft.start : Infinity);

function setRow(scope, ei, si, block, prev) {
  const s = block.sets[si];
  const live = scope === 'active';
  const { timed } = getEx(block.exerciseId);
  const amount = (x) => (timed ? fmtSecs(x.reps) : x.reps);
  const n = block.sets.slice(0, si + 1).filter((x) => x.type === 'N').length;
  const p = matchPrevious(prev, block.sets, si);
  const at = `data-scope="${scope}" data-ei="${ei}" data-si="${si}"`;
  const label = `Set ${si + 1}`;
  return `
    <li class="set-row ${live && s.done ? 'done' : ''}" ${at}>
      <div class="set-grid">
        <button type="button" class="set-type num" data-act="set-type" data-type="${s.type}" ${at} aria-label="${label}: ${SET_TYPES[s.type].label}. Change type">${s.type === 'N' ? n : s.type}</button>
        <button type="button" class="set-prev num clip" data-act="set-prev" ${at} ${p ? '' : 'disabled'} aria-label="${p ? `Previous: ${fmtSet(p, timed)}. Use these values` : 'No previous set'}">${p ? (p.weight ? `${weightNum(p.weight)} × ${amount(p)}` : timed ? amount(p) : `${p.reps} reps`) : '–'}</button>
        <input class="set-in" data-field="weight" ${at} inputmode="decimal" autocomplete="off" placeholder="0" aria-label="${label} weight in ${unit()}" value="${weightNum(s.weight)}">
        <input class="set-in" data-field="reps" ${at} inputmode="numeric" autocomplete="off" placeholder="0" aria-label="${label} ${timed ? 'seconds held' : 'reps'}" value="${s.reps ?? ''}">
        <select class="set-in" data-field="rpe" ${at} aria-label="${label} RPE">
          ${options([['', '–'], ...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => [String(v), String(v)])], s.rpe === null ? '' : String(s.rpe))}
        </select>
        ${live
    ? `<button type="button" class="check" data-act="set-check" ${at} aria-pressed="${s.done}" aria-label="${label} done">${icon('Check')}</button>`
    : `<button type="button" class="check" data-act="set-delete" ${at} aria-label="Delete set ${si + 1}">${icon('Minus', 18)}</button>`}
      </div>
      <div class="pr-slot"></div>
    </li>`;
}

function blockCard(scope, ei) {
  const block = target(scope).exercises[ei];
  const e = getEx(block.exerciseId);
  const prev = previousSets(block.exerciseId, draftBefore(scope));
  const at = `data-scope="${scope}" data-ei="${ei}"`;
  return `
    <section class="card mb-3" data-block="${scope}-${ei}">
      <div class="flex items-center gap-1">
        <button type="button" class="link clip flex-1 text-base min-h-11" data-act="exercise-view" data-id="${esc(e.id)}">${esc(e.name)}</button>
        <button type="button" class="icon-btn -mr-2" data-act="block-menu" ${at} aria-label="Options for ${esc(e.name)}">${icon('EllipsisVertical')}</button>
      </div>
      <textarea class="note" rows="1" maxlength="1000" data-field="note" ${at} placeholder="Add notes…" aria-label="Notes for ${esc(e.name)}">${esc(block.note)}</textarea>
      <button type="button" class="link flex items-center gap-2 min-h-11 text-sm num" data-act="block-rest" ${at}>${icon('Timer', 17)}Rest: ${fmtRest(block.rest)}</button>
      <div class="set-grid set-head" aria-hidden="true"><span>Set</span><span>Previous</span><span>${unit()}</span><span>${e.timed ? 'Secs' : 'Reps'}</span><span>RPE</span><span></span></div>
      <ol class="grid gap-1">${block.sets.map((_, si) => setRow(scope, ei, si, block, prev)).join('')}</ol>
      <div class="flex gap-2 mt-3">
        <button type="button" class="btn btn-sm flex-1" data-act="set-add" ${at}>${icon('Plus', 16)}Add Set</button>
        ${e.timed && scope === 'active' ? `<button type="button" class="btn btn-sm btn-soft flex-1" data-act="hold-start" ${at}>${icon('Play', 16)}Time a hold</button>` : ''}
      </div>
    </section>`;
}

const blocksHost = (scope) => (scope === 'active' ? $('#active-blocks') : $('#draft-blocks'));

function renderBlocks(scope) {
  const host = blocksHost(scope);
  if (!host) return;
  const list = target(scope).exercises;
  host.innerHTML = list.length
    ? list.map((_, ei) => blockCard(scope, ei)).join('')
    : '<p class="mute text-center py-10">Add an exercise to get going.</p>';
  if (scope === 'active') updateLive();
}

function renderBlock(scope, ei) {
  const old = $(`[data-block="${scope}-${ei}"]`);
  if (!old) return;
  old.outerHTML = blockCard(scope, ei);
  if (scope === 'active') updateLive();
}

/** Refreshes PR badges and header totals in place, so a focused field keeps its keyboard. */
function updateLive() {
  if (!state.active) return new Map();
  const prs = detectPRs(state.active.exercises, prIndex().records, getEx);
  $$('#active-blocks .set-row').forEach((row) => {
    const html = (prs.get(`${row.dataset.ei}-${row.dataset.si}`) || []).map(prBadge).join('');
    const slot = $('.pr-slot', row);
    if (slot.dataset.html !== html) {
      slot.innerHTML = html;
      slot.dataset.html = html;
    }
  });
  const t = totals(state.active);
  if ($('#live-volume')) {
    $('#live-volume').textContent = fmtVolume(t.volume);
    $('#live-sets').textContent = t.sets;
  }
  return prs;
}

/** What a newly added set should start with: last session's set in that position, else the set above. */
function nextSet(block, before) {
  const s = newSet();
  const p = matchPrevious(previousSets(block.exerciseId, before), [...block.sets, s], block.sets.length);
  const from = p || block.sets.at(-1);
  if (from) Object.assign(s, { weight: from.weight, reps: from.reps });
  return s;
}

function newBlock(exerciseId, before) {
  const prev = previousSets(exerciseId, before);
  return {
    exerciseId,
    rest: restFor(state, exerciseId),
    note: '',
    sets: prev.length ? prev.map((s) => newSet({ type: s.type, weight: s.weight, reps: s.reps })) : [newSet(), newSet(), newSet()],
  };
}

const parseNumber = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/* ================================================================== */
/* Live workout                                                        */
/* ================================================================== */

async function startWorkout(source = null, routineId = null) {
  if (state.active) {
    const discard = await askConfirm({
      title: 'Workout in progress',
      message: `Starting a new one will discard “${state.active.name}”.`,
      ok: 'Discard and start new', cancel: 'Keep current workout', danger: true,
    });
    if (!discard) return;
    stopRest();
  }
  const hour = new Date().getHours();
  const part = hour < 5 ? 'Night' : hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  state.active = {
    id: uid(),
    name: source?.name || `${part} Workout`,
    routineId,
    start: Date.now(),
    exercises: (source?.exercises || []).map((b) => {
      const prev = previousSets(b.exerciseId);
      return {
        exerciseId: b.exerciseId,
        rest: b.rest,
        note: b.note,
        sets: b.sets.map((s, si) => {
          const p = matchPrevious(prev, b.sets, si) || s;
          return newSet({ type: s.type, weight: p.weight, reps: p.reps });
        }),
      };
    }),
  };
  save();
  closeAllSheets();
  openWorkout();
  render();
}

function renderWorkoutScreen() {
  const w = state.active;
  const cell = (label, id, value) => `<div><div class="mute text-xs">${label}</div><div class="font-bold num" ${id}>${value}</div></div>`;
  $('#workout-screen').innerHTML = `
    <header class="screen-head"><div class="column">
      <div class="flex items-center gap-1">
        <button type="button" class="icon-btn" data-act="workout-min" aria-label="Minimise workout">${icon('ChevronDown', 24)}</button>
        <input class="title-input flex-1" data-field="name" maxlength="80" aria-label="Workout name" value="${esc(w.name)}">
        <button type="button" class="btn btn-primary btn-sm mr-1" data-act="workout-finish">Finish</button>
      </div>
      <div class="grid grid-cols-3 px-3 pt-1 pb-2.5">
        ${cell('Duration', 'data-elapsed', fmtClock(Date.now() - w.start))}
        ${cell('Volume', 'id="live-volume"', '')}
        ${cell('Sets', 'id="live-sets"', '')}
      </div>
    </div></header>
    <div class="screen-body"><div class="column">
      <div id="active-blocks"></div>
      <button type="button" class="btn btn-soft w-full" data-act="block-add" data-scope="active">${icon('Plus', 18)}Add Exercise</button>
      <button type="button" class="btn btn-danger w-full mt-3" data-act="workout-discard">Discard Workout</button>
    </div></div>`;
  renderBlocks('active');
}

function openWorkout() {
  if (!state.active) return;
  ui.workoutOpen = true;
  renderWorkoutScreen();
  renderChrome();
  keepAwake();
}

function minimizeWorkout() {
  ui.workoutOpen = false;
  document.activeElement?.blur?.();
  renderChrome();
}

/** Nav-adjacent UI: workout overlay, minimised bar, rest timer. */
function renderChrome() {
  const w = state.active;
  if (!w) ui.workoutOpen = false;
  $('#workout-screen').classList.toggle('open', ui.workoutOpen);
  document.documentElement.classList.toggle('locked', ui.workoutOpen || sheets.length > 0);
  const bar = $('#mini-bar');
  const showBar = Boolean(w) && !ui.workoutOpen;
  bar.hidden = !showBar;
  document.body.classList.toggle('has-bar', showBar);
  if (showBar) {
    bar.innerHTML = `
      <button type="button" class="flex-1 min-w-0 text-left min-h-11 flex items-center gap-3" data-act="workout-open" aria-label="Resume ${esc(w.name)}">
        <span class="text-accent-text">${icon('ChevronUp')}</span>
        <span class="min-w-0"><span class="block font-semibold clip">${esc(w.name)}</span><span class="block mute text-[13px] num" data-elapsed>${fmtClock(Date.now() - w.start)}</span></span>
      </button>
      <button type="button" class="icon-btn text-danger" data-act="workout-discard" aria-label="Discard workout">${icon('Trash2')}</button>`;
  }
  tickRest();
}

async function finishWorkout() {
  const w = state.active;
  const all = w.exercises.flatMap((b) => b.sets);
  const done = all.filter((s) => s.done).length;
  if (!done) {
    toast('Check off at least one set before finishing.', 'bad');
    return;
  }
  if (done < all.length) {
    const left = all.length - done;
    const ok = await askConfirm({
      title: 'Finish workout?',
      message: `${plural(left, 'set')} ${left === 1 ? 'isn’t' : 'aren’t'} checked off and won’t be saved.`,
      ok: 'Finish', cancel: 'Keep going',
    });
    if (!ok) return;
  }
  const routine = state.routines.find((r) => r.id === w.routineId);
  if (routine) {
    const update = await askConfirm({
      title: 'Update routine template with new weights/sets?',
      message: `“${routine.name}” will use what you did today. Exercises you skipped stay as they were.`,
      ok: 'Update routine', cancel: 'Keep original',
    });
    if (update) updateRoutineFrom(routine, w);
  }
  const finished = {
    id: w.id, name: w.name.trim() || 'Workout', routineId: w.routineId, sample: false,
    start: w.start, end: Date.now(),
    exercises: w.exercises
      .map((b) => ({ ...b, sets: b.sets.filter((s) => s.done) }))
      .filter((b) => b.sets.length),
  };
  state.workouts.unshift(finished);
  state.workouts.sort((a, b) => b.start - a.start);
  state.active = null;
  stopRest();
  historyChanged();
  releaseAwake();
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict our data
  ui.tab = 'history';
  render();
  window.scrollTo(0, 0);
  openWorkoutSummary(finished.id, true);
}

function updateRoutineFrom(routine, workout) {
  const old = [...routine.exercises];
  routine.exercises = workout.exercises.flatMap((b) => {
    const done = b.sets.filter((s) => s.done);
    const i = old.findIndex((o) => o.exerciseId === b.exerciseId);
    const original = i >= 0 ? old.splice(i, 1)[0] : null;
    if (!done.length) return original || []; // skipped: keep the template's version, if it had one
    return {
      exerciseId: b.exerciseId, rest: b.rest, note: b.note,
      sets: done.map((s) => newSet({ type: s.type, weight: s.weight, reps: s.reps })),
    };
  });
}

/* ---------------- Keep the screen on (so the timer can chime) ---------------- */

let wakeLock = null;
async function keepAwake() {
  if (!state.settings.keepAwake || !state.active || wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
    if (!state.active) releaseAwake();
  } catch { /* low battery, or not allowed */ }
}
function releaseAwake() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

/* ================================================================== */
/* Rest timer                                                          */
/* ================================================================== */

let audio = null;
let chime = null; // oscillators already scheduled for the end of the rest

/** Browsers only allow sound after a tap, so this runs from tap handlers. */
function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || !state.settings.sound) return;
  audio ||= new Ctx();
  if (audio.state !== 'running') audio.resume().then(scheduleChime).catch(() => {});
}

function cancelChime() {
  chime?.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } });
  chime = null;
}

/** Schedules the chime on the audio clock, which stays accurate when the tab is in the background. */
function scheduleChime() {
  cancelChime();
  if (!state.timer || !state.settings.sound || audio?.state !== 'running') return;
  const wait = (state.timer.endsAt - Date.now()) / 1000;
  if (wait < 0) return;
  const t0 = audio.currentTime + wait;
  chime = [[0, 880], [0.18, 1108.7], [0.36, 1318.5], [0.9, 880], [1.08, 1108.7], [1.26, 1318.5]].map(([dt, freq]) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + dt);
    gain.gain.exponentialRampToValueAtTime(0.5, t0 + dt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.42);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0 + dt);
    osc.stop(t0 + dt + 0.45);
    return osc;
  });
}

function startRest(seconds, exerciseId) {
  if (!seconds) return;
  state.timer = { endsAt: Date.now() + seconds * 1000, total: seconds, exerciseId };
  save();
  scheduleChime();
  tickRest();
}

function stopRest() {
  state.timer = null;
  cancelChime();
  save();
  tickRest();
}

function adjustRest(seconds) {
  if (!state.timer) return;
  state.timer.endsAt += seconds * 1000;
  const left = (state.timer.endsAt - Date.now()) / 1000;
  if (left <= 0) return stopRest();
  state.timer.total = Math.max(state.timer.total, left);
  save();
  scheduleChime();
  tickRest();
}

function tickRest() {
  const box = $('#rest-timer');
  if (state.timer) {
    const left = state.timer.endsAt - Date.now();
    if (left <= 0) {
      // More than a few seconds late means the page was asleep; don't buzz for old news.
      if (left > -4000) {
        if (state.settings.vibrate) navigator.vibrate?.([250, 120, 250, 120, 400]);
        toast('Rest over. Next set!', '', 'Bell');
      } else {
        cancelChime();
      }
      state.timer = null;
      chime = null; // let it play out
      save();
    } else {
      $('.rest-time', box).textContent = fmtClock(Math.ceil(left / 1000) * 1000);
      $('.rest-fill', box).style.transform = `scaleX(${Math.min(1, left / (state.timer.total * 1000))})`;
    }
  }
  box.hidden = !state.timer;
  document.body.classList.toggle('has-timer', Boolean(state.timer));
}

setInterval(() => {
  if (state.timer) tickRest();
  if (state.active) {
    const text = fmtClock(Date.now() - state.active.start);
    $$('[data-elapsed]').forEach((el) => { if (el.textContent !== text) el.textContent = text; });
  }
}, 250);

/* ================================================================== */
/* Sheets: rest picker, set type, reorder, exercise picker             */
/* ================================================================== */

function openRestPicker(title, value, onPick) {
  const presets = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
  const show = (s) => { $('#rest-value', s.el).textContent = fmtRest(value); $$('[data-sec]', s.el).forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.sec) === value)); };
  const sheet = openSheet({
    title,
    body: `
      <div class="flex items-center justify-center gap-5 mb-4">
        <button type="button" class="btn" data-on="step" data-by="-5" aria-label="5 seconds less">${icon('Minus', 18)}</button>
        <span id="rest-value" class="text-3xl font-bold num w-24 text-center"></span>
        <button type="button" class="btn" data-on="step" data-by="5" aria-label="5 seconds more">${icon('Plus', 18)}</button>
      </div>
      <div class="grid grid-cols-4 gap-2 mb-5">${presets.map((s) => `<button type="button" class="chip px-0 num" data-on="set" data-sec="${s}">${fmtRest(s)}</button>`).join('')}</div>
      <button type="button" class="btn btn-primary w-full" data-on="done">Done</button>`,
    on: {
      step: (b, s) => { value = Math.min(900, Math.max(0, value + Number(b.dataset.by))); show(s); },
      set: (b, s) => { value = Number(b.dataset.sec); show(s); },
      done: (_, s) => { s.close(); onPick(value); },
    },
  });
  show(sheet);
}

const HOLD_LEAD_IN = 5; // seconds to get into position

function beep(freq) {
  if (!state.settings.sound || audio?.state !== 'running') return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const t = audio.currentTime;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.4, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.3);
}

/** Stopwatch for a timed hold. Saves into the next unchecked set and checks it off. */
function openHoldTimer(ei) {
  const block = state.active.exercises[ei];
  let si = block.sets.findIndex((s) => !s.done);
  const goal = (si >= 0 ? block.sets[si] : nextSet(block)).reps || 0;
  const begin = Date.now() + HOLD_LEAD_IN * 1000;
  let started = false;
  let reached = false;
  if (state.timer) stopRest();
  const sheet = openSheet({
    title: getEx(block.exerciseId).name,
    body: `
      <p class="mute text-center" id="hold-label">Get into position</p>
      <p class="text-center font-bold num" style="font-size:72px;line-height:1.2" id="hold-clock">${HOLD_LEAD_IN}</p>
      <p class="mute text-center mb-5">${goal ? `Aim for ${fmtSecs(goal)}` : 'Hold as long as you can'}</p>
      <button type="button" class="btn btn-primary w-full" data-on="stop" disabled>Stop and save</button>`,
    on: {
      stop: (_, s) => {
        const secs = Math.min(3600, Math.floor((Date.now() - begin) / 1000));
        s.close();
        if (secs < 1) return;
        if (si < 0) si = block.sets.push(nextSet(block)) - 1;
        block.sets[si].reps = secs;
        save();
        renderBlock('active', ei);
        $(`#active-blocks .set-row[data-ei="${ei}"][data-si="${si}"] .check`).click(); // same path as a manual tick
      },
    },
    onClose: () => clearInterval(tick),
  });
  const tick = setInterval(() => {
    const ms = Date.now() - begin;
    $('#hold-clock', sheet.el).textContent = ms < 0 ? Math.ceil(-ms / 1000) : fmtClock(ms);
    if (ms >= 0 && !started) {
      started = true;
      $('#hold-label', sheet.el).textContent = 'Hold';
      $('[data-on="stop"]', sheet.el).disabled = false;
      beep(880);
      if (state.settings.vibrate) navigator.vibrate?.(150);
    }
    if (goal && ms >= goal * 1000 && !reached) {
      reached = true;
      $('#hold-label', sheet.el).textContent = 'Goal reached. Keep going if you can';
      beep(1318.5);
      if (state.settings.vibrate) navigator.vibrate?.([150, 80, 150]);
    }
  }, 100);
}

function openReorder(scope) {
  const list = target(scope).exercises;
  const sheet = openSheet({
    title: 'Reorder exercises',
    body: `<ol id="reorder" class="grid gap-1">${list.map((b, i) => `
      <li class="flex items-center rounded-xl bg-card" data-i="${i}">
        <span class="grip icon-btn" data-grip>${icon('GripVertical')}</span>
        <span class="flex-1 clip font-medium">${esc(getEx(b.exerciseId).name)}</span>
        <button type="button" class="icon-btn" data-on="up" aria-label="Move ${esc(getEx(b.exerciseId).name)} up">${icon('ArrowUp', 18)}</button>
        <button type="button" class="icon-btn" data-on="down" aria-label="Move ${esc(getEx(b.exerciseId).name)} down">${icon('ArrowDown', 18)}</button>
      </li>`).join('')}</ol>
      <button type="button" class="btn btn-primary w-full mt-4" data-on="done">Done</button>`,
    on: {
      up: (b) => { const li = b.closest('li'); li.previousElementSibling?.before(li); b.focus(); },
      down: (b) => { const li = b.closest('li'); li.nextElementSibling?.after(li); b.focus(); },
      done: (_, s) => s.close(),
    },
    onClose: () => {
      const order = $$('#reorder li', sheet.el).map((li) => list[li.dataset.i]);
      target(scope).exercises = order;
      persist(scope);
      renderBlocks(scope);
    },
  });
  const ol = $('#reorder', sheet.el);
  ol.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('[data-grip]');
    if (!grip) return;
    e.preventDefault();
    const li = grip.closest('li');
    grip.setPointerCapture(e.pointerId);
    li.classList.add('dragging');
    const move = (ev) => {
      const before = li.previousElementSibling;
      const after = li.nextElementSibling;
      const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
      if (before && ev.clientY < mid(before)) before.before(li);
      else if (after && ev.clientY > mid(after)) after.after(li);
      // Moving the element can drop pointer capture, so take it back.
      if (!grip.hasPointerCapture(ev.pointerId)) try { grip.setPointerCapture(ev.pointerId); } catch { /* pointer already up */ }
    };
    const end = () => {
      li.classList.remove('dragging');
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  });
}

function openPicker({ title = 'Add exercises', multi = true, onPick }) {
  const f = { q: '', muscle: '', equipment: '' };
  const chosen = new Set();
  const redraw = () => {
    $('#pick-list', sheet.el).innerHTML = exerciseRows(f, 'data-on="toggle"', chosen);
    const btn = $('[data-on="add"]', sheet.el);
    if (btn) {
      btn.disabled = !chosen.size;
      btn.textContent = chosen.size ? `Add ${plural(chosen.size, 'exercise')}` : 'Select exercises to add';
    }
  };
  const sheet = openSheet({
    title, full: true,
    action: `<button type="button" class="btn btn-sm btn-soft" data-on="create">Create</button>`,
    body: `<div id="pick-filter">${filterBar(f)}</div><div id="pick-list"></div>`,
    foot: multi ? '<button type="button" class="btn btn-primary w-full" data-on="add"></button>' : '',
    on: {
      toggle: (b, s) => {
        const { id } = b.dataset;
        if (!multi) { s.close(); onPick([id]); return; }
        if (!chosen.delete(id)) chosen.add(id);
        redraw();
      },
      add: (_, s) => { s.close(); onPick([...chosen]); },
      create: () => openExerciseForm(null, (ex) => {
        if (multi) { chosen.add(ex.id); redraw(); } else { sheet.close(); onPick([ex.id]); }
      }),
    },
  });
  bindFilters($('#pick-filter', sheet.el), f, redraw);
  redraw();
}

/* ================================================================== */
/* Custom exercises and exercise detail                                */
/* ================================================================== */

function openExerciseForm(existing, onSaved) {
  const e = existing || { name: '', primary: 'chest', secondary: [], equipment: 'Barbell', rest: 90, timed: false };
  let { timed } = e;
  // Switching a logged exercise between reps and seconds would misread its old sets.
  const inUse = existing && [...state.workouts, ...state.routines, state.active].some((x) => x?.exercises.some((b) => b.exerciseId === e.id));
  const secondary = new Set(e.secondary);
  const sheet = openSheet({
    title: existing ? 'Edit exercise' : 'New exercise', full: true,
    body: `
      <div class="grid gap-4">
        <div><label class="label" for="ef-name">Name</label><input id="ef-name" class="field" maxlength="80" autocomplete="off" value="${esc(e.name)}"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="label" for="ef-equip">Equipment</label><select id="ef-equip" class="field">${options(EQUIPMENT.map((x) => [x, x]), e.equipment)}</select></div>
          <div><label class="label" for="ef-muscle">Primary muscle</label><select id="ef-muscle" class="field">${options(Object.entries(MUSCLES), e.primary)}</select></div>
        </div>
        <div><span class="label">Track sets by${inUse ? ' (can’t change once used)' : ''}</span>
          <div class="seg" role="group" aria-label="Track sets by">${[[false, 'Reps'], [true, 'Time held']].map(([v, l]) => `<button type="button" data-on="timed" data-v="${v}" aria-pressed="${timed === v}" ${inUse ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>
        <div><span class="label">Secondary muscles</span>
          <div class="flex flex-wrap gap-2">${Object.entries(MUSCLES).map(([id, name]) => `<button type="button" class="chip" data-on="muscle" data-id="${id}" aria-pressed="${secondary.has(id)}">${name}</button>`).join('')}</div></div>
      </div>`,
    foot: `<button type="button" class="btn btn-primary w-full" data-on="save">Save exercise</button>`,
    on: {
      timed: (b, s) => {
        timed = b.dataset.v === 'true';
        $$('[data-on="timed"]', s.el).forEach((x) => x.setAttribute('aria-pressed', x === b));
      },
      muscle: (b) => {
        const { id } = b.dataset;
        if (!secondary.delete(id)) secondary.add(id);
        b.setAttribute('aria-pressed', secondary.has(id));
      },
      save: (_, s) => {
        const name = $('#ef-name', s.el).value.trim();
        if (!name) { toast('Give the exercise a name.', 'bad'); $('#ef-name', s.el).focus(); return; }
        const primary = $('#ef-muscle', s.el).value;
        const equipment = $('#ef-equip', s.el).value;
        const saved = {
          id: existing?.id || `custom-${uid()}`, name, primary, equipment, custom: true,
          secondary: [...secondary].filter((m) => m !== primary),
          rest: e.rest, timed, bw: equipment === 'Bodyweight' ? (existing?.bw || (timed ? 0.5 : 1)) : 0,
        };
        if (existing) state.exercises[state.exercises.findIndex((x) => x.id === existing.id)] = saved;
        else state.exercises.push(saved);
        historyChanged();
        if (ui.tab === 'exercises') render();
        s.close();
        onSaved?.(saved);
      },
    },
  });
  if (!existing) $('#ef-name', sheet.el).focus();
}

function openExerciseDetail(id) {
  const e = getEx(id);
  const rec = prIndex().records.get(id);
  const metrics = metricsFor(e);
  let [metric] = metrics;
  let range = '90';
  const sessions = state.workouts
    .map((w) => ({ w, sets: w.exercises.flatMap((b, ei) => (b.exerciseId === id ? b.sets.map((s, si) => ({ s, key: `${ei}-${si}` })) : [])) }))
    .filter((x) => x.sets.length);

  const recordCell = (type) => {
    const r = rec?.[type];
    if (!r?.set) return '';
    return `<div class="rounded-xl bg-raised p-3">
      <div class="mute text-[13px]">${PR_TYPES[type].label}</div>
      <div class="font-bold num mt-0.5">${esc(prValue({ type, set: r.set, exerciseId: id }))}</div>
      <div class="mute text-[13px]">${fmtDate(r.date, { day: 'numeric', month: 'short' })}</div></div>`;
  };

  const sheet = openSheet({
    title: e.name, full: true,
    action: e.custom ? `<button type="button" class="icon-btn" data-on="menu" aria-label="Exercise options">${icon('Ellipsis')}</button>` : '',
    body: `
      <p class="mute text-sm mb-4"><b class="text-fg">${MUSCLES[e.primary]}</b>${e.secondary.length ? ` · ${e.secondary.map((m) => MUSCLES[m]).join(', ')}` : ''} · ${esc(e.equipment)}</p>
      ${sessions.length ? `
      <section class="card mb-4">
        <div class="seg mb-3" role="group" aria-label="Metric">${metrics.map((k) => `<button type="button" data-on="metric" data-k="${k}">${METRICS[k].label}</button>`).join('')}</div>
        <div class="flex justify-between items-end mb-2">
          <div><div class="mute text-[13px]" id="read-title"></div><div class="text-2xl font-bold num" id="read-value"></div></div>
          <div class="mute text-sm" id="read-date"></div>
        </div>
        <div id="chart" class="min-h-[190px] grid items-center"></div>
        <div class="flex justify-center gap-2 mt-3">${[['90', '3 months'], ['365', '1 year'], ['all', 'All']].map(([k, l]) => `<button type="button" class="chip" data-on="range" data-k="${k}">${l}</button>`).join('')}</div>
      </section>
      <section class="card mb-4"><h3 class="section-title mb-3">Personal records</h3>
        <div class="grid grid-cols-2 gap-2">${['hold', 'weight', 'e1rm', 'volume', 'reps'].map(recordCell).join('') || '<p class="mute col-span-2">Only warmup sets logged so far.</p>'}</div></section>` : `
      <div class="card text-center py-8 mb-4"><p class="font-semibold mb-1">No sets logged yet</p><p class="mute text-sm">Charts and records appear after your first session.</p></div>`}
      <button type="button" class="card row-btn px-4 mb-4" data-on="rest">${icon('Timer')}<span class="flex-1">Default rest</span><span class="link num" id="rest-now">${fmtRest(restFor(state, id))}</span></button>
      ${sessions.length ? `<h3 class="section-title mb-3">Set history</h3>
      <div class="grid gap-3">${sessions.map(({ w, sets }) => {
    const prs = prIndex().byWorkout.get(w.id) || new Map();
    let n = 0;
    return `<div class="card"><div class="flex justify-between mb-2 gap-3"><span class="font-semibold clip">${esc(w.name)}</span><span class="mute text-sm shrink-0">${fmtDate(w.start)}</span></div>
          <ul class="grid gap-1.5">${sets.map(({ s, key }) => setLine(s, s.type === 'N' ? ++n : s.type, prs.get(key), e.timed)).join('')}</ul></div>`;
  }).join('')}</div>` : ''}`,
    on: {
      metric: (b) => { metric = b.dataset.k; draw(); },
      range: (b) => { range = b.dataset.k; draw(); },
      rest: (_, s) => openRestPicker('Default rest', restFor(state, id), (sec) => {
        state.exerciseRest[id] = sec;
        save();
        $('#rest-now', s.el).textContent = fmtRest(sec);
      }),
      menu: () => openMenu(e.name, [
        { label: 'Edit', icon: 'Pencil', run: () => openExerciseForm(e, () => { sheet.close(); openExerciseDetail(id); }) },
        { label: 'Delete', icon: 'Trash2', danger: true, run: () => deleteExercise(e, sheet) },
      ]),
    },
  });

  function draw() {
    if (!sessions.length || !sheet.el.isConnected) return;
    $$('[data-on="metric"]', sheet.el).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === metric));
    $$('[data-on="range"]', sheet.el).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === range));
    const since = range === 'all' ? 0 : Date.now() - Number(range) * 86400000;
    const inSecs = metric === 'hold' || metric === 'time';
    const isWeight = !inSecs && metric !== 'reps';
    const points = exerciseSeries(state.workouts, e, metric, state.settings.bodyweight)
      .filter((p) => p.t >= since)
      .map((p) => (isWeight ? { ...p, value: toDisplay(p.value) } : p));
    const host = $('#chart', sheet.el);
    const read = (value, date) => {
      $('#read-title', sheet.el).textContent = METRICS[metric].title;
      $('#read-value', sheet.el).textContent = value;
      $('#read-date', sheet.el).textContent = date;
    };
    if (!points.some((p) => p.value > 0)) {
      read('–', '');
      host.innerHTML = `<p class="mute text-center text-sm">${points.length ? 'No added weight logged yet.' : 'Nothing logged in this period.'}</p>`;
      return;
    }
    renderLineChart(host, points, {
      label: `${METRICS[metric].title} over time for ${e.name}`,
      ...(inSecs && { format: fmtSecs }),
      onPick: (p) => read(
        inSecs ? fmtSecs(p.value)
          : isWeight ? `${(metric === 'volume' ? Math.round(p.value) : round(p.value, 1)).toLocaleString()} ${unit()}`
            : plural(p.value, 'rep'),
        fmtDate(p.t),
      ),
    });
  }
  draw();
  sheet.redraw = draw;
}

function setLine(s, label, prs = [], timed = false) {
  return `<li class="flex items-center flex-wrap gap-x-3 gap-y-1 num text-[15px]">
    <span class="set-type grid place-items-center w-8 !h-7 text-sm" data-type="${s.type}" title="${SET_TYPES[s.type].label}">${label}</span>
    <span>${fmtSet(s, timed)}</span>${s.rpe ? `<span class="mute text-sm">RPE ${s.rpe}</span>` : ''}${prs.map(prBadge).join('')}</li>`;
}

async function deleteExercise(e, sheet) {
  const uses = (list) => list.some((x) => x.exercises.some((b) => b.exerciseId === e.id));
  if (uses(state.workouts) || uses(state.routines) || (state.active && uses([state.active]))) {
    toast('It’s used in a routine or a past workout. Remove it there first.', 'bad');
    return;
  }
  if (!(await askConfirm({ title: `Delete ${e.name}?`, message: 'This can’t be undone.', ok: 'Delete', danger: true }))) return;
  state.exercises = state.exercises.filter((x) => x.id !== e.id);
  delete state.exerciseRest[e.id];
  save();
  sheet.close();
  render();
}

/* ================================================================== */
/* Workout summary / history detail                                    */
/* ================================================================== */

function openWorkoutSummary(id, justFinished = false) {
  const w = state.workouts.find((x) => x.id === id);
  if (!w) return;
  const t = totals(w);
  const prs = prsOf(w);
  const prMap = prIndex().byWorkout.get(w.id) || new Map();
  const muscles = muscleVolume([w], getEx, state.settings.bodyweight);
  const cell = (label, value) => `<div class="card text-center px-1"><div class="font-bold num">${value}</div><div class="mute text-[13px]">${label}</div></div>`;
  let map = null;
  const sheet = openSheet({
    title: justFinished ? 'Workout complete' : 'Workout', full: true,
    action: `<button type="button" class="icon-btn" data-on="menu" aria-label="Workout options">${icon('Ellipsis')}</button>`,
    body: `
      <h2 class="page-title text-2xl">${esc(w.name)}</h2>
      <p class="mute mb-4">${fmtDate(w.start, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(w.start)}</p>
      <div class="grid grid-cols-3 gap-2 mb-4">${cell('Duration', fmtDuration(w.end - w.start))}${cell('Volume', fmtVolume(t.volume))}${cell('Sets', t.sets)}</div>
      ${prs.length ? `<section class="card mb-4"><h3 class="section-title flex items-center gap-2 mb-3"><span class="text-gold">${icon('Trophy')}</span>${plural(prs.length, 'personal record')}</h3>
        <ul class="grid gap-3">${prs.map((p) => `<li><div class="flex justify-between items-center gap-2"><span class="font-semibold clip">${esc(getEx(p.exerciseId).name)}</span>${prBadge(p.type)}</div><div class="mute text-sm num">${esc(prValue(p))}</div></li>`).join('')}</ul></section>` : ''}
      <section class="card mb-4" id="summary-map"><h3 class="section-title mb-2">Muscles worked</h3>${mapBlock()}${muscleList(muscles)}</section>
      <div class="grid gap-3">${w.exercises.map((b, ei) => {
    let n = 0;
    return `<section class="card"><button type="button" class="link min-h-11 -mt-2" data-act="exercise-view" data-id="${esc(b.exerciseId)}">${esc(getEx(b.exerciseId).name)}</button>
        ${b.note ? `<p class="mute text-sm mb-2 whitespace-pre-wrap">${esc(b.note)}</p>` : ''}
        <ul class="grid gap-1.5">${b.sets.map((s, si) => setLine(s, s.type === 'N' ? ++n : s.type, prMap.get(`${ei}-${si}`), getEx(b.exerciseId).timed)).join('')}</ul></section>`;
  }).join('')}</div>`,
    foot: justFinished ? '<button type="button" class="btn btn-primary w-full" data-on="dismiss">Done</button>' : '',
    on: {
      menu: () => openMenu(w.name, [
        { label: 'Repeat this workout', icon: 'Repeat', run: () => startWorkout(w, state.routines.some((r) => r.id === w.routineId) ? w.routineId : null) },
        { label: 'Save as routine', icon: 'FilePlus2', run: () => saveAsRoutine(w) },
        { label: 'Edit workout', icon: 'Pencil', run: () => { sheet.close(); openEditor({ ...structuredClone(w), kind: 'past' }); } },
        {
          label: 'Delete workout', icon: 'Trash2', danger: true,
          run: async () => {
            if (!(await askConfirm({ title: 'Delete workout?', message: 'Its sets and any records it holds will be removed. This can’t be undone.', ok: 'Delete', danger: true }))) return;
            state.workouts = state.workouts.filter((x) => x.id !== id);
            historyChanged();
            sheet.close();
            render();
          },
        },
      ]),
    },
    onClose: () => map?.dispose(),
  });
  map = mountMap($('#summary-map', sheet.el), muscles);
}

function saveAsRoutine(w) {
  state.routines.push({
    id: uid(), name: w.name, folderId: null,
    exercises: structuredClone(w.exercises).map((b) => ({ ...b, sets: b.sets.map((s) => ({ ...s, rpe: null, done: false })) })),
  });
  save();
  render();
  toast('Saved to your routines.');
}

/* ================================================================== */
/* Editor for routines and past workouts                               */
/* ================================================================== */

function openEditor(draft) {
  ui.draft = draft;
  const isRoutine = draft.kind === 'routine';
  const original = JSON.stringify(draft);
  openSheet({
    title: isRoutine ? (draft.isNew ? 'New routine' : 'Edit routine') : 'Edit workout', full: true,
    body: `
      <div class="grid gap-3 mb-4">
        <div><label class="label" for="draft-name">Name</label><input id="draft-name" class="field" data-draft="name" maxlength="80" autocomplete="off" placeholder="${isRoutine ? 'e.g. Leg Day' : ''}" value="${esc(draft.name)}"></div>
        ${isRoutine ? `<div><label class="label" for="draft-folder">Folder</label><select id="draft-folder" class="field" data-draft="folderId">${options([['', 'No folder'], ...state.folders.map((f) => [f.id, f.name])], draft.folderId || '')}</select></div>` : ''}
      </div>
      <div id="draft-blocks" class="-mx-1.5"></div>
      <button type="button" class="btn btn-soft w-full" data-act="block-add" data-scope="draft">${icon('Plus', 18)}Add Exercise</button>`,
    foot: `<button type="button" class="btn btn-primary w-full" data-on="save">${isRoutine ? 'Save routine' : 'Save changes'}</button>`,
    beforeClose: () => JSON.stringify(ui.draft) === original
      || askConfirm({ title: 'Discard changes?', message: 'Your edits haven’t been saved.', ok: 'Discard', cancel: 'Keep editing', danger: true }),
    on: { save: (_, sheet) => saveDraft(sheet) },
    onClose: () => { ui.draft = null; },
  });
  renderBlocks('draft');
}

function saveDraft(sheet) {
  const { kind, isNew, ...d } = ui.draft;
  d.exercises = d.exercises.filter((b) => b.sets.length);
  if (kind === 'past') {
    d.exercises = d.exercises
      .map((b) => ({ ...b, sets: b.sets.filter((s) => s.reps > 0).map((s) => ({ ...s, done: true })) }))
      .filter((b) => b.sets.length);
  }
  if (!d.exercises.length) {
    toast(kind === 'past' ? 'Keep at least one set with reps or time.' : 'Add at least one exercise.', 'bad');
    return;
  }
  d.name = d.name.trim() || (kind === 'past' ? 'Workout' : 'New Routine');
  if (kind === 'past') {
    state.workouts = state.workouts.map((w) => (w.id === d.id ? { ...d, sample: false } : w));
    historyChanged();
  } else {
    d.folderId ||= null;
    if (isNew) state.routines.push(d);
    else state.routines = state.routines.map((r) => (r.id === d.id ? d : r));
    save();
  }
  sheet.close();
  render();
  toast('Saved.');
}

const newRoutine = (folderId = null) =>
  openEditor({ kind: 'routine', isNew: true, id: uid(), name: '', folderId, exercises: [] });

/* ================================================================== */
/* Click actions (data-act="…")                                        */
/* ================================================================== */

const at = (d) => {
  const t = target(d.scope);
  const ei = Number(d.ei);
  const si = Number(d.si);
  return { t, ei, si, block: t.exercises[ei], set: t.exercises[ei]?.sets[si] };
};
const findRoutine = (d) => state.routines.find((r) => r.id === d.id);
const findFolder = (d) => state.folders.find((f) => f.id === d.id);

const actions = {
  /* navigation */
  tab(d) {
    if (ui.workoutOpen) minimizeWorkout();
    closeAllSheets();
    const changed = ui.tab !== d.tab;
    ui.tab = d.tab;
    render();
    if (changed) window.scrollTo(0, 0);
  },

  /* workouts */
  'start-empty': () => startWorkout(),
  'workout-open': openWorkout,
  'workout-min': minimizeWorkout,
  'workout-finish': finishWorkout,
  async 'workout-discard'() {
    if (!(await askConfirm({ title: 'Discard workout?', message: 'Nothing from this session will be saved.', ok: 'Discard', cancel: 'Keep it', danger: true }))) return;
    state.active = null;
    stopRest();
    releaseAwake();
    render();
  },
  'workout-view': (d) => openWorkoutSummary(d.id),

  /* sets */
  'set-check'(d, el) {
    const { block, set, ei, si } = at(d);
    if (!set.done && !(set.reps > 0)) {
      toast(getEx(block.exerciseId).timed ? 'Enter your seconds first.' : 'Enter your reps first.', 'bad');
      $('[data-field="reps"]', el.closest('.set-row')).focus();
      return;
    }
    set.done = !set.done;
    el.setAttribute('aria-pressed', set.done);
    el.closest('.set-row').classList.toggle('done', set.done);
    save();
    const prs = updateLive();
    if (!set.done) return;
    if (state.settings.autoRest) startRest(block.rest, block.exerciseId);
    const hit = prs.get(`${ei}-${si}`);
    if (hit) toast(`New PR: ${getEx(block.exerciseId).name}`, 'gold', 'Trophy');
  },
  'set-type'(d) {
    const { block, set, ei, si } = at(d);
    openSheet({
      title: 'Set type',
      body: `<div class="divide">${Object.entries(SET_TYPES).map(([k, t]) => `
        <button type="button" class="row-btn" data-on="pick" data-k="${k}">
          <span class="set-type grid place-items-center w-10" data-type="${k}">${k}</span>
          <span class="flex-1"><span class="block font-semibold">${t.label}</span><span class="block mute text-[13px]">${t.hint}</span></span>
          ${set.type === k ? icon('Check', 18) : ''}</button>`).join('')}
        <button type="button" class="row-btn text-danger" data-on="del"><span class="w-10 grid place-items-center">${icon('Trash2')}</span>Delete set</button></div>`,
      on: {
        pick: (b, s) => { set.type = b.dataset.k; persist(d.scope); s.close(); renderBlock(d.scope, ei); },
        del: (_, s) => { block.sets.splice(si, 1); persist(d.scope); s.close(); renderBlock(d.scope, ei); },
      },
    });
  },
  'set-prev'(d) {
    const { block, set, ei, si } = at(d);
    const p = matchPrevious(previousSets(block.exerciseId, draftBefore(d.scope)), block.sets, si);
    if (!p) return;
    Object.assign(set, { weight: p.weight, reps: p.reps });
    persist(d.scope);
    renderBlock(d.scope, ei);
  },
  'set-add'(d) {
    const { block, ei } = at(d);
    block.sets.push(nextSet(block, draftBefore(d.scope)));
    persist(d.scope);
    renderBlock(d.scope, ei);
  },
  'set-delete'(d) {
    const { block, ei, si } = at(d);
    block.sets.splice(si, 1);
    renderBlock(d.scope, ei);
  },

  'hold-start': (d) => openHoldTimer(Number(d.ei)),

  /* exercises inside a workout or routine */
  'block-add'(d) {
    openPicker({
      onPick: (ids) => {
        target(d.scope).exercises.push(...ids.map((id) => newBlock(id, draftBefore(d.scope))));
        persist(d.scope);
        renderBlocks(d.scope);
      },
    });
  },
  'block-rest'(d) {
    const { block, ei } = at(d);
    openRestPicker(getEx(block.exerciseId).name, block.rest, (sec) => {
      block.rest = sec;
      state.exerciseRest[block.exerciseId] = sec; // remembered for the next time you add it
      save();
      renderBlock(d.scope, ei);
    });
  },
  'block-menu'(d) {
    const { t, block, ei } = at(d);
    const apply = () => { persist(d.scope); renderBlocks(d.scope); };
    const move = (by) => { t.exercises.splice(ei + by, 0, t.exercises.splice(ei, 1)[0]); apply(); };
    openMenu(getEx(block.exerciseId).name, [
      { label: 'Move up', icon: 'ArrowUp', disabled: ei === 0, run: () => move(-1) },
      { label: 'Move down', icon: 'ArrowDown', disabled: ei === t.exercises.length - 1, run: () => move(1) },
      { label: 'Reorder all exercises', icon: 'ArrowUpDown', disabled: t.exercises.length < 2, run: () => openReorder(d.scope) },
      {
        label: 'Replace exercise', icon: 'Replace',
        run: () => openPicker({
          title: 'Replace with', multi: false,
          onPick: ([id]) => { t.exercises[ei] = newBlock(id, draftBefore(d.scope)); apply(); },
        }),
      },
      { label: 'Remove exercise', icon: 'Trash2', danger: true, run: () => { t.exercises.splice(ei, 1); apply(); } },
    ]);
  },

  /* rest timer */
  'rest-adjust': (d) => adjustRest(Number(d.sec)),
  'rest-skip': stopRest,

  /* routines */
  'routine-new': () => newRoutine(),
  'routine-edit': (d) => openEditor({ ...structuredClone(findRoutine(d)), kind: 'routine' }),
  'routine-start': (d) => startWorkout(findRoutine(d), d.id),
  'routine-menu'(d) {
    const r = findRoutine(d);
    openMenu(r.name, [
      { label: 'Edit', icon: 'Pencil', run: () => actions['routine-edit'](d) },
      {
        label: 'Duplicate', icon: 'Copy',
        run: () => {
          state.routines.splice(state.routines.indexOf(r) + 1, 0, { ...structuredClone(r), id: uid(), name: `${r.name} (copy)`.slice(0, 80) });
          save();
          render();
        },
      },
      { label: 'Move to folder', icon: 'FolderInput', run: () => moveRoutine(r) },
      {
        label: 'Delete', icon: 'Trash2', danger: true,
        run: async () => {
          if (!(await askConfirm({ title: `Delete ${r.name}?`, message: 'Workouts you logged with it stay in your history.', ok: 'Delete', danger: true }))) return;
          state.routines = state.routines.filter((x) => x !== r);
          save();
          render();
        },
      },
    ]);
  },

  /* folders */
  async 'folder-new'() {
    const folder = await createFolder();
    if (folder) render();
  },
  'folder-toggle'(d) {
    const f = findFolder(d);
    f.collapsed = !f.collapsed;
    save();
    render();
    $$('[data-act="folder-toggle"]').find((b) => b.dataset.id === d.id)?.focus({ preventScroll: true });
  },
  'folder-menu'(d) {
    const f = findFolder(d);
    const i = state.folders.indexOf(f);
    const move = (by) => { state.folders.splice(i + by, 0, state.folders.splice(i, 1)[0]); save(); render(); };
    openMenu(f.name, [
      { label: 'New routine here', icon: 'Plus', run: () => newRoutine(f.id) },
      {
        label: 'Rename', icon: 'Pencil',
        run: async () => {
          const name = await askText({ title: 'Rename folder', label: 'Folder name', value: f.name });
          if (name) { f.name = name; save(); render(); }
        },
      },
      { label: 'Move up', icon: 'ArrowUp', disabled: i === 0, run: () => move(-1) },
      { label: 'Move down', icon: 'ArrowDown', disabled: i === state.folders.length - 1, run: () => move(1) },
      {
        label: 'Delete folder', icon: 'Trash2', danger: true,
        run: async () => {
          if (!(await askConfirm({ title: `Delete ${f.name}?`, message: 'The routines inside are kept and moved out of the folder.', ok: 'Delete folder', danger: true }))) return;
          state.routines.forEach((r) => { if (r.folderId === f.id) r.folderId = null; });
          state.folders = state.folders.filter((x) => x !== f);
          save();
          render();
        },
      },
    ]);
  },

  /* exercise library */
  'exercise-view': (d) => openExerciseDetail(d.id),
  'exercise-new': () => openExerciseForm(),

  /* profile */
  'heat-range'(d) {
    ui.range = d.range;
    $$('[data-act="heat-range"]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.range === d.range));
    const data = heatData();
    $('#heat-list').innerHTML = muscleList(data);
    profileMap?.update(data);
  },
  unit(d) {
    if (state.settings.unit === d.unit) return;
    state.settings.unit = d.unit;
    save();
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  },
  'setting-toggle'(d, el) {
    const on = !state.settings[d.key];
    state.settings[d.key] = on;
    el.setAttribute('aria-checked', on);
    save();
    if (d.key === 'sound') { if (on) unlockAudio(); scheduleChime(); }
    if (d.key === 'keepAwake') { if (on) keepAwake(); else releaseAwake(); }
  },
  export: () => downloadBackup(state),
  import: () => $('#import-file').click(),
  async 'clear-samples'() {
    const n = state.workouts.filter((w) => w.sample).length;
    if (!(await askConfirm({ title: 'Clear sample workouts?', message: `Removes the ${plural(n, 'demo workout')}. Your own workouts and routines stay.`, ok: 'Clear samples' }))) return;
    state.workouts = state.workouts.filter((w) => !w.sample);
    historyChanged();
    render();
  },
  async erase() {
    if (!(await askConfirm({ title: 'Erase all data?', message: 'Deletes every workout, custom exercise and routine change on this device. Export a backup first if you might want them back.', ok: 'Erase everything', danger: true }))) return;
    stopRest();
    releaseAwake();
    state = { ...createDefaultState(), workouts: [] };
    historyChanged();
    render();
    toast('All data erased. Starter routines are back.');
  },
};

async function createFolder() {
  const name = await askText({ title: 'New folder', label: 'Folder name', ok: 'Create folder' });
  if (!name) return null;
  const folder = { id: uid(), name, collapsed: false };
  state.folders.push(folder);
  save();
  return folder;
}

function moveRoutine(r) {
  const to = (folderId) => { r.folderId = folderId; save(); render(); };
  openMenu(`Move ${r.name}`, [
    ...state.folders.map((f) => ({ label: f.name, icon: 'Folder', checked: r.folderId === f.id, run: () => to(f.id) })),
    { label: 'No folder', icon: 'X', checked: !r.folderId, run: () => to(null) },
    { label: 'New folder', icon: 'FolderPlus', run: async () => { const f = await createFolder(); if (f) to(f.id); } },
  ]);
}

/* ================================================================== */
/* Events                                                              */
/* ================================================================== */

document.addEventListener('click', (e) => {
  unlockAudio();
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act]?.(el.dataset, el, e);
});

document.addEventListener('input', (e) => {
  const el = e.target;
  const d = el.dataset;
  if (d.draft) {
    ui.draft[d.draft] = el.value;
    return;
  }
  if (!d.field) return;
  if (d.field === 'name') {
    state.active.name = el.value;
    save();
    return;
  }
  const { block, set } = at(d);
  if (d.field === 'note') {
    block.note = el.value;
  } else {
    const n = parseNumber(el.value);
    if (d.field === 'weight') set.weight = n === null ? null : Math.min(5000, fromDisplay(n));
    if (d.field === 'reps') set.reps = n === null ? null : Math.min(getEx(block.exerciseId).timed ? 3600 : 1000, Math.round(n));
    if (d.field === 'rpe') set.rpe = n;
    if (d.scope === 'active' && set.done) {
      // A finished set can't have zero reps, so clearing them un-checks it.
      if (!(set.reps > 0)) {
        set.done = false;
        const row = el.closest('.set-row');
        row.classList.remove('done');
        $('.check', row).setAttribute('aria-pressed', 'false');
      }
      updateLive();
    }
  }
  persist(d.scope);
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.setting === 'bodyweight') {
    const n = parseNumber(el.value);
    if (n) state.settings.bodyweight = Math.min(400, Math.max(20, fromDisplay(n)));
    save();
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
  if (el.id === 'import-file' && el.files[0]) {
    const file = el.files[0];
    el.value = '';
    try {
      const next = importJSON(await file.text());
      const ok = await askConfirm({
        title: 'Replace your data?',
        message: `This backup has ${plural(next.workouts.length, 'workout')} and ${plural(next.routines.length, 'routine')}. It replaces everything in the app now.`,
        ok: 'Import and replace', danger: true,
      });
      if (!ok) return;
      stopRest();
      releaseAwake();
      state = next;
      historyChanged();
      render();
      toast('Backup imported.');
    } catch (err) {
      toast(err.message, 'bad');
    }
  }
});

// Tapping a number field selects it, so typing replaces the old value.
document.addEventListener('focusin', (e) => {
  if (e.target.matches('input.set-in')) setTimeout(() => e.target.select?.(), 0);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (sheets.length) sheets.at(-1).dismiss();
    else if (ui.workoutOpen) minimizeWorkout();
  }
  if (e.key === 'Enter' && e.target.matches('input.set-in')) {
    const next = e.target.dataset.field === 'weight' ? $('[data-field="reps"]', e.target.closest('.set-row')) : null;
    if (next) next.focus();
    else e.target.blur();
  }
  // Keep Tab inside the open sheet.
  if (e.key === 'Tab' && sheets.length) {
    const items = $$('button:not(:disabled), input, select, textarea', sheets.at(-1).el).filter((x) => x.offsetParent);
    const i = items.indexOf(document.activeElement);
    const wrap = e.shiftKey ? i <= 0 : i === items.length - 1;
    if (items.length && wrap) {
      e.preventDefault();
      items.at(e.shiftKey ? -1 : 0).focus();
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  // The audio clock may have paused while we were away, so realign the chime with real time.
  tickRest();
  if (state.timer) scheduleChime();
  keepAwake();
});

// Another tab of the app saved something: pick it up instead of overwriting it.
window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  try {
    state = normalizeState(JSON.parse(e.newValue));
  } catch {
    return;
  }
  prCache = null;
  closeAllSheets();
  if (state.active && ui.workoutOpen) renderWorkoutScreen();
  render();
});

let resizeTimer;
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return; // ignore the on-screen keyboard and URL bar
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (ui.tab === 'profile') renderWeekChart();
    sheets.forEach((s) => s.redraw?.());
  }, 150);
});

/* ================================================================== */
/* Start                                                               */
/* ================================================================== */

window.lucide?.createIcons();
save();
render();
