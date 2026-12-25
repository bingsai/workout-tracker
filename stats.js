/* stats.js — PR detection, workout maths, and the SVG chart renderer.
 * No app state lives here: everything is passed in. */

/* ------------------------------------------------------------------ */
/* Set maths                                                           */
/* ------------------------------------------------------------------ */

/** Epley: weight * (1 + reps / 30) */
export const epley = (weight, reps) => (weight > 0 && reps > 0 ? weight * (1 + reps / 30) : 0);

/** Completed, has reps, and isn't a warmup. Only these count toward stats and PRs. */
export const isWorkingSet = (s) => s.done && s.type !== 'W' && s.reps > 0;

/** Timed holds have no reps, so this many seconds under tension count as one rep of volume. */
export const HOLD_SECONDS_PER_REP = 5;

/** Weight moved in a set, including the share of bodyweight a bodyweight exercise lifts. */
export const setLoad = (s, exercise, bodyweight) =>
  ((s.weight || 0) + (exercise.bw || 0) * bodyweight) * ((s.reps || 0) / (exercise.timed ? HOLD_SECONDS_PER_REP : 1));

const setMetrics = (s, timed) => {
  const weight = s.weight || 0;
  if (timed) return { weight, e1rm: 0, volume: 0, reps: 0, hold: s.reps };
  return {
    weight,
    e1rm: epley(weight, s.reps),
    volume: weight * s.reps,
    reps: weight === 0 ? s.reps : 0, // only meaningful for unweighted sets
    hold: 0,
  };
};

/* ------------------------------------------------------------------ */
/* PR engine                                                           */
/* ------------------------------------------------------------------ */

export const PR_TYPES = {
  weight: { label: 'Heaviest Weight', short: 'Weight', tone: 'gold' },
  e1rm: { label: 'Best 1RM', short: '1RM', tone: 'blue' },
  volume: { label: 'Best Set Volume', short: 'Volume', tone: 'blue' },
  reps: { label: 'Most Reps', short: 'Reps', tone: 'gold' },
  hold: { label: 'Longest Hold', short: 'Hold', tone: 'gold' },
};
const PR_KEYS = Object.keys(PR_TYPES);

/* Small margin so re-typing a kg weight in lbs (60 kg -> 132.3 lbs) isn't a "record". */
const beats = (value, record) => value > record * 1.001 + 0.01;

/**
 * Finds the PR sets in one workout, given the records that stood before it.
 * Sets are checked in order, so a set must also beat earlier sets in the same workout.
 * An exercise with no history has nothing to beat, so its first session earns no PRs.
 * Returns Map "exerciseIndex-setIndex" -> ['weight', 'e1rm', ...]
 */
export function detectPRs(exercises, records, getEx) {
  const found = new Map();
  const running = new Map();
  exercises.forEach((block, ei) => {
    const record = records.get(block.exerciseId);
    if (!record) return;
    if (!running.has(block.exerciseId)) {
      running.set(block.exerciseId, Object.fromEntries(PR_KEYS.map((k) => [k, record[k].value])));
    }
    const best = running.get(block.exerciseId);
    const { timed } = getEx(block.exerciseId);
    block.sets.forEach((s, si) => {
      if (!isWorkingSet(s)) return;
      const m = setMetrics(s, timed);
      const types = PR_KEYS.filter((k) =>
        beats(m[k], best[k]) && !(k === 'reps' && record.reps.value === 0));
      if (!types.length) return;
      types.forEach((k) => { best[k] = m[k]; });
      found.set(`${ei}-${si}`, types);
    });
  });
  return found;
}

function updateRecords(records, workout, getEx) {
  for (const block of workout.exercises) {
    const { timed } = getEx(block.exerciseId);
    for (const s of block.sets) {
      if (!isWorkingSet(s)) continue;
      if (!records.has(block.exerciseId)) {
        records.set(block.exerciseId, Object.fromEntries(PR_KEYS.map((k) => [k, { value: 0, set: null, date: null }])));
      }
      const rec = records.get(block.exerciseId);
      const m = setMetrics(s, timed);
      for (const k of PR_KEYS) {
        if (m[k] > rec[k].value) rec[k] = { value: m[k], set: s, date: workout.start };
      }
    }
  }
}

/** Walks the whole history oldest-first. Returns current records and the PRs each workout set at the time. */
export function buildPRIndex(workouts, getEx) {
  const records = new Map();
  const byWorkout = new Map();
  for (const w of [...workouts].sort((a, b) => a.start - b.start)) {
    byWorkout.set(w.id, detectPRs(w.exercises, records, getEx));
    updateRecords(records, w, getEx);
  }
  return { records, byWorkout };
}

/** One entry per exercise and PR type (the last, and so best, set of that type in the workout). */
export function summarizePRs(exercises, prMap) {
  const best = new Map();
  for (const [key, types] of prMap) {
    const [ei, si] = key.split('-').map(Number);
    const { exerciseId, sets } = exercises[ei];
    for (const type of types) best.set(`${exerciseId}|${type}`, { exerciseId, type, set: sets[si] });
  }
  return [...best.values()];
}

/* ------------------------------------------------------------------ */
/* Aggregates                                                          */
/* ------------------------------------------------------------------ */

export function workoutTotals(workout, getEx, bodyweight) {
  let volume = 0;
  let sets = 0;
  let reps = 0;
  for (const block of workout.exercises) {
    const e = getEx(block.exerciseId);
    for (const s of block.sets) {
      if (!isWorkingSet(s)) continue;
      volume += setLoad(s, e, bodyweight);
      reps += s.reps;
      sets += 1;
    }
  }
  return { volume, sets, reps };
}

/**
 * Volume per muscle. The primary muscle gets the full set volume, secondary muscles get half.
 * Returns { muscle: { level, volume, sets, intensity } } with intensity 0–1 relative to the top muscle.
 */
export function muscleVolume(workouts, getEx, bodyweight) {
  const out = {};
  const slot = (m) => (out[m] ||= { level: 'secondary', volume: 0, sets: 0, intensity: 0 });
  for (const w of workouts) {
    for (const block of w.exercises) {
      const e = getEx(block.exerciseId);
      if (e.missing) continue;
      for (const s of block.sets) {
        if (!isWorkingSet(s)) continue;
        const load = setLoad(s, e, bodyweight);
        const p = slot(e.primary);
        p.level = 'primary';
        p.volume += load;
        p.sets += 1;
        for (const m of e.secondary) slot(m).volume += load / 2;
      }
    }
  }
  const max = Math.max(0, ...Object.values(out).map((m) => m.volume));
  for (const m of Object.values(out)) m.intensity = max ? m.volume / max : 1;
  return out;
}

export const METRICS = {
  e1rm: { label: '1RM', title: 'Estimated 1RM' },
  weight: { label: 'Max Weight', title: 'Heaviest set' },
  volume: { label: 'Volume', title: 'Session volume' },
  reps: { label: 'Reps', title: 'Most reps in a set' },
  hold: { label: 'Longest Hold', title: 'Longest hold' },
  time: { label: 'Total Time', title: 'Total time held' },
};

/** The chart metrics that make sense for an exercise. The first is the default. */
export function metricsFor(exercise) {
  if (exercise.timed) return ['hold', 'time', 'weight'];
  if (exercise.bw) return ['reps', 'e1rm', 'weight', 'volume'];
  return ['e1rm', 'weight', 'volume'];
}

/** One point per workout for an exercise, oldest first: [{ t, value }] in kg, reps or seconds. */
export function exerciseSeries(workouts, exercise, metric, bodyweight) {
  const points = [];
  for (const w of workouts) {
    const done = w.exercises.filter((b) => b.exerciseId === exercise.id).flatMap((b) => b.sets).filter(isWorkingSet);
    if (!done.length) continue;
    let value;
    if (metric === 'volume') value = done.reduce((sum, s) => sum + setLoad(s, exercise, bodyweight), 0);
    else if (metric === 'time') value = done.reduce((sum, s) => sum + s.reps, 0);
    else if (metric === 'reps') value = Math.max(...done.map((s) => s.reps));
    else value = Math.max(...done.map((s) => setMetrics(s, exercise.timed)[metric]));
    points.push({ t: w.start, value });
  }
  return points.sort((a, b) => a.t - b.t);
}

export function startOfWeek(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}

/** Total volume and workout count for each of the last `count` weeks, oldest first. */
export function weeklyTotals(workouts, getEx, bodyweight, count = 8) {
  const weeks = [];
  const cursor = new Date(startOfWeek(Date.now()));
  for (let i = 0; i < count; i++) {
    weeks.unshift({ t: cursor.getTime(), value: 0, workouts: 0 });
    cursor.setDate(cursor.getDate() - 7);
  }
  const lookup = new Map(weeks.map((w) => [w.t, w]));
  for (const w of workouts) {
    const wk = lookup.get(startOfWeek(w.start));
    if (!wk) continue;
    wk.value += workoutTotals(w, getEx, bodyweight).volume;
    wk.workouts += 1;
  }
  return weeks;
}

/** Consecutive weeks with at least one workout. A week still in progress doesn't break the streak. */
export function weekStreak(workouts) {
  const active = new Set(workouts.map((w) => startOfWeek(w.start)));
  const cursor = new Date(startOfWeek(Date.now()));
  if (!active.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 7);
  let n = 0;
  while (active.has(cursor.getTime())) {
    n += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* SVG charts                                                          */
/* ------------------------------------------------------------------ */

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, parent = null, content = null) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (content !== null) el.textContent = content;
  if (parent) parent.append(el);
  return el;
}

function niceTicks(min, max, count = 4) {
  const raw = (max - min || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = lo; ; v += step) {
    ticks.push(Number(v.toFixed(6)));
    if (v >= max - step * 1e-6) break;
  }
  return ticks;
}

const compact = (v) => (v >= 10000 ? `${+(v / 1000).toFixed(1)}k` : String(+v.toFixed(1)));
const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Calls pick(x) for taps and horizontal drags, while vertical drags still scroll the page. */
function trackPointer(root, pick) {
  const at = (e) => pick(e.clientX - root.getBoundingClientRect().left);
  root.style.touchAction = 'pan-y';
  root.addEventListener('pointerdown', at);
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); });
}

/**
 * Interactive line chart. `points` is [{ t, value }] already in display units.
 * onPick(point, index) fires for the selected point (the latest one at first).
 */
export function renderLineChart(host, points, { onPick = () => {}, label = 'Progress chart', height = 190, format = compact } = {}) {
  host.replaceChildren();
  if (!points.length) return;
  const W = Math.max(240, host.clientWidth);
  const H = height;
  const pad = { l: 42, r: 14, t: 12, b: 24 };
  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) { lo = Math.max(0, lo * 0.9); hi = hi * 1.1 || 1; }
  const ticks = niceTicks(lo, hi);
  const y0 = ticks[0];
  const y1 = ticks.at(-1);
  const t0 = points[0].t;
  const t1 = points.at(-1).t;
  const x = (t) => (t1 === t0 ? (pad.l + W - pad.r) / 2 : pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v) => H - pad.b - ((v - y0) / (y1 - y0)) * (H - pad.t - pad.b);

  const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label, class: 'chart' }, host);
  for (const v of ticks) {
    svg('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'chart-grid' }, root);
    svg('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'chart-label' }, root, format(v));
  }
  const dates = t1 === t0 ? [t0] : W > 300 ? [t0, (t0 + t1) / 2, t1] : [t0, t1];
  dates.forEach((t, i) => svg('text', {
    x: x(t), y: H - 6, class: 'chart-label',
    'text-anchor': dates.length === 1 ? 'middle' : i === 0 ? 'start' : i === dates.length - 1 ? 'end' : 'middle',
  }, root, shortDate(t)));

  const xy = points.map((p) => [x(p.t), y(p.value)]);
  if (points.length > 1) {
    const line = xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
    svg('path', { d: `${line}L${xy.at(-1)[0]} ${H - pad.b}L${xy[0][0]} ${H - pad.b}Z`, class: 'chart-area' }, root);
    svg('path', { d: line, class: 'chart-line' }, root);
  }
  const cursor = svg('line', { y1: pad.t, y2: H - pad.b, class: 'chart-cursor' }, root);
  if (points.length <= 40) xy.forEach(([a, b]) => svg('circle', { cx: a, cy: b, r: 3, class: 'chart-dot' }, root));
  const marker = svg('circle', { r: 6, class: 'chart-marker' }, root);

  const select = (i) => {
    const [a, b] = xy[i];
    cursor.setAttribute('x1', a);
    cursor.setAttribute('x2', a);
    marker.setAttribute('cx', a);
    marker.setAttribute('cy', b);
    onPick(points[i], i);
  };
  trackPointer(root, (px) => {
    let best = 0;
    xy.forEach(([a], i) => { if (Math.abs(a - px) < Math.abs(xy[best][0] - px)) best = i; });
    select(best);
  });
  select(points.length - 1);
}

/** Interactive bar chart, one bar per entry in [{ t, value }]. The last bar starts selected. */
export function renderBarChart(host, bars, { onPick = () => {}, label = 'Bar chart', height = 150 } = {}) {
  host.replaceChildren();
  if (!bars.length) return;
  const W = Math.max(240, host.clientWidth);
  const H = height;
  const pad = { l: 42, r: 6, t: 10, b: 22 };
  const ticks = niceTicks(0, Math.max(...bars.map((b) => b.value)) || 1, 3);
  const top = ticks.at(-1);
  const y = (v) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const slot = (W - pad.l - pad.r) / bars.length;
  const bw = Math.min(28, slot * 0.62);

  const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label, class: 'chart' }, host);
  for (const v of ticks) {
    svg('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'chart-grid' }, root);
    svg('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'chart-label' }, root, compact(v));
  }
  const rects = bars.map((b, i) => {
    const cx = pad.l + slot * (i + 0.5);
    const h = Math.max(b.value ? 3 : 0, H - pad.b - y(b.value));
    if (i % 2 === (bars.length - 1) % 2) {
      svg('text', { x: cx, y: H - 5, 'text-anchor': 'middle', class: 'chart-label' }, root, shortDate(b.t));
    }
    return svg('rect', { x: cx - bw / 2, y: H - pad.b - h, width: bw, height: h, rx: Math.min(4, h / 2), class: 'chart-bar' }, root);
  });
  const select = (i) => {
    rects.forEach((r, j) => r.classList.toggle('is-on', i === j));
    onPick(bars[i], i);
  };
  trackPointer(root, (px) => select(Math.min(bars.length - 1, Math.max(0, Math.floor((px - pad.l) / slot)))));
  select(bars.length - 1);
}
