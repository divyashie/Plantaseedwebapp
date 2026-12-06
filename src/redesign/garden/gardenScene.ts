/* ------------------------------------------------------------------
 * Scroll-driven 3D tropical garden (plain three.js, no model files).
 *
 * createGardenScene(canvas) builds a whole garden procedurally and
 * returns setProgress(0..1), which the scroll position drives:
 *   0.00–0.20  bare plot: stepping-stone path and raised beds appear
 *   0.14–0.44  lawn spreads out from the centre, ground turns green
 *   0.24–0.64  palms, banana plants, flamboyant tree, shrubs, agaves, ferns grow
 *   0.62–0.94  hibiscus, bed flowers, wildflowers and flamboyant blossoms open,
 *              butterflies arrive
 * Camera starts high above the plot and glides down to eye level on the path.
 *
 * Anything repeated (grass, flowers, shrubs, stones…) is an InstancedMesh
 * whose growth happens in the vertex shader (per-instance delay), so the
 * scene stays at a few dozen draw calls.
 * ------------------------------------------------------------------ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = {
  bg: 0xf7f3e8,
  soil: 0x7a5638,
  lawn: 0x6a9a4c,
  wood: 0x8a6142,
  stone: 0xb8b0a0,
  terracotta: 0xc0673f,
  leaf: 0x2e5c3e,
  leafLight: 0x5f9a5c,
  palm: 0x4f8a43,
  agave: 0x6f9a86,
  trunk: 0x8b6a4c,
  flamboyant: 0xd8402a,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** eased progress of p within [a,b] */
const seg = (p: number, a: number, b: number) => ease(clamp01((p - a) / (b - a)));
const easeOutBack = (t: number) => {
  const c1 = 1.4, c3 = c1 + 1;
  return t <= 0 ? 0 : 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** deterministic random so the garden looks the same on every visit */
let rs = 7;
const rnd = () => { rs = (rs * 16807) % 2147483647; return (rs - 1) / 2147483646; };
const rr = (a: number, b: number) => a + rnd() * (b - a);

/** gentle rolling ground, rising into a berm at the edge */
const groundH = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return 0.1 * Math.sin(x * 0.35) * Math.cos(z * 0.3) + 0.05 * Math.sin(x * 0.8 + z * 0.6) + Math.pow(Math.max(0, r - 12), 2) * 0.04;
};

// ------------------------------------------------------------------
// shared growth uniforms + shader patch for instanced meshes
// ------------------------------------------------------------------
const U = { uGrow: { value: 0 }, uTime: { value: 0 } };

function growify<M extends THREE.Material>(mat: M, dur: number, sway: number, overshoot: boolean): M {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrow = U.uGrow;
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aDelay;
        uniform float uGrow;
        uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float gT = clamp((uGrow - aDelay) / ${dur.toFixed(3)}, 0.0, 1.0);
        float gM = gT - 1.0; // pow() is undefined for negative bases in GLSL, so multiply
        float gE = ${overshoot ? 'gT <= 0.0 ? 0.0 : 1.0 + 2.4 * gM * gM * gM + 1.4 * gM * gM' : 'gT * gT * (3.0 - 2.0 * gT)'};
        transformed *= gE;
        vec3 iP = instanceMatrix[3].xyz;
        float hY = max(transformed.y, 0.0);
        transformed.x += sin(uTime * 1.4 + iP.x * 0.7 + iP.z * 0.5) * ${sway.toFixed(3)} * hY;
        transformed.z += cos(uTime * 1.1 + iP.x * 0.4) * ${(sway * 0.6).toFixed(3)} * hY;`);
  };
  mat.customProgramCacheKey = () => `grow-${dur}-${sway}-${overshoot}`;
  return mat;
}

interface Item { pos: THREE.Vector3; rotY?: number; quat?: THREE.Quaternion; scale?: number | THREE.Vector3; delay: number; color?: THREE.Color }

function instanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: Item[],
  { dur = 0.12, sway = 0, overshoot = true, shadow = false } = {},
) {
  growify(mat, dur, sway, overshoot);
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const dummy = new THREE.Object3D();
  const delays = new Float32Array(items.length);
  items.forEach((it, i) => {
    dummy.position.copy(it.pos);
    if (it.quat) dummy.quaternion.copy(it.quat); else dummy.rotation.set(0, it.rotY ?? 0, 0);
    if (it.scale instanceof THREE.Vector3) dummy.scale.copy(it.scale); else dummy.scale.setScalar(it.scale ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (it.color) mesh.setColorAt(i, it.color);
    delays[i] = it.delay;
  });
  geo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delays, 1));
  if (shadow) {
    mesh.castShadow = true;
    mesh.customDepthMaterial = growify(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), dur, sway, overshoot);
  }
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// ------------------------------------------------------------------
// geometry builders
// ------------------------------------------------------------------
/** give a geometry a flat or per-vertex colour, drop uvs so merges line up */
function paint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | ((p: THREE.Vector3) => THREE.Color)) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const fixed = typeof color === 'function' ? null : new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const c = fixed ?? (color as (p: THREE.Vector3) => THREE.Color)(p);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts.map((p) => {
    const q = p.index ? p.toNonIndexed() : p;
    q.deleteAttribute('normal');
    q.deleteAttribute('uv');
    return q;
  }))!;
  g.computeVertexNormals();
  return g;
}

/** lumpy low-poly blob */
function blob(r: number, detail = 1, lump = 0.18) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n = 1 + lump * Math.sin(p.x * 7.1 + p.y * 3.3) * Math.cos(p.z * 5.7 - p.y * 2.1);
    pos.setXYZ(i, p.x * n, p.y * n, p.z * n);
  }
  return g;
}

/** pointed-oval leaf, folded on the midrib and arched */
function leafGeometry(len: number, width: number, curl: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(width, len * 0.2, width * 0.9, len * 0.75, 0, len);
  s.bezierCurveTo(-width * 0.9, len * 0.75, -width, len * 0.2, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, Math.abs(x) * 0.5 * curl + Math.pow(y / len, 2) * len * 0.35 * curl);
  }
  geo.computeVertexNormals();
  return geo;
}

/** palm / fern frond: arching midrib with pairs of leaflets, pointing along +z */
function frondGeometry(len: number, leaflet: number, lift: number, droop: number, n = 18) {
  const pos: number[] = [];
  const col: number[] = [];
  const dark = new THREE.Color(0.55, 0.62, 0.5), light = new THREE.Color(1, 1, 1);
  const rib = (t: number) => v3(0, Math.sin(t * Math.PI * 0.6) * lift * len - droop * t * t * len, t * len);
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const k = dark.clone().lerp(light, t);
    for (let i = 0; i < 3; i++) col.push(k.r, k.g, k.b);
  };
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const a = rib(t0), b = rib(t1);
    // rib
    tri(a.clone().setX(-0.02), a.clone().setX(0.02), b, t0);
    // leaflets
    const L = leaflet * Math.pow(Math.sin(Math.PI * Math.min(1, t1 * 1.05)), 0.7);
    for (const sd of [-1, 1]) {
      const tip = a.clone().add(v3(sd * L, -L * 0.45, L * 0.35));
      tri(a, tip, b, t1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** an open hibiscus: 5 cupped petals + staminal column, faces +y */
function hibiscusGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const L = 0.8, W = 0.52;
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(W * 0.5, L * 0.15, W * 1.15, L * 0.55, W * 0.7, L * 0.95);
    s.bezierCurveTo(W * 0.35, L * 1.08, -W * 0.35, L * 1.08, -W * 0.7, L * 0.95);
    s.bezierCurveTo(-W * 1.15, L * 0.55, -W * 0.5, L * 0.15, 0, 0);
    const g = new THREE.ShapeGeometry(s, 10);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), y = p.getY(j);
      p.setZ(j, x * x * 0.9 + (y / L) ** 2 * 0.25);
    }
    // lay the petal back (opened), then spin around the flower axis
    g.rotateX(-Math.PI / 2 + 0.35);
    g.rotateY((i / 5) * Math.PI * 2);
    parts.push(paint(g, (q) => {
      const r = clamp01(Math.hypot(q.x, q.z) / L);
      return new THREE.Color().setRGB(lerp(0.5, 1, r), lerp(0.35, 1, r), lerp(0.4, 1, r));
    }));
  }
  const col = new THREE.CylinderGeometry(0.02, 0.03, 0.55, 6);
  col.translate(0, 0.3, 0);
  parts.push(paint(col, 0xf2d4a0));
  const tip = new THREE.SphereGeometry(0.06, 6, 4);
  tip.translate(0, 0.58, 0);
  parts.push(paint(tip, 0xffe08a));
  return merge(parts);
}

/** agave rosette: rings of fleshy pointed leaves */
function agaveGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const rings = [{ n: 9, tilt: 1.1, len: 0.75 }, { n: 7, tilt: 0.7, len: 0.7 }, { n: 5, tilt: 0.3, len: 0.55 }];
  rings.forEach((r, ri) => {
    for (let i = 0; i < r.n; i++) {
      const g = new THREE.ConeGeometry(0.075, r.len, 4);
      g.scale(1, 1, 0.45);
      g.translate(0, r.len / 2, 0);
      g.rotateX(r.tilt);
      g.rotateY((i / r.n) * Math.PI * 2 + ri * 0.4);
      parts.push(paint(g, (q) => new THREE.Color().setScalar(lerp(0.7, 1.1, clamp01(q.y / 0.6)))));
    }
  });
  return merge(parts);
}

/** fern: rosette of small arching fronds */
function fernGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = frondGeometry(rr(0.8, 1.05), 0.16, 0.5, 0.9, 12);
    f.rotateX(-0.5);
    f.rotateY((i / 9) * Math.PI * 2 + rr(-0.2, 0.2));
    parts.push(f);
  }
  return merge(parts);
}

/** round shrub made of lumpy blobs (for hibiscus bushes) */
function shrubGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const spots = [v3(0, 0.55, 0), v3(0.42, 0.42, 0.1), v3(-0.4, 0.45, 0.15), v3(0.1, 0.45, 0.42), v3(-0.1, 0.42, -0.42), v3(0.05, 0.92, 0.05), v3(0.32, 0.75, -0.25)];
  spots.forEach((s, i) => {
    const g = blob(rr(0.36, 0.5), 1, 0.2);
    g.translate(s.x, s.y, s.z);
    const shade = lerp(0.75, 1.1, i / spots.length);
    parts.push(paint(g, new THREE.Color().setScalar(shade)));
  });
  return merge(parts);
}

/** a grass clump: a few tapered blades */
function grassGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const h = rr(0.25, 0.42), w = 0.045;
    const g = new THREE.BufferGeometry();
    const bend = rr(0.04, 0.12);
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      -w, 0, 0, w, 0, 0, -w * 0.6, h * 0.5, bend * 0.3,
      w, 0, 0, w * 0.6, h * 0.5, bend * 0.3, -w * 0.6, h * 0.5, bend * 0.3,
      -w * 0.6, h * 0.5, bend * 0.3, w * 0.6, h * 0.5, bend * 0.3, 0, h, bend,
    ], 3));
    g.rotateY(rr(0, Math.PI * 2));
    g.translate(rr(-0.12, 0.12), 0, rr(-0.12, 0.12));
    parts.push(paint(g, (q) => new THREE.Color().setScalar(lerp(0.55, 1.05, q.y / 0.4))));
  }
  return merge(parts);
}

// ------------------------------------------------------------------
export interface GardenScene {
  setProgress: (p: number) => void;
  setPointer: (x: number, y: number) => void;
  dispose: () => void;
}

export function createGardenScene(canvas: HTMLCanvasElement, opts: { reducedMotion?: boolean } = {}): GardenScene {
  rs = 7;
  const small = canvas.clientWidth < 760;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.bg, 18, 42);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 90);

  // ---- light: warm tropical sun + sky fill
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0x7a8a5a, 1.15));
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.3);
  sun.position.set(8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 1; sc.far = 45;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const garden = new THREE.Group();
  scene.add(garden);

  // ---- ground
  const groundGeo = new THREE.RingGeometry(0, 26, 96, 36);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const pos = groundGeo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, groundH(x, z));
      const s = 0.9 + 0.07 * Math.sin(x * 1.3) * Math.cos(z * 1.7) + 0.04 * Math.sin(x * 3.1 + z * 2.3);
      col.set([s, s, s], i * 3);
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    groundGeo.computeVertexNormals();
  }
  const groundMat = new THREE.MeshStandardMaterial({ color: C.soil, vertexColors: true, roughness: 1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  garden.add(ground);
  const soilColor = new THREE.Color(C.soil), lawnColor = new THREE.Color(C.lawn);

  const at = (x: number, z: number, lift = 0) => v3(x, groundH(x, z) + lift, z);

  // ---- stepping-stone path winding from the viewer into the garden
  const path = new THREE.CatmullRomCurve3([v3(1.4, 0, 12), v3(0.4, 0, 8), v3(-1.2, 0, 4.5), v3(0.8, 0, 1), v3(0.2, 0, -2.6), v3(-1.4, 0, -6)]);
  const pathPts = path.getSpacedPoints(80);
  const distToPath = (x: number, z: number) => pathPts.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), Infinity);

  const STONES = 24;
  const stoneGeo = paint(blob(0.4, 1, 0.12), 0xffffff);
  stoneGeo.scale(1, 0.14, 0.8);
  stoneGeo.computeVertexNormals();
  const stoneItems: Item[] = [];
  for (let i = 0; i < STONES; i++) {
    const t = i / (STONES - 1);
    const p = path.getPointAt(t);
    stoneItems.push({
      pos: at(p.x + rr(-0.12, 0.12), p.z, 0.02), rotY: rr(0, 3), scale: rr(0.85, 1.1),
      delay: lerp(-0.1, 0.08, 1 - t), color: new THREE.Color(C.stone).multiplyScalar(rr(0.85, 1.1)),
    });
  }
  garden.add(instanced(stoneGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), stoneItems, { dur: 0.06 }));

  // ---- raised timber beds
  interface Bed { x: number; z: number; w: number; d: number; rot: number; group: THREE.Group }
  const woodMat = new THREE.MeshStandardMaterial({ color: C.wood, roughness: 0.85 });
  const bedSoilMat = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 });
  const beds: Bed[] = [
    { x: 3.4, z: 4.2, w: 3.0, d: 1.3, rot: -0.35 },
    { x: -3.6, z: 1.6, w: 2.6, d: 1.2, rot: 0.4 },
    { x: 3.2, z: -1.4, w: 2.2, d: 1.1, rot: 0.15 },
  ].map((b) => {
    const g = new THREE.Group();
    const hh = 0.35, th = 0.09;
    const add = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), woodMat);
      m.position.set(x, hh / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    add(b.w, th, 0, b.d / 2); add(b.w, th, 0, -b.d / 2);
    add(th, b.d, b.w / 2 - th / 2, 0); add(th, b.d, -b.w / 2 + th / 2, 0);
    const soilTop = new THREE.Mesh(new THREE.BoxGeometry(b.w - th, 0.04, b.d - th), bedSoilMat);
    soilTop.position.y = hh - 0.05;
    soilTop.receiveShadow = true;
    g.add(soilTop);
    g.position.copy(at(b.x, b.z));
    g.rotation.y = b.rot;
    garden.add(g);
    return { ...b, group: g };
  });
  const inBed = (x: number, z: number, pad = 0.4) => beds.some((b) => {
    const dx = x - b.x, dz = z - b.z;
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    return Math.abs(lx) < b.w / 2 + pad && Math.abs(lz) < b.d / 2 + pad;
  });
  const bedPoint = (b: Bed) => {
    const lx = rr(-b.w / 2 + 0.2, b.w / 2 - 0.2), lz = rr(-b.d / 2 + 0.18, b.d / 2 - 0.18);
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    const x = b.x + lx * c - lz * s, z = b.z + lx * s + lz * c;
    return v3(x, groundH(b.x, b.z) + 0.3, z);
  };

  // ---- big plants: positions used for keep-out when scattering grass/flowers
  const palms = [
    { x: -5.6, z: -5.5, h: 5.6, lean: 0.5, d: 0.26 },
    { x: 5.2, z: -6.2, h: 6.4, lean: -0.45, d: 0.3 },
    { x: -7.8, z: 0.8, h: 4.8, lean: 0.35, d: 0.32 },
    { x: 8.4, z: 1.5, h: 5.2, lean: -0.3, d: 0.34 },
  ];
  const bananas = [{ x: 6.4, z: -2.2, d: 0.34 }, { x: -4.4, z: -9, d: 0.36 }, { x: -6.8, z: 5.8, d: 0.4 }];
  const TREE = { x: 0.6, z: -11 };
  const shrubs = [
    { x: -2.4, z: -1.6, s: 1.15 }, { x: 2.2, z: -4.4, s: 1.25 }, { x: -6, z: 3.6, s: 1.0 }, { x: 6.4, z: 5.4, s: 1.1 },
    { x: 1.4, z: -8, s: 1.35 }, { x: -2.6, z: -7.2, s: 1.0 }, { x: 4.8, z: 1.6, s: 0.9 },
    { x: -9.2, z: -4.4, s: 1.3 }, { x: 9.6, z: -3.8, s: 1.2 },
  ];
  const keepOut = [
    ...palms.map((p) => ({ x: p.x, z: p.z, r: 0.7 })),
    ...bananas.map((p) => ({ x: p.x, z: p.z, r: 0.8 })),
    ...shrubs.map((p) => ({ x: p.x, z: p.z, r: 0.75 * p.s })),
    { x: TREE.x, z: TREE.z, r: 0.8 },
  ];
  const free = (x: number, z: number, pathPad = 0.65) =>
    distToPath(x, z) > pathPad && !inBed(x, z, 0.15) && keepOut.every((k) => Math.hypot(k.x - x, k.z - z) > k.r);

  // ---- lawn: thousands of grass clumps spreading out from the middle
  const GRASS = small ? 1400 : 3200;
  const grassItems: Item[] = [];
  for (let tries = 0; grassItems.length < GRASS && tries < GRASS * 4; tries++) {
    const a = rr(0, Math.PI * 2), r = 15 * Math.sqrt(rnd());
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
    if (!free(x, z, 0.5)) continue;
    grassItems.push({
      pos: at(x, z), rotY: rr(0, 6.28), scale: rr(0.8, 1.35),
      delay: 0.14 + (r / 15) * 0.2 + rr(0, 0.04),
      color: new THREE.Color(C.lawn).offsetHSL(rr(-0.03, 0.03), rr(-0.05, 0.05), rr(-0.06, 0.05)),
    });
  }
  garden.add(instanced(grassGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), grassItems, { dur: 0.1, sway: 0.18, overshoot: false }));

  // ---- palms: curved ringed trunk + crown of fronds that unfurl
  const trunkMat = new THREE.MeshStandardMaterial({ color: C.trunk, vertexColors: true, roughness: 0.9 });
  const frondMat = new THREE.MeshStandardMaterial({ color: C.palm, vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  interface Crown { group: THREE.Group; trunk: THREE.Object3D; leaves: THREE.Object3D[]; d: number; restPitch: number; upPitch: number }
  const crowns: Crown[] = [];

  palms.forEach((pm) => {
    const g = new THREE.Group();
    g.position.copy(at(pm.x, pm.z));
    g.rotation.y = rr(0, 6.28);
    const curve = new THREE.CatmullRomCurve3([v3(0, 0, 0), v3(pm.lean * 0.3, pm.h * 0.4, 0), v3(pm.lean, pm.h, 0)]);
    const tGeo = new THREE.TubeGeometry(curve, 24, 0.17, 8);
    {
      const p = tGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const ring = Math.floor(i / 9);
        const y = p.getY(i);
        const k = lerp(1.15, 0.8, y / pm.h);
        const c = curve.getPointAt(Math.min(1, ring / 24));
        p.setX(i, c.x + (p.getX(i) - c.x) * k);
        p.setZ(i, c.z + (p.getZ(i) - c.z) * k);
        const band = ring % 2 ? 0.82 : 1.05;
        col.set([band, band, band], i * 3);
      }
      tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      tGeo.computeVertexNormals();
    }
    const trunk = new THREE.Mesh(tGeo, trunkMat);
    trunk.castShadow = true;
    g.add(trunk);
    const crown = new THREE.Group();
    crown.position.copy(curve.getPointAt(1));
    g.add(crown);
    const leaves: THREE.Object3D[] = [];
    const N = 11;
    for (let i = 0; i < N; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / N) * Math.PI * 2 + rr(-0.15, 0.15);
      const m = new THREE.Mesh(frondGeometry(rr(2.2, 2.8), 0.55, 0.25, 0.75, 20), frondMat);
      m.castShadow = true;
      pivot.add(m);
      crown.add(pivot);
      leaves.push(pivot);
    }
    // coconuts
    const nutMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const n = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), nutMat);
      n.position.set(Math.cos(i * 2.1) * 0.16, -0.15, Math.sin(i * 2.1) * 0.16);
      n.castShadow = true;
      crown.add(n);
    }
    garden.add(g);
    crowns.push({ group: g, trunk, leaves, d: pm.d, restPitch: 0.15, upPitch: -1.3 });
  });

  // ---- banana plants: short pseudo-stem + big paddle leaves
  const bananaLeafMat = new THREE.MeshStandardMaterial({ color: 0x5e9a48, roughness: 0.6, side: THREE.DoubleSide });
  bananas.forEach((b) => {
    const g = new THREE.Group();
    g.position.copy(at(b.x, b.z));
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x7a8f4a, roughness: 0.8 }));
    stem.position.y = 0.8;
    stem.castShadow = true;
    g.add(stem);
    const top = new THREE.Group();
    top.position.y = 1.5;
    g.add(top);
    const leaves: THREE.Object3D[] = [];
    const lg = leafGeometry(2.0, 0.42, 0.35);
    lg.rotateX(Math.PI / 2); // lie the leaf along +z, arching down at the tip
    for (let i = 0; i < 7; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = i * 2.4;
      const m = new THREE.Mesh(lg, bananaLeafMat);
      m.castShadow = true;
      pivot.add(m);
      top.add(pivot);
      leaves.push(pivot);
    }
    garden.add(g);
    crowns.push({ group: g, trunk: stem, leaves, d: b.d, restPitch: -0.35, upPitch: -1.45 });
  });

  // ---- flamboyant tree (Mauritius' red summer tree): wide flat umbrella canopy
  const tree = new THREE.Group();
  tree.position.copy(at(TREE.x, TREE.z));
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x7d6650, roughness: 0.9 });
  const limbs = [
    [v3(0, 0, 0), v3(0.1, 1.4, 0), v3(0.2, 2.4, 0)],
    [v3(0.2, 2.2, 0), v3(1.6, 3.2, 0.5), v3(3.2, 3.7, 0.8)],
    [v3(0.2, 2.2, 0), v3(-1.4, 3.1, -0.3), v3(-3, 3.6, -0.6)],
    [v3(0.2, 2.3, 0), v3(0.4, 3.3, 1.5), v3(0.6, 3.8, 2.8)],
    [v3(0.2, 2.3, 0), v3(-0.1, 3.3, -1.5), v3(-0.2, 3.8, -2.8)],
  ];
  limbs.forEach((pts, i) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, i === 0 ? 0.28 : 0.13, 7), barkMat);
    m.castShadow = true;
    tree.add(m);
  });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x4f7f3c, roughness: 0.8, flatShading: true });
  const canopySpots: THREE.Vector3[] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, r = i === 0 ? 0 : rr(1.6, 3.2);
    canopySpots.push(v3(Math.cos(a) * r, 3.9 + rr(-0.15, 0.3), Math.sin(a) * r));
  }
  canopySpots.forEach((s) => {
    const m = new THREE.Mesh(blob(rr(1.1, 1.5), 1, 0.22), canopyMat);
    m.scale.set(1, 0.42, 1);
    m.position.copy(s);
    m.castShadow = true;
    tree.add(m);
  });
  tree.scale.setScalar(1.25);
  garden.add(tree);

  // ---- shrubs (instanced) with hibiscus flowers dotted over them
  const shrubItems: Item[] = shrubs.map((s, i) => ({
    pos: at(s.x, s.z), rotY: rr(0, 6.28), scale: s.s, delay: 0.3 + (i % 5) * 0.03,
    color: new THREE.Color(C.leaf).offsetHSL(rr(-0.02, 0.02), 0, rr(-0.03, 0.06)),
  }));
  const shrubMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true });
  garden.add(instanced(shrubGeometry(), shrubMat, shrubItems, { dur: 0.14, sway: 0.03, shadow: true }));

  const hibiscusColors = [0xd6487b, 0xc8283a, 0xf07a5a, 0xf2c14e, 0xe86aa0].map((c) => new THREE.Color(c));
  const up = v3(0, 1, 0);
  const flowerItems: Item[] = [];
  shrubs.forEach((s, si) => {
    const tint = hibiscusColors[si % hibiscusColors.length];
    for (let i = 0; i < 9; i++) {
      const a = rr(0, Math.PI * 2), e = rr(0.15, 1.1);
      const dir = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const pos = at(s.x, s.z).add(v3(dir.x * 0.78 * s.s, (0.55 + dir.y * 0.55) * s.s, dir.z * 0.78 * s.s));
      flowerItems.push({
        pos, quat: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().lerp(up, 0.3).normalize()),
        scale: rr(0.3, 0.38), delay: rr(0.64, 0.84), color: tint,
      });
    }
  });
  // flamboyant blossoms on top of the canopy
  const flamboyantItems: Item[] = [];
  canopySpots.forEach((s) => {
    for (let i = 0; i < 14; i++) {
      const a = rr(0, Math.PI * 2), r = rr(0, 1.25);
      const local = v3(s.x + Math.cos(a) * r, s.y + 0.45 - r * 0.2, s.z + Math.sin(a) * r).multiplyScalar(1.25);
      flamboyantItems.push({
        pos: tree.position.clone().add(local), rotY: rr(0, 6.28), scale: rr(0.35, 0.55),
        delay: rr(0.66, 0.86), color: new THREE.Color(C.flamboyant).offsetHSL(rr(-0.02, 0.03), 0, rr(-0.05, 0.08)),
      });
    }
  });
  const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x401020, emissiveIntensity: 0.25 });
  garden.add(instanced(hibiscusGeometry(), flowerMat, flowerItems, { dur: 0.1 }));
  const blossomGeo = paint(blob(0.5, 0, 0.3), 0xffffff);
  garden.add(instanced(blossomGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true }), flamboyantItems, { dur: 0.1 }));

  // ---- terracotta pots along the path
  const potProfile = [v3(0, 0, 0), v3(0.26, 0, 0), v3(0.3, 0.05, 0), v3(0.36, 0.5, 0), v3(0.42, 0.52, 0), v3(0.42, 0.6, 0), v3(0.34, 0.6, 0), v3(0.33, 0.5, 0)];
  const potGeo = paint(new THREE.LatheGeometry(potProfile.map((p) => new THREE.Vector2(p.x, p.y)), 14), 0xffffff);
  potGeo.computeVertexNormals();
  const potSpots = [[1.9, 7.2], [-2.3, 5.2], [2.0, 0.2], [-1.6, -3.6]].map(([x, z]) => at(x, z));
  garden.add(instanced(potGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), potSpots.map((p, i) => ({
    pos: p, rotY: 0, scale: rr(0.9, 1.15), delay: 0.12 + i * 0.02, color: new THREE.Color(C.terracotta).multiplyScalar(rr(0.9, 1.08)),
  })), { dur: 0.08, shadow: true }));

  // ---- agaves: in the pots + clumps in the sunny front corners
  const agaveItems: Item[] = potSpots.map((p) => ({ pos: p.clone().add(v3(0, 0.52, 0)), rotY: rr(0, 6), scale: 0.75, delay: rr(0.26, 0.34), color: new THREE.Color(C.agave) }));
  for (const [cx, cz] of [[5.2, 8.6], [-5, 8.4], [-8.4, -7.6]]) {
    for (let i = 0; i < 4; i++) {
      const x = cx + rr(-1.1, 1.1), z = cz + rr(-0.9, 0.9);
      if (!free(x, z)) continue;
      agaveItems.push({ pos: at(x, z), rotY: rr(0, 6), scale: rr(0.9, 1.4), delay: rr(0.26, 0.4), color: new THREE.Color(C.agave).offsetHSL(rr(-0.03, 0.03), 0, rr(-0.05, 0.05)) });
    }
  }
  garden.add(instanced(agaveGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: true }), agaveItems, { dur: 0.12, shadow: true }));

  // ---- ferns in the shade under palms and the tree
  const fernItems: Item[] = [];
  [...palms, ...bananas, { x: TREE.x - 2, z: TREE.z + 2 }, { x: TREE.x + 2.4, z: TREE.z + 1.4 }].forEach((p, i) => {
    for (let k = 0; k < 2; k++) {
      const a = rr(0, 6.28), x = p.x + Math.cos(a) * rr(0.9, 1.4), z = p.z + Math.sin(a) * rr(0.9, 1.4);
      if (!free(x, z)) continue;
      fernItems.push({ pos: at(x, z), rotY: rr(0, 6), scale: rr(0.8, 1.2), delay: 0.36 + (i % 4) * 0.03, color: new THREE.Color(0x4e8a3e).offsetHSL(0, 0, rr(-0.05, 0.05)) });
    }
  });
  garden.add(instanced(fernGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), fernItems, { dur: 0.14, sway: 0.08, shadow: true }));

  // ---- small flowers: beds packed with marigolds/daisies, wildflowers in the lawn
  const bedPalettes = [[0xf2a03a, 0xf2c14e, 0xe8702a], [0xffffff, 0xf3c8dc, 0xd6487b], [0x8e6bd6, 0xffffff, 0xf2c14e]];
  const smallFlowerItems: Item[] = [];
  beds.forEach((b, bi) => {
    for (let i = 0; i < (small ? 28 : 46); i++) {
      smallFlowerItems.push({ pos: bedPoint(b), rotY: rr(0, 6), scale: rr(0.8, 1.15), delay: rr(0.6, 0.82), color: new THREE.Color(bedPalettes[bi][i % 3]) });
    }
  });
  const wildColors = [0xffffff, 0xf2c14e, 0xe86aa0, 0x9a7ae0];
  for (let i = 0, tries = 0; i < (small ? 90 : 180) && tries < 3000; tries++) {
    // a few drifts rather than an even sprinkle
    const drift = [[-3.5, 6.5], [4, 6.8], [-4.8, -2.6], [3.6, -9], [-7.5, -2.2], [7.6, -1]][i % 6];
    const x = drift[0] + rr(-1.6, 1.6), z = drift[1] + rr(-1.2, 1.2);
    if (!free(x, z)) continue;
    smallFlowerItems.push({ pos: at(x, z), rotY: rr(0, 6), scale: rr(0.7, 1), delay: rr(0.62, 0.9), color: new THREE.Color(wildColors[i % 4]) });
    i++;
  }
  const stemGeo = paint(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 4).translate(0, 0.21, 0), 0x4e7a3a);
  const centreGeo = paint(new THREE.SphereGeometry(0.045, 6, 4).translate(0, 0.44, 0), 0xf2b23a);
  const headParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const pg = new THREE.SphereGeometry(0.05, 5, 3);
    pg.scale(1.6, 0.25, 0.7);
    pg.translate(0.08, 0.43, 0);
    pg.rotateY((i / 8) * Math.PI * 2);
    headParts.push(paint(pg, 0xffffff));
  }
  const headGeo = merge(headParts);
  // stems and golden centres are separate meshes so only the petals take the tint
  const untinted = smallFlowerItems.map((it) => ({ ...it, color: undefined }));
  garden.add(instanced(stemGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), untinted, { dur: 0.08, sway: 0.2, overshoot: false }));
  garden.add(instanced(centreGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), untinted, { dur: 0.08, sway: 0.2 }));
  garden.add(instanced(headGeo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), smallFlowerItems, { dur: 0.08, sway: 0.2 }));

  // ---- butterflies
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.bezierCurveTo(0.08, 0.16, 0.26, 0.2, 0.24, 0.04);
  wingShape.bezierCurveTo(0.24, -0.06, 0.14, -0.16, 0, -0.02);
  const wingGeo = new THREE.ShapeGeometry(wingShape, 8);
  wingGeo.rotateX(-Math.PI / 2);
  const bfColors = [0xf2a03a, 0xf2d04e, 0x5b8de0, 0xffffff, 0xe86aa0, 0xf2a03a, 0x5b8de0, 0xf2d04e];
  const butterflies = bfColors.map((c, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.6, emissive: c, emissiveIntensity: 0.15 });
    const L = new THREE.Mesh(wingGeo, mat), R = new THREE.Mesh(wingGeo, mat);
    R.scale.x = -1;
    const lw = new THREE.Group(), rw = new THREE.Group();
    lw.add(L); rw.add(R);
    g.add(lw, rw);
    const s = shrubs[i % shrubs.length];
    g.userData = { lw, rw, cx: s.x, cz: s.z, ph: rr(0, 10), sp: rr(0.4, 0.7), rad: rr(0.8, 1.8) };
    g.visible = false;
    garden.add(g);
    return g;
  });

  // ---- drifting light motes
  const MOTES = small ? 60 : 120;
  const motesGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MOTES * 3);
  const moteSeed = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) {
    motePos.set([rr(-10, 10), rr(0.2, 4), rr(-10, 9)], i * 3);
    moteSeed[i] = rr(0, 100);
  }
  motesGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(motesGeo, new THREE.PointsMaterial({ color: 0xffd77a, size: 0.06, transparent: true, opacity: 0, depthWrite: false }));
  garden.add(motes);

  // ------------------------------------------------------------------
  // camera: high over the bare plot → sweeping down → eye level on the path
  const camPath = new THREE.CatmullRomCurve3([v3(0.5, 19, 9), v3(8, 12.5, 13), v3(11, 6.5, 10), v3(6.5, 3.4, 12), v3(2.2, 2.1, 12.4)]);
  const lookPath = new THREE.CatmullRomCurve3([v3(0, 0, -1), v3(0, 0.3, -1.5), v3(-0.3, 0.9, -2.5), v3(-0.6, 1.5, -4)]);

  let progress = 0;
  let target = 0;
  const pointer = new THREE.Vector2();
  const pointerS = new THREE.Vector2();
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let narrow = false;

  function apply(p: number, time: number) {
    U.uGrow.value = p;
    U.uTime.value = opts.reducedMotion ? 0 : time;

    // beds rise out of the ground
    beds.forEach((b, i) => {
      const k = easeOutBack(clamp01((p - 0.02 - i * 0.03) / 0.1));
      b.group.visible = k > 0;
      b.group.position.y = groundH(b.x, b.z) + lerp(-0.45, 0, Math.min(1, k));
      b.group.scale.set(1, Math.max(0.001, k), 1);
    });

    // bare soil turns to lawn
    groundMat.color.copy(soilColor).lerp(lawnColor, seg(p, 0.14, 0.42));

    // palms & bananas: trunk climbs, then the crown unfurls from upright to drooping
    crowns.forEach((c, i) => {
      const grow = seg(p, c.d, c.d + 0.2);
      c.group.visible = grow > 0;
      c.group.scale.set(lerp(0.5, 1, grow), Math.max(0.001, grow), lerp(0.5, 1, grow));
      const open = easeOutBack(clamp01((p - c.d - 0.12) / 0.16));
      c.leaves.forEach((l, j) => {
        const m = l.children[0];
        const sway = opts.reducedMotion ? 0 : Math.sin(time * 1.2 + i + j * 0.7) * 0.05;
        m.rotation.x = lerp(c.upPitch, c.restPitch + (j % 3) * 0.12, open) + sway;
        m.scale.setScalar(Math.max(0.001, lerp(0.25, 1, Math.min(1, open))));
      });
    });

    // flamboyant tree grows, canopy greens up
    const tg = seg(p, 0.28, 0.6);
    tree.visible = tg > 0;
    tree.scale.set(lerp(0.4, 1.25, tg), Math.max(0.001, 1.25 * tg), lerp(0.4, 1.25, tg));

    // butterflies arrive with the blooms
    const bloom = seg(p, 0.72, 0.9);
    butterflies.forEach((b, i) => {
      const d = b.userData;
      b.visible = bloom > 0.01;
      const t = time * d.sp + d.ph;
      b.position.set(d.cx + Math.sin(t) * d.rad, 1.3 + Math.sin(t * 1.7) * 0.4 + (1 - bloom) * 3, d.cz + Math.cos(t * 0.8) * d.rad);
      b.rotation.y = -t + Math.PI / 2;
      const flap = Math.sin(time * 16 + i) * 0.9;
      d.lw.rotation.z = flap; d.rw.rotation.z = -flap;
      b.scale.setScalar(bloom * 1.2);
    });

    (motes.material as THREE.PointsMaterial).opacity = bloom * 0.85;
    for (let i = 0; i < MOTES; i++) {
      const sd = moteSeed[i];
      motePos[i * 3 + 1] = ((sd * 0.7 + time * 0.15) % 4) + 0.2;
    }
    motesGeo.attributes.position.needsUpdate = true;

    // camera glide
    const u = ease(clamp01((p - 0.03) / 0.95));
    camPath.getPointAt(u, camPos);
    lookPath.getPointAt(u, camLook);
    if (!opts.reducedMotion) {
      camPos.x += pointerS.x * 0.6 + Math.sin(time * 0.15) * 0.25;
      camPos.y += pointerS.y * 0.35;
    }
    if (narrow) {
      // phones: step back and look a little higher so the scene sits below the copy
      camPos.sub(camLook).multiplyScalar(1.2).add(camLook);
      camLook.y += 1.2;
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    // fog tracks camera distance so the high opening shot isn't washed out
    const fog = scene.fog as THREE.Fog;
    const cd = camPos.distanceTo(camLook);
    fog.near = cd + 4;
    fog.far = cd + 28;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    narrow = w / h < 0.8;
    camera.fov = narrow ? 58 : 38;
    // desktop: nudge the garden right to leave room for the copy on the left
    if (narrow) camera.clearViewOffset();
    else camera.setViewOffset(w, h, -w * 0.12, 0, w, h);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // only render while on screen
  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  io.observe(canvas);

  const clock = new THREE.Clock();
  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!visible) return;
    progress += (target - progress) * 0.08; // smooth scroll scrubbing
    pointerS.lerp(pointer, 0.05);
    apply(progress, clock.getElapsedTime());
    renderer.render(scene, camera);
  };
  loop();

  return {
    setProgress: (p) => { target = clamp01(p); },
    setPointer: (x, y) => { pointer.set(x, y); },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
        (m as THREE.InstancedMesh).customDepthMaterial?.dispose();
      });
      renderer.dispose();
    },
  };
}
