/* ------------------------------------------------------------------
 * Seed → plant 3D scene (plain three.js, no model files).
 *
 * createSeedScene(canvas) builds everything procedurally and returns
 * setProgress(0..1), which the scroll position drives:
 *   0.00–0.14  seed falls into a slice of soil
 *   0.12–0.34  seed swells, splits, roots push down
 *   0.28–0.46  shoot breaks the surface, seed leaves open
 *   0.42–0.78  stem climbs, true leaves unfurl
 *   0.74–1.00  bud forms and a hibiscus blooms
 * ------------------------------------------------------------------ */
import * as THREE from 'three';

const C = {
  bg: 0xf7f3e8,
  soilTop: 0x5a3e2b,
  soilCut: 0x3d2a1d,
  soilDot: 0x7a5a40,
  seed: 0x8a5a33,
  seedInner: 0xe9d9a8,
  root: 0xe8dcc0,
  stem: 0x4e7a5a,
  leaf: 0x2e5c3e,
  leafLight: 0x5f9a5c,
  petal: 0xd6487b,
  petalDeep: 0xb23361,
  stamen: 0xe8b33f,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** progress of p within [a,b], eased */
const seg = (p: number, a: number, b: number) => ease(clamp01((p - a) / (b - a)));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number) => {
  const c1 = 1.5, c3 = c1 + 1;
  return t <= 0 ? 0 : 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A tube whose visible length can be animated with setDrawRange. */
function growingTube(curve: THREE.Curve<THREE.Vector3>, radius: number, segs: number, color: number, taper = true) {
  const radial = 8;
  const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false);
  if (taper) {
    // narrow the tube toward its end so tips look organic
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const center = curve.getPointAt(t);
      const k = lerp(1, 0.35, t);
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(k).add(center);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
  }
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const mesh = new THREE.Mesh(geo, mat);
  const total = geo.index!.count;
  const perSeg = radial * 6;
  const set = (t: number) => {
    const n = Math.floor(clamp01(t) * segs) * perSeg;
    geo.setDrawRange(0, n);
    mesh.visible = n > 0;
  };
  set(0);
  return { mesh, set, curve, total };
}

/** Leaf: pointed-oval shape with a midrib curl. */
function leafGeometry(len: number, width: number, curl: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(width, len * 0.2, width * 0.9, len * 0.75, 0, len);
  s.bezierCurveTo(-width * 0.9, len * 0.75, -width, len * 0.2, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    // fold along midrib + arch along length
    const z = Math.abs(x) * 0.5 * curl + Math.pow(y / len, 2) * len * 0.35 * curl;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Hibiscus petal: wide, rounded, slightly ruffled, cupped. */
function petalGeometry() {
  const L = 0.8, W = 0.52;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(W * 0.5, L * 0.15, W * 1.15, L * 0.55, W * 0.7, L * 0.95);
  s.bezierCurveTo(W * 0.35, L * 1.08, -W * 0.35, L * 1.08, -W * 0.7, L * 0.95);
  s.bezierCurveTo(-W * 1.15, L * 0.55, -W * 0.5, L * 0.15, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const deep = new THREE.Color(C.petalDeep), main = new THREE.Color(C.petal), tip = new THREE.Color(0xf08fb0);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const r = y / L;
    const ruffle = Math.sin(Math.atan2(x, y) * 9) * 0.025 * r * r;
    pos.setZ(i, x * x * 0.9 + r * r * 0.18 + ruffle);
    const c = r < 0.18 ? deep.clone() : main.clone().lerp(tip, clamp01((r - 0.5) * 1.6));
    if (r < 0.18) c.lerp(main, r / 0.18);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export interface SeedScene {
  setProgress: (p: number) => void;
  setPointer: (x: number, y: number) => void;
  dispose: () => void;
}

export function createSeedScene(canvas: HTMLCanvasElement, opts: { reducedMotion?: boolean } = {}): SeedScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.bg, 16, 32);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);

  // ---- lights: warm tropical sun + cool sky fill
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0x8a9a70, 1.1));
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -3; sun.shadow.camera.right = 3;
  sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -3;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xf3a6c0, 0.35);
  rim.position.set(-4, 2, -3);
  scene.add(rim);

  const world = new THREE.Group();
  scene.add(world);

  // ---- soil slice: back half of a cylinder, cut face toward camera
  const R = 1.7, H = 1.5;
  const soilGeo = new THREE.CylinderGeometry(R, R * 0.92, H, 64, 1, false, Math.PI / 2, Math.PI);
  const soil = new THREE.Mesh(soilGeo, new THREE.MeshStandardMaterial({ color: C.soilTop, roughness: 1 }));
  soil.position.y = -H / 2;
  soil.receiveShadow = true;
  world.add(soil);

  // cut face with speckles (pebbles / grit) via a canvas texture
  const tex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#4a3322'); grd.addColorStop(1, '#2c1e14');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${150 + Math.random() * 60},${110 + Math.random() * 40},${70 + Math.random() * 30},${0.15 + Math.random() * 0.35})`;
      g.beginPath();
      g.ellipse(Math.random() * 512, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 2, Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // darker top band = topsoil line
    g.fillStyle = 'rgba(20,12,6,0.35)'; g.fillRect(0, 0, 512, 10);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const cutShape = new THREE.Shape();
  cutShape.moveTo(-R, 0); cutShape.lineTo(R, 0); cutShape.lineTo(R * 0.92, -H); cutShape.lineTo(-R * 0.92, -H); cutShape.closePath();
  const cutGeo = new THREE.ShapeGeometry(cutShape);
  // map UVs to the texture
  const cuv = cutGeo.attributes.uv as THREE.BufferAttribute;
  const cpos = cutGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cpos.count; i++) cuv.setXY(i, (cpos.getX(i) + R) / (2 * R), 1 + cpos.getY(i) / H);
  const cut = new THREE.Mesh(cutGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
  world.add(cut);

  // little moss tufts on the top surface
  const tuftMat = new THREE.MeshStandardMaterial({ color: C.leafLight, roughness: 0.9 });
  for (let i = 0; i < 26; i++) {
    const a = Math.PI / 2 + Math.random() * Math.PI;
    const r = 0.5 + Math.random() * (R - 0.6);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.05 + Math.random() * 0.07, 8, 6), tuftMat);
    tuft.scale.y = 0.5;
    tuft.position.set(Math.sin(a) * r, 0.01, Math.cos(a) * r);
    tuft.castShadow = true;
    world.add(tuft);
  }

  // ---- seed (two halves so it can split)
  const SEED_REST = new THREE.Vector3(0, -0.42, 0.06);
  const seed = new THREE.Group();
  const seedMat = new THREE.MeshStandardMaterial({ color: C.seed, roughness: 0.45 });
  const halfGeo = new THREE.SphereGeometry(0.17, 32, 16, 0, Math.PI);
  const halfA = new THREE.Mesh(halfGeo, seedMat);
  const halfB = new THREE.Mesh(halfGeo, seedMat);
  halfB.rotation.y = Math.PI;
  const kernel = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 12), new THREE.MeshStandardMaterial({ color: C.seedInner, roughness: 0.6 }));
  [halfA, halfB, kernel].forEach((m) => { m.castShadow = true; seed.add(m); });
  seed.scale.set(1, 0.72, 0.72);
  seed.rotation.z = 0.5;
  world.add(seed);

  // ---- roots (drawn in front of the cut face so we see the cross-section)
  const zf = 0.07;
  const taproot = growingTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.45, zf), new THREE.Vector3(0.05, -0.7, zf), new THREE.Vector3(-0.04, -0.98, zf), new THREE.Vector3(0.03, -1.32, zf),
    ]), 0.03, 60, C.root);
  world.add(taproot.mesh);
  const laterals: ReturnType<typeof growingTube>[] = [];
  const latDefs: [number, number, number][] = [
    [-0.62, 1, 0.5], [-0.75, -1, 0.45], [-0.9, 1, 0.55], [-1.02, -1, 0.42], [-1.15, 1, 0.3], [-0.55, -1, 0.3],
  ];
  latDefs.forEach(([y, dir, len]) => {
    const tube = growingTube(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, y, zf), new THREE.Vector3(dir * len * 0.4, y - 0.06, zf), new THREE.Vector3(dir * len * 0.8, y - 0.18, zf), new THREE.Vector3(dir * len, y - 0.32, zf),
      ]), 0.014, 30, C.root);
    world.add(tube.mesh);
    laterals.push(tube);
  });
  // tiny root hairs as points near the taproot
  const hairGeo = new THREE.BufferGeometry();
  const hairPos: number[] = [];
  for (let i = 0; i < 140; i++) {
    const y = -0.5 - Math.random() * 0.8;
    hairPos.push((Math.random() - 0.5) * 0.18, y, zf + 0.01);
  }
  hairGeo.setAttribute('position', new THREE.Float32BufferAttribute(hairPos, 3));
  const hairs = new THREE.Points(hairGeo, new THREE.PointsMaterial({ color: C.root, size: 0.018, transparent: true, opacity: 0 }));
  world.add(hairs);

  // ---- stem: emerges from seed, hooks, then straightens and climbs
  const STEM_H = 2.6;
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.42, 0.02),
    new THREE.Vector3(0.02, -0.1, 0.02),
    new THREE.Vector3(-0.06, 0.4, 0),
    new THREE.Vector3(0.08, 1.1, 0),
    new THREE.Vector3(-0.05, 1.8, 0),
    new THREE.Vector3(0.03, STEM_H, 0),
  ]);
  const stem = growingTube(stemCurve, 0.045, 120, C.stem, false);
  stem.mesh.castShadow = true;
  world.add(stem.mesh);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), stem.mesh.material);
  world.add(tip);

  // ---- cotyledons (seed leaves): two round leaves near the surface
  const cotyMat = new THREE.MeshStandardMaterial({ color: C.leafLight, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x24442a, emissiveIntensity: 0.5 });
  const cotyGeo = leafGeometry(0.32, 0.2, 0.6);
  const cotyT = 0.27; // position along stem
  const cotys = [1, -1].map((d) => {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(cotyGeo, cotyMat);
    m.castShadow = true;
    pivot.add(m);
    pivot.userData.dir = d;
    world.add(pivot);
    return pivot;
  });

  // ---- true leaves along the stem
  const leafMat = new THREE.MeshStandardMaterial({ color: C.leaf, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x1f4a2a, emissiveIntensity: 0.7 });
  const leafDefs = [
    { t: 0.42, len: 0.7, yaw: 0.3, start: 0.46 },
    { t: 0.52, len: 0.78, yaw: Math.PI + 0.5, start: 0.52 },
    { t: 0.62, len: 0.72, yaw: 1.9, start: 0.58 },
    { t: 0.71, len: 0.66, yaw: Math.PI + 2.2, start: 0.64 },
    { t: 0.8, len: 0.55, yaw: 0.9, start: 0.69 },
    { t: 0.88, len: 0.45, yaw: Math.PI + 1.2, start: 0.73 },
  ];
  const leaves = leafDefs.map((d) => {
    const pivot = new THREE.Group();
    const m = new THREE.Mesh(leafGeometry(d.len, d.len * 0.36, 0.7), leafMat);
    m.castShadow = true;
    pivot.add(m);
    pivot.position.copy(stemCurve.getPointAt(d.t));
    pivot.rotation.y = d.yaw;
    pivot.userData = d;
    world.add(pivot);
    return pivot;
  });

  // ---- flower: calyx + 5 petals + staminal column
  const flower = new THREE.Group();
  flower.position.copy(stemCurve.getPointAt(1));
  world.add(flower);
  const calyx = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 10), new THREE.MeshStandardMaterial({ color: C.stem, roughness: 0.7 }));
  calyx.rotation.x = Math.PI;
  calyx.position.y = 0.02;
  flower.add(calyx);
  const petalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide, emissive: 0xa02a58, emissiveIntensity: 0.45 });
  const pGeo = petalGeometry();
  const petals = Array.from({ length: 5 }, (_, i) => {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 5) * Math.PI * 2;
    const hinge = new THREE.Group();
    hinge.position.y = 0.08;
    const m = new THREE.Mesh(pGeo, petalMat);
    m.castShadow = true;
    m.rotation.y = Math.PI / 2; // face outward
    hinge.add(m);
    holder.add(hinge);
    flower.add(holder);
    return hinge;
  });
  const column = new THREE.Group();
  const colStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.5, 8), new THREE.MeshStandardMaterial({ color: C.petalDeep }));
  colStem.position.y = 0.25;
  column.add(colStem);
  const pollenMat = new THREE.MeshStandardMaterial({ color: C.stamen, roughness: 0.4, emissive: C.stamen, emissiveIntensity: 0.15 });
  for (let i = 0; i < 18; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), pollenMat);
    const a = i * 2.4;
    d.position.set(Math.cos(a) * 0.035, 0.32 + (i / 18) * 0.15, Math.sin(a) * 0.035);
    column.add(d);
  }
  const stigma = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: C.petalDeep }));
  stigma.position.y = 0.52;
  column.add(stigma);
  column.position.y = 0.06;
  flower.add(column);

  // ---- floating pollen / light motes at bloom
  const motesGeo = new THREE.BufferGeometry();
  const MOTES = 90;
  const motePos = new Float32Array(MOTES * 3);
  const moteSeed = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 4;
    motePos[i * 3 + 1] = Math.random() * 3.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 3;
    moteSeed[i] = Math.random() * 100;
  }
  motesGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(motesGeo, new THREE.PointsMaterial({ color: 0xffd77a, size: 0.035, transparent: true, opacity: 0, depthWrite: false }));
  world.add(motes);

  // ------------------------------------------------------------------
  let progress = 0;
  let target = 0;
  const pointer = new THREE.Vector2();
  const pointerS = new THREE.Vector2();
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();

  function apply(p: number, time: number) {
    // seed drop → rest
    const drop = seg(p, 0.0, 0.14);
    seed.position.set(0, lerp(1.6, SEED_REST.y, drop), lerp(0.4, SEED_REST.z, drop));
    seed.rotation.x = (1 - drop) * 3;
    const swell = seg(p, 0.12, 0.2);
    const split = seg(p, 0.18, 0.32);
    const s = 1 + swell * 0.25;
    seed.scale.set(s, 0.72 * s, 0.72 * s);
    halfA.rotation.z = split * 0.6;
    halfB.rotation.z = -split * 0.6;
    halfA.position.x = -split * 0.04;
    halfB.position.x = split * 0.04;
    // seed coat shrinks away once the plant is established
    const fade = seg(p, 0.5, 0.62);
    seed.visible = fade < 1;
    seed.scale.multiplyScalar(1 - fade * 0.6);

    // roots
    taproot.set(seg(p, 0.18, 0.4));
    laterals.forEach((l, i) => l.set(seg(p, 0.26 + i * 0.03, 0.46 + i * 0.03)));
    (hairs.material as THREE.PointsMaterial).opacity = seg(p, 0.34, 0.46) * 0.8;

    // stem: first 30% of its length by p=0.46 (just above ground), rest by 0.8
    const stemT = lerp(0, 0.3, seg(p, 0.26, 0.46)) + lerp(0, 0.7, seg(p, 0.44, 0.8));
    stem.set(stemT);
    tip.visible = stemT > 0.01 && stemT < 0.99;
    tip.position.copy(stemCurve.getPointAt(Math.max(0.001, stemT)));

    // cotyledons ride with stem until their node exists, then open
    const cotyOpen = easeOutBack(clamp01((p - 0.38) / 0.1));
    const cotyAt = Math.min(stemT, cotyT);
    cotys.forEach((c) => {
      const d = c.userData.dir as number;
      c.position.copy(stemCurve.getPointAt(Math.max(0.001, cotyAt)));
      c.visible = stemT > 0.2;
      c.rotation.set(0, d > 0 ? 0 : Math.PI, 0);
      c.rotateZ(-lerp(0.1, 1.15, cotyOpen));
      const sc = lerp(0.4, 1, cotyOpen) * (1 - seg(p, 0.8, 0.95) * 0.3);
      c.scale.setScalar(sc);
    });

    // true leaves unfurl: scale up and tilt from vertical to ~55°
    leaves.forEach((l, i) => {
      const d = l.userData as (typeof leafDefs)[number];
      const k = easeOutBack(clamp01((p - d.start) / 0.12));
      l.visible = stemT > d.t && k > 0;
      l.scale.setScalar(Math.max(0.001, k));
      l.rotation.set(0, d.yaw + Math.sin(time * 0.9 + i) * 0.04, 0);
      l.rotateX(lerp(-0.1, -0.95, k));
    });

    // bud → bloom
    const bud = seg(p, 0.76, 0.84);
    const bloom = seg(p, 0.84, 0.98);
    flower.visible = bud > 0;
    flower.scale.setScalar(Math.max(0.001, lerp(0.45, 1.3, bud)));
    // nod the open flower toward the viewer, like a real hibiscus
    flower.rotation.set(lerp(0.1, 0.75, bloom), 0.55, 0, 'YXZ');
    petals.forEach((h, i) => {
      // closed: petals point up (wrapped bud). open: lie back past horizontal
      const open = clamp01(bloom * 1.15 - i * 0.03);
      h.rotation.x = 0; h.rotation.z = 0;
      h.rotation.x = lerp(-0.12, -1.55, ease(open));
      h.rotation.z = lerp(0.25, 0, open); // twist unfurl
      h.scale.set(1, lerp(0.75, 1, open), 1);
    });
    column.scale.setScalar(Math.max(0.001, bloom));

    (motes.material as THREE.PointsMaterial).opacity = bloom * 0.9;
    for (let i = 0; i < MOTES; i++) {
      const sd = moteSeed[i];
      motePos[i * 3 + 1] = ((sd * 0.7 + time * 0.12) % 3.5) + 0.3;
      motePos[i * 3] += Math.sin(time + sd) * 0.0015;
    }
    motesGeo.attributes.position.needsUpdate = true;

    // camera: close on the seed → pull back and rise with the plant
    const pull = ease(clamp01(p / 0.95));
    const camY = lerp(0.6, 1.6, ease(seg(p, 0.3, 0.95)));
    const dist = lerp(5.6, 11, pull) * (narrow ? 1.3 : 1);
    const orbit = opts.reducedMotion ? 0.35 : lerp(0.15, 0.6, p) + pointerS.x * 0.18;
    camPos.set(Math.sin(orbit) * dist, camY + 0.6 + pointerS.y * 0.25, Math.cos(orbit) * dist);
    camLook.set(0, lerp(-0.45, 1.15, ease(seg(p, 0.25, 0.95))) + (narrow ? 1.0 : 0), 0);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // whole world sways gently in the "breeze"
    if (!opts.reducedMotion) world.rotation.z = Math.sin(time * 0.6) * 0.008 * p;
  }

  let narrow = false;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the full plant in frame on tall/narrow (mobile) screens
    narrow = w / h < 0.8;
    camera.fov = narrow ? 52 : 35;
    // desktop: push the plant right of centre to leave room for the copy
    if (narrow) camera.clearViewOffset();
    else camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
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
      });
      tex.dispose();
      renderer.dispose();
    },
  };
}
