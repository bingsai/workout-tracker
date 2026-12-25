/* data.js — exercise library, starter content, and localStorage persistence.
 * All weights are stored in kilograms. The UI converts to lbs for display only. */

export const STORAGE_KEY = 'hevy_clone_v1';
const SCHEMA_VERSION = 1;
const DAY = 86400000;

/* ------------------------------------------------------------------ */
/* Reference lists                                                     */
/* ------------------------------------------------------------------ */

export const MUSCLES = {
  chest: 'Chest',
  front_delts: 'Front delts',
  side_delts: 'Side delts',
  rear_delts: 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  traps: 'Traps',
  upper_back: 'Upper back',
  lats: 'Lats',
  lower_back: 'Lower back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Other'];

export const SET_TYPES = {
  W: { label: 'Warmup', hint: 'Not counted in volume or PRs' },
  N: { label: 'Normal', hint: 'A regular working set' },
  F: { label: 'Failure', hint: 'Taken to failure' },
  D: { label: 'Drop', hint: 'Lower weight, straight after the last set' },
};

/* ------------------------------------------------------------------ */
/* Exercise library                                                    */
/* rest = default rest in seconds                                      */
/* bw   = share of your bodyweight that the movement lifts (0 = none)  */
/* timed exercises are holds: their sets keep seconds in `reps`        */
/* ------------------------------------------------------------------ */

const ex = (id, name, primary, secondary, equipment, rest = 90, bw = 0) =>
  ({ id, name, primary, secondary, equipment, rest, bw, timed: false, custom: false });

/** A timed hold, such as a plank. */
const hold = (...args) => ({ ...ex(...args), timed: true });

export const EXERCISES = [
  // Chest
  ex('bench-press', 'Bench Press', 'chest', ['front_delts', 'triceps'], 'Barbell', 180),
  ex('incline-bench-press', 'Incline Bench Press', 'chest', ['front_delts', 'triceps'], 'Barbell', 150),
  ex('db-bench-press', 'Dumbbell Bench Press', 'chest', ['front_delts', 'triceps'], 'Dumbbell', 120),
  ex('incline-db-press', 'Incline Dumbbell Press', 'chest', ['front_delts', 'triceps'], 'Dumbbell', 120),
  ex('machine-chest-press', 'Machine Chest Press', 'chest', ['front_delts', 'triceps'], 'Machine', 120),
  ex('cable-fly', 'Cable Fly', 'chest', ['front_delts'], 'Cable', 75),
  ex('pec-deck', 'Pec Deck', 'chest', ['front_delts'], 'Machine', 75),
  ex('push-up', 'Push-Up', 'chest', ['front_delts', 'triceps', 'abs'], 'Bodyweight', 75, 0.64),
  ex('chest-dip', 'Chest Dip', 'chest', ['triceps', 'front_delts'], 'Bodyweight', 120, 1),
  // Shoulders
  ex('overhead-press', 'Overhead Press', 'front_delts', ['side_delts', 'triceps', 'traps'], 'Barbell', 150),
  ex('db-shoulder-press', 'Dumbbell Shoulder Press', 'front_delts', ['side_delts', 'triceps'], 'Dumbbell', 120),
  ex('machine-shoulder-press', 'Machine Shoulder Press', 'front_delts', ['side_delts', 'triceps'], 'Machine', 120),
  ex('lateral-raise', 'Lateral Raise', 'side_delts', ['front_delts', 'traps'], 'Dumbbell', 60),
  ex('cable-lateral-raise', 'Cable Lateral Raise', 'side_delts', ['front_delts'], 'Cable', 60),
  ex('rear-delt-fly', 'Rear Delt Fly', 'rear_delts', ['upper_back'], 'Dumbbell', 60),
  ex('face-pull', 'Face Pull', 'rear_delts', ['upper_back', 'traps'], 'Cable', 60),
  // Back
  ex('deadlift', 'Deadlift', 'lower_back', ['glutes', 'hamstrings', 'traps', 'lats', 'forearms'], 'Barbell', 180),
  ex('barbell-row', 'Barbell Row', 'upper_back', ['lats', 'biceps', 'rear_delts', 'lower_back'], 'Barbell', 120),
  ex('db-row', 'Single-Arm Dumbbell Row', 'lats', ['upper_back', 'biceps', 'rear_delts'], 'Dumbbell', 90),
  ex('seated-cable-row', 'Seated Cable Row', 'upper_back', ['lats', 'biceps', 'rear_delts'], 'Cable', 90),
  ex('chest-supported-row', 'Chest-Supported Row', 'upper_back', ['lats', 'rear_delts', 'biceps'], 'Machine', 90),
  ex('lat-pulldown', 'Lat Pulldown', 'lats', ['biceps', 'upper_back'], 'Cable', 90),
  ex('pull-up', 'Pull-Up', 'lats', ['biceps', 'upper_back', 'forearms'], 'Bodyweight', 150, 1),
  ex('chin-up', 'Chin-Up', 'lats', ['biceps', 'upper_back'], 'Bodyweight', 150, 1),
  ex('straight-arm-pulldown', 'Straight-Arm Pulldown', 'lats', ['triceps', 'abs'], 'Cable', 75),
  ex('barbell-shrug', 'Barbell Shrug', 'traps', ['forearms'], 'Barbell', 75),
  ex('back-extension', 'Back Extension', 'lower_back', ['glutes', 'hamstrings'], 'Bodyweight', 75, 0.5),
  // Arms
  ex('barbell-curl', 'Barbell Curl', 'biceps', ['forearms'], 'Barbell', 75),
  ex('db-curl', 'Dumbbell Curl', 'biceps', ['forearms'], 'Dumbbell', 60),
  ex('hammer-curl', 'Hammer Curl', 'biceps', ['forearms'], 'Dumbbell', 60),
  ex('cable-curl', 'Cable Curl', 'biceps', ['forearms'], 'Cable', 60),
  ex('triceps-pushdown', 'Triceps Pushdown', 'triceps', [], 'Cable', 60),
  ex('overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', [], 'Cable', 60),
  ex('skull-crusher', 'Skull Crusher', 'triceps', [], 'Barbell', 75),
  ex('close-grip-bench', 'Close-Grip Bench Press', 'triceps', ['chest', 'front_delts'], 'Barbell', 120),
  ex('wrist-curl', 'Wrist Curl', 'forearms', [], 'Dumbbell', 60),
  // Legs
  ex('back-squat', 'Back Squat', 'quads', ['glutes', 'adductors', 'lower_back'], 'Barbell', 180),
  ex('front-squat', 'Front Squat', 'quads', ['glutes', 'abs', 'upper_back'], 'Barbell', 180),
  ex('goblet-squat', 'Goblet Squat', 'quads', ['glutes', 'adductors', 'abs'], 'Kettlebell', 90),
  ex('leg-press', 'Leg Press', 'quads', ['glutes', 'adductors'], 'Machine', 120),
  ex('leg-extension', 'Leg Extension', 'quads', [], 'Machine', 75),
  ex('bulgarian-split-squat', 'Bulgarian Split Squat', 'quads', ['glutes', 'adductors'], 'Dumbbell', 90),
  ex('walking-lunge', 'Walking Lunge', 'quads', ['glutes', 'hamstrings', 'adductors'], 'Dumbbell', 90),
  ex('romanian-deadlift', 'Romanian Deadlift', 'hamstrings', ['glutes', 'lower_back', 'forearms'], 'Barbell', 150),
  ex('seated-leg-curl', 'Seated Leg Curl', 'hamstrings', ['calves'], 'Machine', 75),
  ex('lying-leg-curl', 'Lying Leg Curl', 'hamstrings', ['calves'], 'Machine', 75),
  ex('hip-thrust', 'Hip Thrust', 'glutes', ['hamstrings', 'quads'], 'Barbell', 120),
  ex('kettlebell-swing', 'Kettlebell Swing', 'glutes', ['hamstrings', 'lower_back', 'forearms'], 'Kettlebell', 75),
  ex('hip-adduction', 'Hip Adduction', 'adductors', [], 'Machine', 60),
  ex('standing-calf-raise', 'Standing Calf Raise', 'calves', [], 'Machine', 60),
  ex('seated-calf-raise', 'Seated Calf Raise', 'calves', [], 'Machine', 60),
  // Core
  ex('hanging-leg-raise', 'Hanging Leg Raise', 'abs', ['obliques', 'forearms'], 'Bodyweight', 60, 0.4),
  ex('cable-crunch', 'Cable Crunch', 'abs', ['obliques'], 'Cable', 60),
  ex('ab-wheel', 'Ab Wheel Rollout', 'abs', ['lats', 'obliques'], 'Other', 60, 0.5),
  ex('russian-twist', 'Russian Twist', 'obliques', ['abs'], 'Other', 60),
  ex('cable-woodchop', 'Cable Woodchop', 'obliques', ['abs', 'side_delts'], 'Cable', 60),

  // Calisthenics: push
  ex('incline-push-up', 'Incline Push-Up', 'chest', ['front_delts', 'triceps'], 'Bodyweight', 60, 0.45),
  ex('knee-push-up', 'Knee Push-Up', 'chest', ['front_delts', 'triceps'], 'Bodyweight', 60, 0.5),
  ex('wide-push-up', 'Wide Push-Up', 'chest', ['front_delts', 'triceps'], 'Bodyweight', 75, 0.64),
  ex('decline-push-up', 'Decline Push-Up', 'chest', ['front_delts', 'triceps'], 'Bodyweight', 75, 0.72),
  ex('archer-push-up', 'Archer Push-Up', 'chest', ['front_delts', 'triceps', 'obliques'], 'Bodyweight', 90, 0.7),
  ex('diamond-push-up', 'Diamond Push-Up', 'triceps', ['chest', 'front_delts'], 'Bodyweight', 75, 0.64),
  ex('bench-dip', 'Bench Dip', 'triceps', ['chest', 'front_delts'], 'Bodyweight', 75, 0.5),
  ex('triceps-dip', 'Triceps Dip', 'triceps', ['chest', 'front_delts'], 'Bodyweight', 120, 1),
  ex('pike-push-up', 'Pike Push-Up', 'front_delts', ['triceps', 'side_delts'], 'Bodyweight', 90, 0.6),
  ex('handstand-push-up', 'Handstand Push-Up', 'front_delts', ['triceps', 'side_delts', 'traps'], 'Bodyweight', 150, 0.95),
  // Calisthenics: pull
  ex('inverted-row', 'Inverted Row', 'upper_back', ['lats', 'biceps', 'rear_delts'], 'Bodyweight', 90, 0.6),
  ex('scapular-pull-up', 'Scapular Pull-Up', 'upper_back', ['lats', 'traps', 'forearms'], 'Bodyweight', 60, 0.3),
  ex('negative-pull-up', 'Negative Pull-Up', 'lats', ['biceps', 'upper_back', 'forearms'], 'Bodyweight', 120, 1),
  ex('neutral-grip-pull-up', 'Neutral-Grip Pull-Up', 'lats', ['biceps', 'upper_back', 'forearms'], 'Bodyweight', 150, 1),
  ex('wide-grip-pull-up', 'Wide-Grip Pull-Up', 'lats', ['upper_back', 'biceps', 'forearms'], 'Bodyweight', 150, 1),
  ex('muscle-up', 'Muscle-Up', 'lats', ['chest', 'triceps', 'biceps', 'upper_back'], 'Bodyweight', 180, 1),
  // Calisthenics: legs
  ex('bodyweight-squat', 'Bodyweight Squat', 'quads', ['glutes', 'adductors'], 'Bodyweight', 60, 0.7),
  ex('jump-squat', 'Jump Squat', 'quads', ['glutes', 'calves'], 'Bodyweight', 75, 0.7),
  ex('pistol-squat', 'Pistol Squat', 'quads', ['glutes', 'adductors'], 'Bodyweight', 90, 0.85),
  ex('bodyweight-lunge', 'Bodyweight Lunge', 'quads', ['glutes', 'hamstrings', 'adductors'], 'Bodyweight', 60, 0.7),
  ex('step-up', 'Step-Up', 'quads', ['glutes', 'hamstrings'], 'Bodyweight', 60, 0.8),
  ex('glute-bridge', 'Glute Bridge', 'glutes', ['hamstrings'], 'Bodyweight', 60, 0.5),
  ex('single-leg-glute-bridge', 'Single-Leg Glute Bridge', 'glutes', ['hamstrings', 'abs'], 'Bodyweight', 60, 0.5),
  ex('nordic-curl', 'Nordic Curl', 'hamstrings', ['glutes', 'calves'], 'Bodyweight', 120, 0.6),
  ex('bodyweight-calf-raise', 'Bodyweight Calf Raise', 'calves', [], 'Bodyweight', 45, 0.9),
  // Calisthenics: core and full body
  ex('crunch', 'Crunch', 'abs', ['obliques'], 'Bodyweight', 45, 0.25),
  ex('sit-up', 'Sit-Up', 'abs', ['obliques'], 'Bodyweight', 45, 0.35),
  ex('bicycle-crunch', 'Bicycle Crunch', 'obliques', ['abs'], 'Bodyweight', 45, 0.25),
  ex('lying-leg-raise', 'Lying Leg Raise', 'abs', ['obliques'], 'Bodyweight', 60, 0.3),
  ex('hanging-knee-raise', 'Hanging Knee Raise', 'abs', ['obliques', 'forearms'], 'Bodyweight', 60, 0.3),
  ex('toes-to-bar', 'Toes-to-Bar', 'abs', ['obliques', 'lats', 'forearms'], 'Bodyweight', 90, 0.45),
  ex('v-up', 'V-Up', 'abs', ['obliques'], 'Bodyweight', 60, 0.4),
  ex('dead-bug', 'Dead Bug', 'abs', ['obliques'], 'Bodyweight', 45, 0.2),
  ex('mountain-climber', 'Mountain Climber', 'abs', ['obliques', 'front_delts', 'quads'], 'Bodyweight', 45, 0.2),
  ex('superman', 'Superman', 'lower_back', ['glutes', 'upper_back'], 'Bodyweight', 45, 0.3),
  ex('burpee', 'Burpee', 'quads', ['chest', 'front_delts', 'triceps', 'abs'], 'Bodyweight', 90, 0.65),

  // Timed holds
  hold('plank', 'Plank', 'abs', ['obliques', 'front_delts'], 'Bodyweight', 60, 0.5),
  hold('side-plank', 'Side Plank', 'obliques', ['abs', 'side_delts'], 'Bodyweight', 45, 0.5),
  hold('reverse-plank', 'Reverse Plank', 'glutes', ['lower_back', 'hamstrings', 'rear_delts'], 'Bodyweight', 60, 0.5),
  hold('copenhagen-plank', 'Copenhagen Plank', 'adductors', ['obliques', 'abs'], 'Bodyweight', 60, 0.5),
  hold('hollow-hold', 'Hollow Body Hold', 'abs', ['obliques', 'quads'], 'Bodyweight', 60, 0.35),
  hold('boat-hold', 'Boat Hold', 'abs', ['obliques', 'quads'], 'Bodyweight', 60, 0.35),
  hold('superman-hold', 'Superman Hold', 'lower_back', ['glutes', 'upper_back'], 'Bodyweight', 45, 0.3),
  hold('l-sit', 'L-Sit', 'abs', ['quads', 'triceps', 'lats'], 'Bodyweight', 90, 0.8),
  hold('wall-sit', 'Wall Sit', 'quads', ['glutes', 'adductors'], 'Bodyweight', 60, 0.6),
  hold('squat-hold', 'Squat Hold', 'quads', ['glutes', 'adductors'], 'Bodyweight', 60, 0.6),
  hold('glute-bridge-hold', 'Glute Bridge Hold', 'glutes', ['hamstrings', 'lower_back'], 'Bodyweight', 45, 0.5),
  hold('dead-hang', 'Dead Hang', 'forearms', ['lats', 'upper_back'], 'Bodyweight', 60, 0.8),
  hold('chin-up-hold', 'Chin-Up Hold', 'lats', ['biceps', 'upper_back', 'forearms'], 'Bodyweight', 90, 1),
  hold('push-up-hold', 'Push-Up Hold (bottom)', 'chest', ['triceps', 'front_delts', 'abs'], 'Bodyweight', 60, 0.64),
  hold('handstand-hold', 'Handstand Hold', 'front_delts', ['traps', 'triceps', 'side_delts'], 'Bodyweight', 90, 0.95),
  hold('tuck-planche', 'Tuck Planche', 'front_delts', ['chest', 'triceps', 'abs'], 'Bodyweight', 120, 1),
  hold('front-lever-hold', 'Front Lever Hold', 'lats', ['upper_back', 'abs', 'rear_delts'], 'Bodyweight', 120, 1),
];

const LIBRARY = new Map(EXERCISES.map((e) => [e.id, e]));

/** Look up any exercise (built-in or custom). Never returns undefined. */
export function getExercise(state, id) {
  return LIBRARY.get(id)
    || state.exercises.find((e) => e.id === id)
    || { id, name: 'Deleted exercise', primary: 'chest', secondary: [], equipment: 'Other', rest: 90, bw: 0, timed: false, missing: true };
}

export const allExercises = (state) =>
  [...EXERCISES, ...state.exercises].sort((a, b) => a.name.localeCompare(b.name));

/** The rest duration configured for an exercise: your override, else its default. */
export const restFor = (state, id) => state.exerciseRest[id] ?? getExercise(state, id).rest;

export const uid = () =>
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);

export const newSet = (over = {}) =>
  ({ type: 'N', weight: null, reps: null, rpe: null, done: false, ...over });

/* ------------------------------------------------------------------ */
/* Starter routines + sample history                                   */
/* ------------------------------------------------------------------ */

const sets = (count, reps, weight) => Array.from({ length: count }, () => newSet({ reps, weight }));
const block = (exerciseId, setList, note = '') =>
  ({ exerciseId, rest: LIBRARY.get(exerciseId).rest, note, sets: setList });

function starterFolders() {
  return [
    { id: 'folder-full-body', name: 'Full Body', collapsed: false },
    { id: 'folder-upper-lower', name: 'Upper / Lower', collapsed: false },
  ];
}

function starterRoutines() {
  return [
    {
      id: 'routine-full-a', name: 'Full Body A', folderId: 'folder-full-body',
      exercises: [
        block('back-squat', [newSet({ type: 'W', weight: 30, reps: 8 }), ...sets(3, 8, 50)]),
        block('bench-press', [newSet({ type: 'W', weight: 20, reps: 10 }), ...sets(3, 8, 40)]),
        block('seated-cable-row', sets(3, 10, 40)),
        block('lateral-raise', sets(2, 12, 6)),
        block('cable-crunch', sets(2, 12, 25)),
      ],
    },
    {
      id: 'routine-full-b', name: 'Full Body B', folderId: 'folder-full-body',
      exercises: [
        block('romanian-deadlift', [newSet({ type: 'W', weight: 30, reps: 8 }), ...sets(3, 8, 50)]),
        block('db-shoulder-press', sets(3, 10, 14)),
        block('lat-pulldown', sets(3, 10, 40)),
        block('leg-press', sets(3, 12, 90)),
        block('db-curl', sets(2, 12, 9)),
        block('triceps-pushdown', sets(2, 12, 18)),
      ],
    },
    {
      id: 'routine-upper', name: 'Upper Body', folderId: 'folder-upper-lower',
      exercises: [
        block('incline-db-press', sets(3, 10, 16)),
        block('pull-up', sets(3, 6, 0)),
        block('machine-shoulder-press', sets(2, 10, 25)),
        block('chest-supported-row', sets(3, 10, 35)),
        block('face-pull', sets(2, 15, 15)),
        block('hammer-curl', [...sets(2, 12, 10), newSet({ type: 'D', weight: 7, reps: 12 })]),
      ],
    },
  ];
}

/** Ten demo workouts across the last five weeks. Flagged `sample` so they can be cleared in one tap. */
function sampleWorkouts(now = Date.now()) {
  const plan = [
    [33, 'full-a', 0], [30, 'full-b', 0], [26, 'full-a', 1], [23, 'full-b', 1], [19, 'full-a', 2],
    [16, 'upper', 0], [12, 'full-b', 2], [9, 'full-a', 3], [5, 'full-b', 3], [2, 'full-a', 4],
  ];
  const step = {
    'back-squat': 2.5, 'bench-press': 2.5, 'seated-cable-row': 2.5, 'romanian-deadlift': 5,
    'lat-pulldown': 2.5, 'leg-press': 10, 'db-shoulder-press': 1,
  };
  const templates = Object.fromEntries(starterRoutines().map((r) => [r.id, r]));
  const base = new Date(now);
  base.setHours(10, 0, 0, 0);
  return plan.map(([daysAgo, key, level], i) => {
    const r = templates['routine-' + key];
    const start = base.getTime() - daysAgo * DAY + (i % 3) * 25 * 60000;
    return {
      id: 'sample-' + (i + 1), name: r.name, routineId: r.id, sample: true,
      start, end: start + (52 + ((i * 7) % 17)) * 60000,
      exercises: r.exercises.map((e) => ({
        exerciseId: e.exerciseId, rest: e.rest, note: '',
        sets: e.sets.map((s, si) => ({
          ...s,
          weight: s.type === 'W' || !step[e.exerciseId] ? s.weight : s.weight + step[e.exerciseId] * level,
          // Exercises without a weight step progress by reps instead; the last set is a little harder.
          reps: s.reps + (step[e.exerciseId] || s.type === 'W' ? 0 : Math.min(level, 3)) - (si === e.sets.length - 1 && level % 2 ? 1 : 0),
          rpe: s.type === 'W' ? null : Math.min(9, 7 + si * 0.5),
          done: true,
        })),
      })),
    };
  });
}

export function createDefaultState() {
  return {
    version: SCHEMA_VERSION,
    settings: {
      unit: 'kg', bodyweight: 70,
      autoRest: true, sound: true, vibrate: true, keepAwake: true,
    },
    exercises: [],      // custom exercises
    exerciseRest: {},   // { exerciseId: seconds } overrides
    folders: starterFolders(),
    routines: starterRoutines(),
    workouts: sampleWorkouts(),
    active: null,       // workout in progress
    timer: null,        // { endsAt, total, exerciseId }
  };
}

/* ------------------------------------------------------------------ */
/* Validation — every load and import goes through here, so a damaged   */
/* or hand-edited backup can't crash the app.                           */
/* ------------------------------------------------------------------ */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const validId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && v !== '__proto__';
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
function num(v, min, max, fallback = null) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function cleanSet(s) {
  s = isObj(s) ? s : {};
  return {
    type: Object.hasOwn(SET_TYPES, s.type) ? s.type : 'N',
    weight: num(s.weight, 0, 5000),
    reps: num(s.reps, 0, 3600), // seconds for timed holds
    rpe: num(s.rpe, 6, 10),
    done: s.done === true,
  };
}

function cleanBlocks(list, forceDone) {
  return arr(list).filter((e) => isObj(e) && validId(e.exerciseId)).map((e) => ({
    exerciseId: e.exerciseId,
    rest: num(e.rest, 0, 1800, 90),
    note: text(e.note, 1000),
    sets: arr(e.sets).map((s) => (forceDone ? { ...cleanSet(s), done: true } : cleanSet(s))),
  }));
}

function cleanWorkout(w, finished) {
  if (!isObj(w)) return null;
  const start = num(w.start, 0, 8e15);
  if (start === null) return null;
  const out = {
    id: validId(w.id) ? w.id : uid(),
    name: text(w.name, 80) || 'Workout',
    routineId: validId(w.routineId) ? w.routineId : null,
    start,
    exercises: cleanBlocks(w.exercises, finished),
  };
  if (finished) {
    out.end = Math.max(start, num(w.end, 0, 8e15, start));
    out.sample = w.sample === true;
  }
  return out;
}

function uniqueById(list) {
  const seen = new Set();
  return list.filter((x) => x && !seen.has(x.id) && seen.add(x.id));
}

export function normalizeState(raw) {
  const d = createDefaultState();
  if (!isObj(raw)) return d;
  const s = isObj(raw.settings) ? raw.settings : {};

  const folders = uniqueById(arr(raw.folders).filter((f) => isObj(f) && validId(f.id))
    .map((f) => ({ id: f.id, name: text(f.name, 60) || 'Folder', collapsed: f.collapsed === true })));
  const folderIds = new Set(folders.map((f) => f.id));

  const exerciseRest = {};
  if (isObj(raw.exerciseRest)) {
    for (const [id, sec] of Object.entries(raw.exerciseRest)) {
      const n = num(sec, 0, 1800);
      if (validId(id) && n !== null) exerciseRest[id] = n;
    }
  }

  const timer = isObj(raw.timer) && num(raw.timer.endsAt, 0, 8e15) !== null
    ? {
      endsAt: num(raw.timer.endsAt, 0, 8e15),
      total: num(raw.timer.total, 1, 7200, 90),
      exerciseId: validId(raw.timer.exerciseId) ? raw.timer.exerciseId : null,
    }
    : null;

  return {
    version: SCHEMA_VERSION,
    settings: {
      unit: s.unit === 'lbs' ? 'lbs' : 'kg',
      bodyweight: num(s.bodyweight, 20, 400, d.settings.bodyweight),
      autoRest: bool(s.autoRest, true),
      sound: bool(s.sound, true),
      vibrate: bool(s.vibrate, true),
      keepAwake: bool(s.keepAwake, true),
    },
    exercises: uniqueById(arr(raw.exercises)
      .filter((e) => isObj(e) && validId(e.id) && !LIBRARY.has(e.id) && Object.hasOwn(MUSCLES, e.primary))
      .map((e) => ({
        id: e.id,
        name: text(e.name, 80) || 'Custom exercise',
        primary: e.primary,
        secondary: [...new Set(arr(e.secondary))].filter((m) => typeof m === 'string' && Object.hasOwn(MUSCLES, m) && m !== e.primary),
        equipment: EQUIPMENT.includes(e.equipment) ? e.equipment : 'Other',
        rest: num(e.rest, 0, 1800, 90),
        bw: num(e.bw, 0, 1, 0),
        timed: e.timed === true,
        custom: true,
      }))),
    exerciseRest,
    folders,
    routines: uniqueById(arr(raw.routines).filter((r) => isObj(r) && validId(r.id)).map((r) => ({
      id: r.id,
      name: text(r.name, 80) || 'Routine',
      folderId: folderIds.has(r.folderId) ? r.folderId : null,
      exercises: cleanBlocks(r.exercises).map((b) => ({ ...b, sets: b.sets.map((x) => ({ ...x, done: false })) })),
    }))),
    workouts: uniqueById(arr(raw.workouts).map((w) => cleanWorkout(w, true)))
      .filter((w) => w.exercises.length)
      .sort((a, b) => b.start - a.start),
    active: raw.active ? cleanWorkout(raw.active, false) : null,
    timer,
  };
}

/* ------------------------------------------------------------------ */
/* localStorage                                                        */
/* ------------------------------------------------------------------ */

export function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (err) {
    console.error('Could not read saved data', err);
    // Keep the unreadable copy instead of overwriting it with the starter data.
    try { if (raw) localStorage.setItem(STORAGE_KEY + '_unreadable', raw); } catch { /* storage unavailable */ }
  }
  return normalizeState(createDefaultState());
}

/** Returns false when the browser refuses the write (storage full or blocked). */
export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.error('Could not save data', err);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* JSON export / import                                                */
/* ------------------------------------------------------------------ */

export function exportJSON(state) {
  const { active, timer, ...rest } = state;
  return JSON.stringify({ app: STORAGE_KEY, exportedAt: new Date().toISOString(), ...rest }, null, 2);
}

/** Saves a backup file. Uses the share sheet on phones that support it, else a download. */
export async function downloadBackup(state) {
  const d = new Date();
  const stamp = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const name = `liftlog-backup-${stamp}.json`;
  const json = exportJSON(state);
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare) {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (err) {
        if (err.name === 'AbortError') return false; // closed the share sheet
      }
    }
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** Parses a backup. Throws an Error with a readable message when the file isn't usable. */
export function importJSON(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('That file isn’t valid JSON.');
  }
  if (!isObj(raw) || !Array.isArray(raw.workouts) || !Array.isArray(raw.routines)) {
    throw new Error('That file isn’t a LiftLog backup.');
  }
  return normalizeState({ ...raw, active: null, timer: null });
}
