import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { products } from '../../lib/content';
import walk from './walk.json';
import { Panorama, basis, dirFromUV, project, type View } from './panorama';
import { Life } from './life';
import { festive, festiveOn, huntCode, huntOn, useHunt } from '../festive';
import { waBase } from '../shared';
import { useCart } from '../cart';
import './garden.css';

/**
 * Danielle's enchanted garden walk: a lantern-lit forest path built in Blender
 * (scripts/blender/garden_walk.py), seen like Street View. Each stop is a 360°
 * render; arrows on the path walk you to the next one, a little gardener on the
 * map shows where you are, and tags on her plants open their pages.
 */

type PlantSpot = { slug: string; u: number; v: number; dist: number };
type LinkSpot = { to: number; u: number; v: number };
type GiftSpot = { id: string; u: number; v: number };
type Stop = {
  id: number; x: number; y: number; heading: number; image: string; festiveImage?: string;
  plants: PlantSpot[]; links: LinkSpot[]; gifts: GiftSpot[];
};
type WalkData = { stops: Stop[]; map: { x0: number; x1: number; y0: number; y1: number; path: number[][] } };

const DATA = walk as WalkData;
const STOPS = DATA.stops;
const IMG = (f: string) => `/images/walk/${f}`;
const POSTER = festiveOn ? IMG('walk-poster-festive.jpg') : IMG('walk-poster.jpg');
const POSTER_TALL = festiveOn ? IMG('walk-poster-festive-tall.jpg') : IMG('walk-poster-tall.jpg');
const GIFT_IDS = Array.from(new Set(STOPS.flatMap((s) => s.gifts.map((g) => g.id))));
const NEAR = 5.2; // metres: plants further away than this get no tag
const DEG = Math.PI / 180;
const BASE_FOV = 58 * DEG;
const STEP_MS = 850;
/* fireflies, falling leaves and flickering lights, unless the visitor asked for less motion */
const moving = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* where you are on the walk, kept for this visit: opening a plant and coming back
   returns you to the same spot, looking the same way */
const SAVE_KEY = 'plantaseed-walk';
type Saved = { stop: number; az: number; el: number; fov: number };
function readSaved(): Saved | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(SAVE_KEY) || 'null');
    return v && typeof v.stop === 'number' && v.stop >= 0 && v.stop < STOPS.length ? v : null;
  } catch {
    return null;
  }
}
function writeSaved(v: Saved) {
  try {
    window.sessionStorage.setItem(SAVE_KEY, JSON.stringify(v));
  } catch {
    /* private mode: the walk just starts from the beginning next time */
  }
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string) {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        imageCache.delete(src);
        reject(new Error(`could not load ${src}`));
      };
      img.src = src;
    });
    imageCache.set(src, p);
  }
  return p;
}

/* each stop is rendered at 8192 x 4096; phones and GPUs that can't take a texture
   that big get the 4096 x 2048 copy ("-sm") */
let small: boolean | null = null;
function useSmall() {
  if (small === null) {
    let max = 0;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      max = gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 0;
    } catch {
      max = 0;
    }
    small = max < 8192 || window.matchMedia('(max-width: 760px)').matches;
  }
  return small;
}
/** try each file in turn */
function loadFirst(files: string[]): Promise<HTMLImageElement> {
  const [f, ...rest] = files;
  return loadImage(IMG(f)).catch((e) => (rest.length ? loadFirst(rest) : Promise.reject(e)));
}
const small_ = (f: string) => f.replace('.jpg', '-sm.jpg');

/**
 * a stop's image: its Christmas version in season (if it has one), else the regular one.
 * Every device gets the light 4096 copy first (~1.7 MB, so the walk opens and steps quickly);
 * big screens then swap in the 8192 render once it arrives (see loadHd).
 */
const festiveLoaded = new Set<number>();
function loadStop(s: Stop) {
  const plain = () => loadFirst([small_(s.image), s.image]);
  if (!(huntOn && s.festiveImage)) return plain();
  return loadFirst([small_(s.festiveImage), s.festiveImage]).then(
    (img) => {
      festiveLoaded.add(s.id);
      return img;
    },
    () => plain(),
  );
}
/** the full 8192 render of a stop, for screens that can show it; null where the light copy is all we use */
function loadHd(s: Stop): Promise<HTMLImageElement> | null {
  if (useSmall()) return null;
  // not kept in imageCache: decoded, each is ~130 MB, so only the one on screen should stay
  // in memory (the browser's HTTP cache still makes a second visit quick)
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not load the HD view'));
    img.src = IMG(festiveLoaded.has(s.id) && s.festiveImage ? s.festiveImage : s.image);
  });
}
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function HuntPanel({ found, onClose }: { found: number; onClose: () => void }) {
  const code = huntCode();
  const msg = `Hi Danielle! I found all ${GIFT_IDS.length} presents hidden in your garden 🎁 My code is ${code}.`;
  return (
    <div className="ps-hunt-win" role="dialog" aria-label="You found all the presents">
      <p className="ps-hunt-win-kicker">{found} of {GIFT_IDS.length} found</p>
      <h3>You found every present!</h3>
      <p>
        Your prize: <strong>{festive.huntPrize}</strong>. Send Danielle your code on WhatsApp to claim it.
      </p>
      <p className="ps-hunt-code">{code}</p>
      <a className="ps-btn ps-btn--wa" href={`${waBase}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">
        Claim on WhatsApp
      </a>
      <button type="button" className="ps-hunt-close" onClick={onClose}>
        Keep exploring
      </button>
    </div>
  );
}

/** the little gardener on the map, in a straw hat, legs swinging while walking */
function Gardener() {
  return (
    <svg className="ps-walk-man" viewBox="0 0 24 36" aria-hidden="true">
      <ellipse cx="12" cy="34" rx="6" ry="1.6" fill="rgba(0,0,0,0.25)" />
      <g className="ps-walk-leg ps-walk-leg--l"><rect x="8.6" y="21" width="3" height="11" rx="1.5" fill="#3b2a1c" /></g>
      <g className="ps-walk-leg ps-walk-leg--r"><rect x="12.4" y="21" width="3" height="11" rx="1.5" fill="#4a3424" /></g>
      <rect x="7.5" y="11" width="9" height="12" rx="3.5" fill="#3f7a1f" />
      <circle cx="12" cy="8" r="3.6" fill="#e2b48c" />
      <ellipse cx="12" cy="5.6" rx="7" ry="1.6" fill="#e9c46a" />
      <path d="M8.6 5.6 Q12 0.6 15.4 5.6 Z" fill="#e9c46a" />
    </svg>
  );
}

export default function GardenWalk() {
  const saved = useMemo(readSaved, []);
  const [mode, setMode] = useState<'poster' | 'loading' | 'walk'>(saved ? 'loading' : 'poster');
  const [failed, setFailed] = useState(false);
  const [stopId, setStopId] = useState(saved ? saved.stop : 0);
  const [walking, setWalking] = useState(false);
  const hunt = useHunt(GIFT_IDS.length);
  const [showWin, setShowWin] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number>();
  const say = (msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3500);
  };
  const { add, qtyOf, setOpen } = useCart();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const coneRef = useRef<SVGGElement>(null);
  const panoRef = useRef<Panorama | null>(null);
  const lifeCanvasRef = useRef<HTMLCanvasElement>(null);
  const lifeRef = useRef<Life | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const onScreenRef = useRef(true);
  const viewRef = useRef<View>(
    saved ? { az: saved.az, el: saved.el, fov: saved.fov } : { az: STOPS[0].heading * DEG, el: -4 * DEG, fov: BASE_FOV },
  );
  const stopRef = useRef(saved ? saved.stop : 0);
  const busyRef = useRef(false);
  const dirtyRef = useRef(true);

  const stop = STOPS[stopId];
  const plantBySlug = useMemo(() => new Map(products.filter((p) => p.available).map((p) => [p.slug, p])), []);
  const tags = stop.plants.filter((p) => p.dist <= NEAR && plantBySlug.has(p.slug));
  const [, setLoadedTick] = useState(0);
  const gifts = huntOn && festiveLoaded.has(stopId) ? stop.gifts : [];
  const allPlants = useMemo(() => {
    const seen: string[] = [];
    for (const s of STOPS) for (const p of s.plants) if (!seen.includes(p.slug) && plantBySlug.has(p.slug)) seen.push(p.slug);
    return seen.map((slug) => plantBySlug.get(slug)!);
  }, [plantBySlug]);

  const findGift = (id: string) => {
    if (hunt.mark(id) && hunt.found.length + 1 >= GIFT_IDS.length) setShowWin(true);
  };

  /* ---------- the render loop: draw the view, then pin tags and arrows to it ---------- */
  useEffect(() => {
    if (mode !== 'walk') return;
    let raf = 0;
    const alive = moving();
    // only animate while the walk is on screen
    const io = new IntersectionObserver(([e]) => (onScreenRef.current = e.isIntersecting));
    if (stageRef.current) io.observe(stageRef.current);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const pano = panoRef.current;
      const animate = alive && onScreenRef.current;
      if (!pano || (!dirtyRef.current && !animate)) return;
      const moved = dirtyRef.current;
      dirtyRef.current = false;
      pano.resize();
      const v = viewRef.current;
      pano.time = animate ? now / 1000 : 0;
      pano.draw(v);
      const b = basis(v, pano.aspect);
      if (animate) lifeRef.current?.frame(now, b, busyRef.current ? Math.max(0, 1 - pano.mix * 2) : 1);
      if (!moved) return;
      const heading = STOPS[stopRef.current].heading * DEG;
      const layer = tagsRef.current;
      const W = layer?.clientWidth || 1, H = layer?.clientHeight || 1;
      const labels: { el: HTMLElement; x: number; y: number }[] = [];
      layer?.querySelectorAll<HTMLElement>('[data-u]').forEach((el) => {
        const at = busyRef.current ? null : project(dirFromUV(+el.dataset.u!, +el.dataset.v!, heading), b, 'wide' in el.dataset);
        if (!at) {
          el.style.visibility = 'hidden';
          return;
        }
        el.style.visibility = 'visible';
        el.style.left = `${at.x * 100}%`;
        el.style.top = `${at.y * 100}%`;
        if (el.classList.contains('ps-gtour-tag')) labels.push({ el, x: at.x * W, y: at.y * H });
      });
      // plants close together (the hanging baskets) would cover each other's tags:
      // stack any that overlap, top to bottom, so every one can be tapped
      const placed: { l: number; r: number; t: number; b: number }[] = [];
      for (const t of labels.sort((p, q) => p.y - q.y)) {
        const w = t.el.offsetWidth, h = t.el.offsetHeight;
        const l = t.x - 19, r = l + w; // matches the tag's translate(-19px, -50%)
        let y = t.y;
        for (const p of placed) {
          if (l < p.r && r > p.l && y - h / 2 < p.b && y + h / 2 > p.t) y = p.b + h / 2 - 10;
        }
        placed.push({ l, r, t: y - h / 2 + 12, b: y + h / 2 - 12 });
        if (y !== t.y) t.el.style.top = `${y}px`;
      }
      coneRef.current?.setAttribute('transform', `rotate(${(-v.az / DEG).toFixed(1)})`);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [mode]);

  useEffect(() => {
    dirtyRef.current = true;
  }, [stopId, tags.length, gifts.length, hunt.found.length]);

  useEffect(() => {
    if (mode !== 'walk') return;
    const save = () => writeSaved({ stop: stopRef.current, ...viewRef.current });
    save();
    window.addEventListener('pagehide', save);
    return () => {
      save();
      window.removeEventListener('pagehide', save);
    };
  }, [mode, stopId]);

  /* ---------- start: load the first stop, then set up WebGL once its canvas is on the page ---------- */
  const firstImg = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (mode !== 'loading') return;
    let on = true;
    setFailed(false);
    loadStop(STOPS[stopRef.current])
      .then((img) => {
        if (!on) return;
        firstImg.current = img;
        setMode('walk');
        setLoadedTick((n) => n + 1);
      })
      .catch(() => {
        if (on) {
          setFailed(true);
          setMode('poster');
        }
      });
    return () => {
      on = false;
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'walk' || panoRef.current || !firstImg.current || !canvasRef.current) return;
    const first = STOPS[stopRef.current];
    try {
      const pano = new Panorama(canvasRef.current);
      pano.setImage('A', firstImg.current, first.heading * DEG);
      sharpen(first);
      panoRef.current = pano;
      if (lifeCanvasRef.current && moving()) {
        lifeRef.current = new Life(lifeCanvasRef.current);
        lifeRef.current.reset(first.id, performance.now());
      }
      dirtyRef.current = true;
      first.links.forEach((l) => loadStop(STOPS[l.to]).catch(() => {}));
    } catch {
      setFailed(true);
      setMode('poster');
    }
  }, [mode]);

  useEffect(() => {
    const onResize = () => (dirtyRef.current = true);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /** swap the HD render in for the light copy once it arrives, if we're still standing there */
  const sharpen = (s: Stop) => {
    loadHd(s)
      ?.then((img) => {
        const pano = panoRef.current;
        if (!pano || stopRef.current !== s.id || busyRef.current) return;
        pano.setImage('A', img, s.heading * DEG);
        dirtyRef.current = true;
      })
      .catch(() => {});
  };

  /* ---------- walking to another stop ---------- */
  const goTo = useCallback(async (to: number) => {
    const pano = panoRef.current;
    if (!pano || busyRef.current || to === stopRef.current || to < 0 || to >= STOPS.length) return;
    busyRef.current = true;
    setWalking(true);
    setPicked(null);
    dirtyRef.current = true;
    try {
      const from = STOPS[stopRef.current];
      const target = STOPS[to];
      const img = await loadStop(target);
      pano.setImage('B', img, target.heading * DEG);
      // face the way we're walking, then step forward while the next view fades in
      const v = viewRef.current;
      const az0 = v.az;
      const azTo = Math.atan2(target.y - from.y, target.x - from.x);
      const dAz = wrap(azTo - az0) * (Math.abs(to - stopRef.current) === 1 ? 1 : 0.6);
      const el0 = v.el;
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const t = Math.min(1, (now - t0) / STEP_MS);
          v.az = az0 + dAz * ease(Math.min(1, t / 0.45));
          v.el = el0 + (-4 * DEG - el0) * ease(Math.min(1, t / 0.45));
          v.fov = BASE_FOV * (1 - 0.16 * Math.sin(Math.PI * t));
          pano.mix = ease(Math.max(0, (t - 0.2) / 0.8));
          dirtyRef.current = true;
          if (t < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      pano.swap();
      lifeRef.current?.reset(to, performance.now());
      v.fov = BASE_FOV;
      stopRef.current = to;
      setStopId(to);
      sharpen(target);
      target.links.forEach((l) => loadStop(STOPS[l.to]).catch(() => {}));
    } catch {
      // the next view didn't load (offline, or not uploaded yet): stay here and say so
      say("That part of the path didn't load. Please try again in a moment.");
    } finally {
      busyRef.current = false;
      setWalking(false);
      dirtyRef.current = true;
    }
  }, []);

  /* ---------- looking around: drag, wheel/pinch to zoom, arrow keys ---------- */
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const pinch = useRef<{ d: number; fov: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pressAt = useRef<{ x: number; y: number } | null>(null);

  const look = (dx: number, dy: number) => {
    const v = viewRef.current;
    const h = canvasRef.current?.clientHeight || 500;
    const k = v.fov / h;
    v.az += dx * k;
    v.el = Math.max(-70 * DEG, Math.min(60 * DEG, v.el + dy * k));
    dirtyRef.current = true;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    const pano = panoRef.current;
    if (lifeRef.current && pano) {
      const at = pointerIn(e);
      lifeRef.current.burst(at.x, at.y, basis(viewRef.current, pano.aspect), canvasRef.current!.clientWidth, canvasRef.current!.clientHeight);
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pressAt.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: viewRef.current.fov };
      drag.current = null;
    } else {
      drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const pointerIn = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (lifeRef.current && e.pointerType === 'mouse') lifeRef.current.pointer = pointerIn(e);
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      viewRef.current.fov = Math.max(35 * DEG, Math.min(95 * DEG, pinch.current.fov * (pinch.current.d / Math.max(1, d))));
      dirtyRef.current = true;
      return;
    }
    const g = drag.current;
    if (!g || g.id !== e.pointerId || busyRef.current) return;
    look(e.clientX - g.x, e.clientY - g.y);
    g.x = e.clientX;
    g.y = e.clientY;
  };
  /** a tap (not a drag) close to a hidden present counts: they're small and often low in the view */
  const tapNearGift = (x: number, y: number) => {
    let best: { id: string; d: number } | null = null;
    tagsRef.current?.querySelectorAll<HTMLElement>('.ps-hunt-gift[data-gift]').forEach((el) => {
      if (el.style.visibility !== 'visible') return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      if (d < 110 && (!best || d < best.d)) best = { id: el.dataset.gift!, d };
    });
    if (best) findGift((best as { id: string }).id);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = pressAt.current;
    if (p && e.type === 'pointerup' && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) tapNearGift(e.clientX, e.clientY);
    pressAt.current = null;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    const v = viewRef.current;
    v.fov = Math.max(35 * DEG, Math.min(95 * DEG, v.fov * (1 + e.deltaY * 0.0012)));
    dirtyRef.current = true;
  };
  /** the link most in front of where you're looking */
  const ahead = () => {
    const s = STOPS[stopRef.current];
    let best: number | null = null;
    let bestD = Infinity;
    for (const l of s.links) {
      const t = STOPS[l.to];
      const d = Math.abs(wrap(Math.atan2(t.y - s.y, t.x - s.x) - viewRef.current.az));
      if (d < bestD) {
        bestD = d;
        best = l.to;
      }
    }
    return bestD < Math.PI / 2 ? best : null;
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') look(-40, 0);
    else if (e.key === 'ArrowRight') look(40, 0);
    else if (e.key === 'ArrowUp') {
      const to = ahead();
      if (to !== null) goTo(to);
    } else return;
    e.preventDefault();
  };

  /* ---------- the map ---------- */
  const M = DATA.map;
  // fit the long, thin path into a small corner map
  const mk = Math.min(150 / (M.x1 - M.x0), 170 / (M.y1 - M.y0));
  const MW = Math.round((M.x1 - M.x0) * mk);
  const MH = Math.round((M.y1 - M.y0) * mk);
  const mx = (x: number) => ((x - M.x0) / (M.x1 - M.x0)) * MW;
  const my = (y: number) => ((M.y1 - y) / (M.y1 - M.y0)) * MH;
  const pathD = M.path.map(([x, y], i) => `${i ? 'L' : 'M'}${mx(x).toFixed(1)} ${my(y).toFixed(1)}`).join(' ');

  return (
    <section className="ps-gtour ps-walk" id="garden" aria-label="Garden walk">
      <div className="ps-gtour-stage ps-walk-stage ps-rv" data-mode={mode} ref={stageRef}>
        {mode === 'walk' ? (
          <>
            <canvas
              ref={canvasRef}
              className="ps-walk-canvas"
              tabIndex={0}
              aria-label={`Stop ${stopId + 1} of ${STOPS.length} on Danielle's garden walk. Drag to look around; press the up arrow to walk on.`}
              onPointerDown={(e) => {
                setPicked(null);
                onPointerDown(e);
              }}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={() => lifeRef.current && (lifeRef.current.pointer = null)}
              onWheel={onWheel}
              onKeyDown={onKey}
            />
            <canvas ref={lifeCanvasRef} className="ps-walk-life" aria-hidden="true" />
            <div className="ps-walk-tags" ref={tagsRef}>
              {stop.links.map((l) => (
                <button
                  key={`link-${stopId}-${l.to}`}
                  type="button"
                  className={`ps-walk-arrow${l.to < stopId ? ' ps-walk-arrow--back' : ''}`}
                  data-u={l.u}
                  data-v={l.v}
                  onClick={() => goTo(l.to)}
                  aria-label={l.to > stopId ? 'Walk on along the path' : 'Walk back along the path'}
                >
                  <svg viewBox="0 0 40 24" aria-hidden="true"><path d="M4 20 L20 6 L36 20" /></svg>
                </button>
              ))}
              {tags.map((p) => {
                const plant = plantBySlug.get(p.slug)!;
                return (
                  <button
                    key={`plant-${stopId}-${p.slug}`}
                    type="button"
                    className="ps-gtour-tag"
                    data-u={p.u}
                    data-v={p.v}
                    data-picked={picked === p.slug ? '' : undefined}
                    onClick={() => setPicked(picked === p.slug ? null : p.slug)}
                    aria-label={`${plant.title}, ${plant.currency} ${plant.price}: show details`}
                  >
                    <span className="ps-gtour-dot" aria-hidden="true" />
                    <span className="ps-gtour-label">
                      {plant.title}
                      <em>{plant.currency} {plant.price}</em>
                    </span>
                  </button>
                );
              })}
              {gifts.map((g) => {
                const got = hunt.found.includes(g.id);
                return (
                  <button
                    key={`gift-${stopId}-${g.id}`}
                    type="button"
                    className={`ps-hunt-gift${got ? ' is-found' : ''}`}
                    data-u={g.u}
                    data-v={g.v}
                    data-wide=""
                    data-gift={got ? undefined : g.id}
                    aria-label={got ? 'Present, found' : 'Hidden present'}
                    onClick={() => findGift(g.id)}
                  >
                    {got ? <span aria-hidden="true">★</span> : null}
                  </button>
                );
              })}
            </div>

            <div className="ps-walk-map" aria-label={`Map: you are at stop ${stopId + 1} of ${STOPS.length}`}>
              <svg viewBox={`-6 -6 ${MW + 12} ${MH + 12}`} width={MW + 12} height={MH + 12}>
                <path d={pathD} className="ps-walk-map-path" />
                <ellipse cx={mx(0.55)} cy={my(28.75)} rx={(2.1 / (M.x1 - M.x0)) * MW} ry={(1.5 / (M.y1 - M.y0)) * MH} className="ps-walk-map-pool" />
                {STOPS.map((s) => (
                  <circle
                    key={s.id}
                    cx={mx(s.x)}
                    cy={my(s.y)}
                    r={s.id === stopId ? 0 : 4}
                    className="ps-walk-map-stop"
                    onClick={() => goTo(s.id)}
                    role="button"
                    aria-label={`Go to stop ${s.id + 1}`}
                  />
                ))}
              </svg>
              <div
                className={`ps-walk-me${walking ? ' is-walking' : ''}`}
                style={{ left: `${((mx(stop.x) + 6) / (MW + 12)) * 100}%`, top: `${((my(stop.y) + 6) / (MH + 12)) * 100}%` }}
              >
                <svg className="ps-walk-cone" viewBox="-30 -30 60 60" aria-hidden="true">
                  <g ref={coneRef}>
                    <path d="M0 0 L26 -11 A28 28 0 0 1 26 11 Z" />
                  </g>
                </svg>
                <Gardener />
              </div>
            </div>

            {picked && plantBySlug.has(picked) ? (() => {
              const plant = plantBySlug.get(picked)!;
              const qty = qtyOf(plant.slug);
              return (
                <div className="ps-walk-card" role="dialog" aria-label={plant.title}>
                  <button type="button" className="ps-walk-card-x" onClick={() => setPicked(null)} aria-label="Close">×</button>
                  <img src={plant.image} alt={plant.title} />
                  <div className="ps-walk-card-body">
                    <h3>{plant.title}</h3>
                    <p className="ps-walk-card-price">{plant.currency} {plant.price}</p>
                    <p className="ps-walk-card-desc">{plant.description}</p>
                    <div className="ps-walk-card-actions">
                      <button type="button" className="ps-btn" onClick={() => add(plant)}>
                        {qty ? `Add another (${qty} in basket)` : 'Add to basket'}
                      </button>
                      {qty ? (
                        <button type="button" className="ps-walk-card-link" onClick={() => setOpen(true)}>View basket</button>
                      ) : null}
                      <Link className="ps-walk-card-link" to={`/plants/${plant.slug}`}>See details</Link>
                    </div>
                  </div>
                </div>
              );
            })() : null}
            {notice ? <p className="ps-walk-notice" role="status">{notice}</p> : null}
            <p className="ps-walk-count" aria-live="polite">
              Stop {stopId + 1} of {STOPS.length}
            </p>
            <div className="ps-walk-steps">
              <button type="button" onClick={() => goTo(stopId - 1)} disabled={stopId === 0 || walking} aria-label="Previous stop">‹</button>
              <button type="button" onClick={() => goTo(stopId + 1)} disabled={stopId === STOPS.length - 1 || walking} aria-label="Next stop">›</button>
            </div>
            <p className="ps-gtour-hint">Drag to look around · tap the arrows to walk · tap a plant to see it{huntOn ? ' · tap a gold present' : ''}</p>
            {huntOn ? (
              <p className="ps-hunt-count" aria-live="polite">
                <span aria-hidden="true">🎁</span> {hunt.found.filter((id) => GIFT_IDS.includes(id)).length} of {GIFT_IDS.length} presents found
                {hunt.done && !showWin ? <button type="button" onClick={() => setShowWin(true)}>See your prize</button> : null}
              </p>
            ) : null}
            {showWin ? <HuntPanel found={hunt.found.length} onClose={() => setShowWin(false)} /> : null}
          </>
        ) : (
          <>
            <picture>
              <source media="(max-width: 760px)" srcSet={POSTER_TALL} />
              <img
                onClick={mode === 'poster' ? () => setMode('loading') : undefined}
                className="ps-gtour-poster ps-gtour-poster--tap"
                src={POSTER}
                alt="The start of Danielle's garden walk: a stepping-stone path under a lantern-lit wooden arch into a misty evening forest"
                loading="lazy"
              />
            </picture>
            <button type="button" className="ps-btn ps-gtour-cta" onClick={() => setMode('loading')} disabled={mode === 'loading'}>
              {mode === 'loading' ? 'Opening the garden…' : huntOn ? 'Start the present hunt' : 'Start the garden walk'}
            </button>
            {failed ? <p className="ps-gtour-note">The walk isn't available on this device, but every plant is listed below.</p> : null}
          </>
        )}
      </div>

      {huntOn ? (
        <div className="ps-wrap ps-hunt-intro">
          <h2>{festive.huntTitle}</h2>
          <p>
            Walk the path and look all around: under the arch, by the hanging baskets, near the palm and by the pool. Tap
            each gold present you spot. Find all {GIFT_IDS.length} and you win <strong>{festive.huntPrize}</strong>.
          </p>
        </div>
      ) : null}
      <div className="ps-wrap">
        <h2 className="ps-gtour-listh">The plants along the path</h2>
        <ul className="ps-gtour-list" aria-label="Plants along the garden walk">
          {allPlants.map((p) => (
            <li key={p.slug}>
              <Link to={`/plants/${p.slug}`}>
                {p.title}
                <em>{p.currency} {p.price}</em>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
