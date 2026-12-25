/* muscleMap3d.js — standalone 3D muscle map (Three.js + OrbitControls).
 *
 *   const map = new MuscleMap3D(container, { onSelect: (muscle) => {} });
 *   map.setData({ chest: { level: 'primary', intensity: 1 }, triceps: { level: 'secondary' } });
 *   map.setView('back');
 *   map.dispose();
 *
 * The body is generated in code, so there is no model file to download. It is described as a set of
 * blended ellipsoids and cones (a signed distance field), turned into one smooth surface, and then
 * split into a separate mesh per muscle so each can be coloured on its own. */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const COLORS = { primary: '#3B82F6', secondary: '#38BDF8', inactive: '#1E293B' };

/* ------------------------------------------------------------------ */
/* Body description. Metres, y up, facing +z. Only the +x half is       */
/* listed; it is mirrored.                                             */
/* ------------------------------------------------------------------ */

const { hypot, abs, min, max, sin, cos, sqrt, floor, ceil } = Math;
const PRIMS = [];

/** Ellipsoid: centre, radii, rotation about z then x (radians), blend radius, squareness (2 = round). */
function ell(muscle, [cx, cy, cz], [rx, ry, rz], rotZ = 0, rotX = 0, k = 0.018, n = 2) {
  const cZ = cos(rotZ), sZ = sin(rotZ), cX = cos(rotX), sX = sin(rotX);
  const ix = 1 / rx, iy = 1 / ry, iz = 1 / rz;
  const R = max(rx, ry, rz);
  PRIMS.push({
    muscle, k,
    lo: [cx - R, cy - R, cz - R], hi: [cx + R, cy + R, cz + R], // the blend margin covers squarer shapes
    d(x, y, z) {
      x -= cx; y -= cy; z -= cz;
      const a = x * cZ + y * sZ, b0 = -x * sZ + y * cZ;
      const b = b0 * cX + z * sX, c = -b0 * sX + z * cX;
      const u = a * ix, v = b * iy, w = c * iz;
      if (n !== 2) {
        const U = abs(u) ** (n - 1), V = abs(v) ** (n - 1), Q = abs(w) ** (n - 1);
        const s = (U * abs(u) + V * abs(v) + Q * abs(w)) ** (1 / n);
        const slope = hypot(U * ix, V * iy, Q * iz) / (s ** (n - 1) || 1);
        return slope > 1e-9 ? (s - 1) / slope : -min(rx, ry, rz);
      }
      const k0 = hypot(u, v, w);
      const k1 = hypot(u * ix, v * iy, w * iz);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -min(rx, ry, rz);
    },
  });
}

/** Tapered limb between two points. */
function cone(muscle, a, b, r1, r2, k = 0.03) {
  const [ax, ay, az] = a;
  const bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az;
  const len2 = bx * bx + by * by + bz * bz;
  const R = max(r1, r2);
  PRIMS.push({
    muscle, k,
    lo: a.map((v, i) => min(v, b[i]) - R), hi: a.map((v, i) => max(v, b[i]) + R),
    d(x, y, z) {
      const px = x - ax, py = y - ay, pz = z - az;
      const t = min(1, max(0, (px * bx + py * by + pz * bz) / len2));
      return hypot(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t);
    },
  });
}

/* --- frame ---------------------------------------------------------- */
ell(null, [0, 1.715, 0.004], [0.074, 0.098, 0.092], 0, 0, 0.02);            // skull
ell(null, [0, 1.652, 0.03], [0.058, 0.066, 0.06], 0, 0, 0.03);              // jaw
cone(null, [0, 1.46, -0.022], [0, 1.63, 0.0], 0.058, 0.05, 0.03);           // neck
ell(null, [0, 1.29, -0.004], [0.15, 0.2, 0.094], 0, 0, 0.04);               // ribcage
ell(null, [0, 1.08, 0], [0.112, 0.17, 0.078], 0, 0, 0.05);                  // waist
ell(null, [0, 0.95, -0.004], [0.142, 0.09, 0.09], 0, 0, 0.05);              // pelvis
cone(null, [0.03, 1.452, -0.01], [0.175, 1.418, -0.006], 0.032, 0.04, 0.04); // collarbone
cone(null, [0.192, 1.41, -0.004], [0.262, 1.14, -0.006], 0.042, 0.034, 0.03); // upper arm
cone(null, [0.262, 1.14, -0.006], [0.318, 0.9, 0.034], 0.034, 0.021, 0.02);  // forearm
ell(null, [0.334, 0.835, 0.046], [0.019, 0.052, 0.034], 0.2, -0.12, 0.022); // palm
cone(null, [0.343, 0.80, 0.062], [0.348, 0.728, 0.07], 0.0105, 0.008, 0.008); // fingers
cone(null, [0.345, 0.795, 0.046], [0.352, 0.715, 0.052], 0.011, 0.008, 0.008);
cone(null, [0.344, 0.795, 0.03], [0.35, 0.728, 0.034], 0.0105, 0.008, 0.008);
cone(null, [0.324, 0.85, 0.07], [0.318, 0.786, 0.092], 0.012, 0.0085, 0.014); // thumb
cone(null, [0.088, 0.92, 0], [0.102, 0.51, 0.004], 0.072, 0.046, 0.03);     // thigh
ell(null, [0.102, 0.505, 0.02], [0.041, 0.05, 0.036], 0, 0, 0.025);         // knee
cone(null, [0.103, 0.48, 0.002], [0.108, 0.09, -0.016], 0.043, 0.026, 0.02); // shin
ell(null, [0.108, 0.045, -0.03], [0.031, 0.044, 0.038], 0, 0, 0.02);        // heel
ell(null, [0.118, 0.03, 0.055], [0.041, 0.032, 0.098], 0, 0.1, 0.03);       // foot

/* --- muscles -------------------------------------------------------- */
ell('chest', [0.086, 1.345, 0.046], [0.09, 0.066, 0.05], 0.14, 0.12, 0.02, 2.8);
ell('front_delts', [0.186, 1.39, 0.026], [0.042, 0.076, 0.04], 0.26, 0.12);
ell('side_delts', [0.216, 1.385, -0.006], [0.034, 0.08, 0.036], 0.24);
ell('rear_delts', [0.182, 1.39, -0.036], [0.046, 0.07, 0.038], 0.3, -0.1);
ell('biceps', [0.229, 1.262, 0.022], [0.034, 0.088, 0.034], 0.25);
ell('triceps', [0.234, 1.27, -0.032], [0.037, 0.1, 0.035], 0.25);
ell('forearms', [0.283, 1.065, 0.024], [0.032, 0.098, 0.03], 0.24, -0.1);
ell('forearms', [0.288, 1.075, -0.002], [0.032, 0.09, 0.03], 0.24, -0.1);
cone('traps', [0.03, 1.55, -0.03], [0.142, 1.448, -0.022], 0.028, 0.026, 0.02);
ell('traps', [0.036, 1.37, -0.082], [0.044, 0.13, 0.028], -0.12);
ell('upper_back', [0.106, 1.355, -0.066], [0.08, 0.062, 0.042], 0.15, 0, 0.018, 2.5);
ell('lats', [0.092, 1.215, -0.042], [0.078, 0.15, 0.056], -0.2, 0, 0.026, 2.4);
ell('lower_back', [0.032, 1.085, -0.064], [0.034, 0.12, 0.03]);
ell('abs', [0.035, 1.232, 0.078], [0.036, 0.036, 0.026], 0, 0, 0.008);
ell('abs', [0.034, 1.168, 0.077], [0.035, 0.035, 0.025], 0, 0, 0.008);
ell('abs', [0.033, 1.104, 0.074], [0.034, 0.034, 0.024], 0, 0, 0.008);
ell('abs', [0.03, 1.005, 0.072], [0.034, 0.078, 0.026], 0.08, 0, 0.01);
ell('obliques', [0.09, 1.1, 0.02], [0.042, 0.125, 0.062], 0.04, 0, 0.026);
ell('glutes', [0.075, 0.935, -0.062], [0.076, 0.084, 0.064], 0, 0, 0.014);
ell('quads', [0.094, 0.735, 0.042], [0.042, 0.18, 0.04], 0.03);
ell('quads', [0.136, 0.725, 0.014], [0.037, 0.185, 0.048], 0.02);
ell('quads', [0.072, 0.605, 0.032], [0.031, 0.072, 0.034], -0.1);
ell('adductors', [0.046, 0.79, 0.004], [0.035, 0.125, 0.048], 0.1);
ell('hamstrings', [0.074, 0.69, -0.044], [0.035, 0.17, 0.035], 0.02);
ell('hamstrings', [0.122, 0.69, -0.042], [0.036, 0.17, 0.036], 0.0);
ell('calves', [0.09, 0.35, -0.03], [0.032, 0.13, 0.038], 0.03, 0, 0.026);
ell('calves', [0.121, 0.36, -0.028], [0.031, 0.122, 0.036], -0.03, 0, 0.026);

const MUSCLE_PRIMS = PRIMS.filter((p) => p.muscle);

/* ------------------------------------------------------------------ */
/* Surface generation (runs once, then shared by every map)            */
/* ------------------------------------------------------------------ */

const STEP = 0.0092;
const FAR = 0.2;

function smin(a, b, k) {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
}

function buildSurface() {
  const NX = ceil(0.4 / STEP);                 // cells from the midline outwards
  const y0 = -0.03, NY = ceil((1.84 - y0) / STEP);
  const z0 = -0.17, NZ = ceil((0.19 - z0) / STEP);
  const sx = NX + 1, sy = NY + 1, sz = NZ + 1;
  const field = new Float32Array(sx * sy * sz).fill(FAR);

  // Blend each shape into the grid, touching only the cells near it.
  for (const p of PRIMS) {
    const m = p.k + STEP * 2;
    const i0 = max(0, floor((p.lo[0] - m) / STEP)), i1 = min(NX, ceil((p.hi[0] + m) / STEP));
    const j0 = max(0, floor((p.lo[1] - m - y0) / STEP)), j1 = min(NY, ceil((p.hi[1] + m - y0) / STEP));
    const l0 = max(0, floor((p.lo[2] - m - z0) / STEP)), l1 = min(NZ, ceil((p.hi[2] + m - z0) / STEP));
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * STEP;
      for (let l = l0; l <= l1; l++) {
        const z = z0 + l * STEP;
        let n = sx * (l + sz * j) + i0;
        for (let i = i0; i <= i1; i++, n++) field[n] = smin(field[n], p.d(i * STEP, y, z), p.k);
      }
    }
  }
  const at = (i, j, l) => field[abs(i) + sx * (l + sz * j)]; // mirrored in x

  // Surface nets: one vertex per cell the surface passes through.
  const W = NX * 2;
  const cell = new Int32Array(W * NY * NZ).fill(-1);
  const cellIndex = (i, j, l) => i + NX + W * (l + NZ * j);
  const pos = [];
  const corner = new Float32Array(8);
  for (let j = 0; j < NY; j++) for (let l = 0; l < NZ; l++) for (let i = -NX; i < NX; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) {
      corner[c] = at(i + (c & 1), j + ((c >> 1) & 1), l + (c >> 2));
      if (corner[c] < 0) inside++;
    }
    if (inside === 0 || inside === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = 0; c < 8; c++) for (let axis = 1; axis < 8; axis <<= 1) {
      if (c & axis) continue;
      const a = corner[c], b = corner[c | axis];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b);
      x += (c & 1) + (axis === 1 ? t : 0);
      y += ((c >> 1) & 1) + (axis === 2 ? t : 0);
      z += (c >> 2) + (axis === 4 ? t : 0);
      n++;
    }
    cell[cellIndex(i, j, l)] = pos.length / 3;
    pos.push((i + x / n) * STEP, y0 + (j + y / n) * STEP, z0 + (l + z / n) * STEP);
  }

  // One quad per grid edge that crosses the surface.
  const index = [];
  const quad = (a, b, c, d, flip) => {
    if (min(a, b, c, d) < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let j = 1; j < NY; j++) for (let l = 1; l < NZ; l++) for (let i = 1 - NX; i < NX; i++) {
    const s = at(i, j, l) < 0;
    if (s !== at(i + 1, j, l) < 0) {
      quad(cell[cellIndex(i, j - 1, l - 1)], cell[cellIndex(i, j, l - 1)], cell[cellIndex(i, j, l)], cell[cellIndex(i, j - 1, l)], !s);
    }
    if (s !== at(i, j + 1, l) < 0) {
      quad(cell[cellIndex(i - 1, j, l - 1)], cell[cellIndex(i - 1, j, l)], cell[cellIndex(i, j, l)], cell[cellIndex(i, j, l - 1)], !s);
    }
    if (s !== at(i, j, l + 1) < 0) {
      quad(cell[cellIndex(i - 1, j - 1, l)], cell[cellIndex(i, j - 1, l)], cell[cellIndex(i, j, l)], cell[cellIndex(i - 1, j, l)], !s);
    }
  }

  // Decide which muscle each vertex belongs to, and shade the grooves between muscles.
  const count = pos.length / 3;
  const owner = new Array(count);
  const shade = new Float32Array(count * 3);
  const EDGE = 0.0075;
  for (let v = 0; v < count; v++) {
    const x = abs(pos[v * 3]), y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let d1 = 1, d2 = 1, best = null, second = null;
    for (const p of MUSCLE_PRIMS) {
      if (x < p.lo[0] - 0.03 || x > p.hi[0] + 0.03 || y < p.lo[1] - 0.03 || y > p.hi[1] + 0.03 || z < p.lo[2] - 0.03 || z > p.hi[2] + 0.03) continue;
      const d = p.d(x, y, z);
      if (d < d1) { d2 = d1; second = best; d1 = d; best = p; } else if (d < d2) { d2 = d; second = p; }
    }
    owner[v] = d1 < EDGE ? best.muscle : 'body';
    const gap = min(d2 - d1, abs(EDGE - d1) * 1.6);
    const g = min(1, max(0, gap / 0.011));
    const dark = best && second && best.muscle === second.muscle && d2 < EDGE ? 0.74 : 0.45;
    shade.fill(dark + (1 - dark) * g * g * (3 - 2 * g), v * 3, v * 3 + 3);
  }

  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  whole.setIndex(index);
  whole.computeVertexNormals();
  const attrs = { position: pos, normal: [...whole.getAttribute('normal').array], color: [...shade] };

  // Split into one index list per muscle. Triangles that straddle two muscles are cut along the
  // border between them, which keeps the coloured edges smooth.
  const parts = new Map();
  const add = (m, ...tri) => {
    if (!parts.has(m)) parts.set(m, []);
    parts.get(m).push(...tri);
  };
  const distance = (m, v) => {
    if (m === 'body') return EDGE;
    const x = abs(pos[v * 3]), y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let d = 1;
    for (const p of MUSCLE_PRIMS) if (p.muscle === m) d = min(d, p.d(x, y, z));
    return d;
  };
  const cuts = new Map();
  const cut = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!cuts.has(key)) {
      const [A, B] = [owner[a], owner[b]];
      const fa = distance(A, a) - distance(B, a);
      const fb = distance(A, b) - distance(B, b);
      const t = min(0.97, max(0.03, fa / (fa - fb || 1)));
      cuts.set(key, pos.length / 3);
      for (const list of Object.values(attrs)) {
        for (let c = 0; c < 3; c++) list.push(list[a * 3 + c] + (list[b * 3 + c] - list[a * 3 + c]) * t);
      }
    }
    return cuts.get(key);
  };
  for (let t = 0; t < index.length; t += 3) {
    let tri = [index[t], index[t + 1], index[t + 2]];
    const kinds = new Set(tri.map((v) => owner[v])).size;
    if (kinds === 2) {
      // Rotate so the odd one out comes first.
      while (owner[tri[1]] !== owner[tri[2]]) tri = [tri[1], tri[2], tri[0]];
      const [a, b, c] = tri;
      const ab = cut(a, b), ac = cut(a, c);
      add(owner[a], a, ab, ac);
      add(owner[b], ab, b, c, ab, c, ac);
    } else {
      add(owner[tri[0]], ...tri);
    }
  }
  const shared = Object.entries(attrs).map(([name, list]) => [name, new THREE.Float32BufferAttribute(list, 3)]);
  return [...parts].map(([muscle, tris]) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of shared) geometry.setAttribute(name, attribute);
    geometry.setIndex(tris);
    return { muscle, geometry };
  });
}

let surface = null;

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

const TARGET = new THREE.Vector3(0, 0.905, 0);
const FOV = 26;

export class MuscleMap3D {
  constructor(container, { onSelect = () => {}, view = 'front' } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.meshes = new Map();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Throws if WebGL is unavailable; the caller shows its list instead.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(min(devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = 'block';
    container.replaceChildren(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
    this.scene.add(new THREE.HemisphereLight('#dbe7ff', '#2a3448', 2.1));
    this.#light('#ffffff', 2.4, [1.6, 2.6, 3]);
    this.#light('#ffffff', 2.2, [-1.6, 2.4, -3]);
    this.#light('#7fb0ff', 1.5, [-3, 1.2, 0.6]);
    this.#light('#7fb0ff', 1.2, [3, 1.0, -0.6]);

    surface ||= buildSurface();
    for (const { muscle, geometry } of surface) {
      const isBody = muscle === 'body';
      const material = new THREE.MeshStandardMaterial({
        color: isBody ? '#2E3D56' : COLORS.inactive, vertexColors: true, roughness: 0.62, metalness: 0.05,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData = { muscle, target: material.color.clone(), glow: 0 };
      this.scene.add(mesh);
      this.meshes.set(muscle, mesh);
    }

    // The mouse wheel should scroll the page, not get trapped by the model.
    this.canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey) e.stopImmediatePropagation(); }, { capture: true });
    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, {
      enablePan: false, enableDamping: true, dampingFactor: 0.09, rotateSpeed: 0.85,
      minPolarAngle: Math.PI * 0.28, maxPolarAngle: Math.PI * 0.62,
    });
    this.controls.target.copy(TARGET);
    this.canvas.style.touchAction = 'pan-y'; // drag sideways to rotate, up/down to scroll the page
    this.controls.addEventListener('change', () => this.#wake());
    this.controls.addEventListener('start', () => { this.spin = null; });

    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (down && hypot(e.clientX - down[0], e.clientY - down[1]) < 7) this.#pick(e);
      down = null;
    });

    this.observer = new ResizeObserver(() => this.#resize());
    this.observer.observe(container);
    this.#resize();
    this.setView(view, false);
  }

  #light(color, intensity, position) {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(...position);
    this.scene.add(l);
  }

  /** { muscle: { level: 'primary' | 'secondary', intensity?: 0–1 } } — muscles left out are inactive. */
  setData(data = {}) {
    const inactive = new THREE.Color(COLORS.inactive);
    for (const [muscle, mesh] of this.meshes) {
      if (muscle === 'body') continue;
      const d = data[muscle];
      const amount = d ? 0.28 + 0.72 * min(1, max(0, d.intensity ?? 1)) : 0;
      mesh.userData.target.copy(inactive);
      if (d) mesh.userData.target.lerp(new THREE.Color(COLORS[d.level]), amount);
      mesh.userData.glow = amount * 0.28;
    }
    this.fading = true;
    this.#wake();
  }

  /** 'front' or 'back' */
  setView(view, animate = true) {
    const theta = view === 'back' ? Math.PI : 0;
    const to = new THREE.Spherical(this.distance, Math.PI * 0.485, theta);
    if (!animate || this.reducedMotion) {
      this.spin = null;
      this.#place(to);
    } else {
      const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(TARGET));
      const turn = ((to.theta - from.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.spin = { from, to, turn, start: performance.now() };
    }
    this.#wake();
  }

  #place(spherical) {
    this.camera.position.setFromSpherical(spherical).add(TARGET);
    this.controls.update();
  }

  #resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Fit a 1.95 m tall, 0.9 m wide box.
    const half = Math.tan((FOV * Math.PI) / 360);
    const fit = max(1.95 / 2 / half, 0.9 / 2 / half / this.camera.aspect) + 0.1;
    const zoom = this.distance ? this.camera.position.distanceTo(TARGET) / this.distance : 1;
    this.distance = fit;
    this.controls.minDistance = fit * 0.45;
    this.controls.maxDistance = fit * 1.15;
    if (this.camera.position.lengthSq() > 0) {
      this.camera.position.sub(TARGET).setLength(fit * zoom).add(TARGET);
      this.controls.update();
    }
    this.#wake();
  }

  #pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObjects([...this.meshes.values()])[0];
    const muscle = hit?.object.userData.muscle;
    this.onSelect(muscle && muscle !== 'body' ? muscle : null);
  }

  /** Draws only while something is moving, to save battery. */
  #wake() {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.#draw();
    });
  }

  #draw() {
    let busy = false;
    if (this.spin) {
      const { from, to, turn, start } = this.spin;
      const t = min(1, (performance.now() - start) / 650);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const s = new THREE.Spherical(
        from.radius + (to.radius - from.radius) * e,
        from.phi + (to.phi - from.phi) * e,
        from.theta + turn * e,
      );
      if (t === 1) this.spin = null; else busy = true;
      this.#place(s);
    }
    if (this.fading) {
      const rate = this.reducedMotion ? 1 : 0.16;
      this.fading = false;
      for (const { material, userData } of this.meshes.values()) {
        if (userData.muscle === 'body') continue;
        material.color.lerp(userData.target, rate);
        material.emissive.copy(material.color);
        material.emissiveIntensity += (userData.glow - material.emissiveIntensity) * rate;
        const c = material.color, g = userData.target;
        if (abs(c.r - g.r) + abs(c.g - g.g) + abs(c.b - g.b) > 0.004) this.fading = true;
      }
      busy ||= this.fading;
    }
    this.controls.update(); // applies damping; fires 'change' while still moving
    this.renderer.render(this.scene, this.camera);
    if (busy) this.#wake();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    for (const mesh of this.meshes.values()) mesh.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers allow only a few live WebGL contexts
    this.canvas.remove();
  }
}
