/**
 * The garden's living layer, drawn over the 360° render: fireflies that drift and
 * blink around each stop (and scatter from your cursor or finger), and the odd leaf
 * or petal falling through the evening air. Everything lives in the garden's own
 * directions (azimuth / elevation), so it stays put in the scene as you look around.
 */
import { toScreen, type Basis } from './panorama';

const DEG = Math.PI / 180;

/** a small seeded random, so a stop always has the same fireflies */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Fly = {
  az: number; el: number; size: number; // home, and how near it is (bigger = nearer)
  wa: number; we: number; pa: number; pe: number; // wander speeds and phases
  blink: number; bp: number;
  oa: number; oe: number; // pushed away by the pointer, easing back home
};
type Leaf = { az: number; el: number; vel: number; sway: number; ph: number; spin: number; size: number; color: string };

const LEAF_COLORS = ['#7fae4b', '#a7c957', '#d9a441', '#e88fa6', '#f2c4d0', '#5f8f3a'];

export class Life {
  private ctx: CanvasRenderingContext2D;
  private glow: HTMLCanvasElement;
  private flies: Fly[] = [];
  private leaves: Leaf[] = [];
  private born = 0;
  private last = 0;
  private rand = rng(7);
  /** where the pointer is over the scene, in CSS px; null when it's away */
  pointer: { x: number; y: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    // one soft glow sprite, stamped for every firefly
    const g = document.createElement('canvas');
    g.width = g.height = 64;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 252, 214, 1)');
    grad.addColorStop(0.12, 'rgba(240, 255, 150, 0.95)');
    grad.addColorStop(0.35, 'rgba(200, 240, 90, 0.35)');
    grad.addColorStop(1, 'rgba(160, 220, 60, 0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 64, 64);
    this.glow = g;
  }

  /** a new stop: its own fireflies, fading in */
  reset(stop: number, now: number) {
    const r = rng(1000 + stop * 97);
    this.flies = Array.from({ length: 70 }, () => ({
      az: r() * 2 * Math.PI,
      el: (-22 + r() * 34) * DEG,
      size: 0.35 + r() ** 2 * 0.9,
      wa: 0.15 + r() * 0.35, we: 0.2 + r() * 0.4, pa: r() * 10, pe: r() * 10,
      blink: 0.6 + r() * 1.4, bp: r() * 10,
      oa: 0, oe: 0,
    }));
    this.born = now;
  }

  /** a tap or click: fireflies near it scatter */
  burst(x: number, y: number, b: Basis, w: number, h: number) {
    this.push(x, y, b, w, h, 170, 0.22);
  }

  private push(x: number, y: number, b: Basis, w: number, h: number, radius: number, strength: number) {
    const k = (2 * Math.atan(b.tanY)) / h; // radians per CSS px, roughly
    for (const f of this.flies) {
      const at = this.at(f.az + f.oa, f.el + f.oe, b);
      if (!at) continue;
      const sx = ((at.x + 1) / 2) * w, sy = ((1 - at.y) / 2) * h;
      const dx = sx - x, dy = sy - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.01) continue;
      const s = strength * (1 - d / radius);
      // screen right is -azimuth, screen down is -elevation
      f.oa -= (dx / d) * s * radius * k;
      f.oe -= (dy / d) * s * radius * k;
    }
  }

  private at(az: number, el: number, b: Basis) {
    const ce = Math.cos(el);
    return toScreen([ce * Math.cos(az), ce * Math.sin(az), Math.sin(el)], b);
  }

  /** draw one frame; `alpha` fades everything while walking between stops */
  frame(now: number, b: Basis, alpha: number) {
    const cv = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    const t = now / 1000;
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const fade = alpha * Math.min(1, (now - this.born) / 900);
    if (fade <= 0.01) return;

    // the pointer gently shoos nearby fireflies; they drift back home afterwards
    if (this.pointer) this.push(this.pointer.x, this.pointer.y, b, w, h, 110, 1.6 * dt);
    const unit = h / 900;
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flies) {
      f.oa *= 1 - 0.35 * dt;
      f.oe *= 1 - 0.35 * dt;
      const az = f.az + f.oa + Math.sin(t * f.wa + f.pa) * 0.05 + Math.sin(t * f.wa * 2.7 + f.pe) * 0.015;
      const el = f.el + f.oe + Math.sin(t * f.we + f.pe) * 0.03;
      const at = this.at(az, el, b);
      if (!at || Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1) continue;
      // a slow pulse with a sharper flash on top, like the real thing
      const pulse = Math.max(0, Math.sin(t * f.blink + f.bp));
      const a = fade * (0.15 + 0.85 * pulse ** 3);
      const r = (10 + 26 * f.size) * unit * (0.7 + 0.3 * pulse);
      ctx.globalAlpha = a;
      ctx.drawImage(this.glow, ((at.x + 1) / 2) * w - r, ((1 - at.y) / 2) * h - r, r * 2, r * 2);
    }

    // leaves and petals: a few at a time, drifting down in front of you
    ctx.globalCompositeOperation = 'source-over';
    const viewAz = Math.atan2(b.f[1], b.f[0]);
    if (this.leaves.length < 7 && this.rand() < dt * 0.9) {
      const r = this.rand;
      this.leaves.push({
        az: viewAz + (r() - 0.5) * 1.6, el: (24 + r() * 14) * DEG,
        vel: (2.2 + r() * 2.5) * DEG, sway: (2 + r() * 4) * DEG, ph: r() * 10,
        spin: 0.8 + r() * 2, size: 0.6 + r() * 0.8,
        color: LEAF_COLORS[Math.floor(r() * LEAF_COLORS.length)],
      });
    }
    this.leaves = this.leaves.filter((l) => {
      l.el -= l.vel * dt;
      l.az += Math.sin(t * 0.9 + l.ph) * l.sway * dt;
      if (l.el < -40 * DEG) return false;
      const at = this.at(l.az + Math.sin(t * 1.3 + l.ph) * 0.03, l.el, b);
      if (!at) return true;
      const x = ((at.x + 1) / 2) * w, y = ((1 - at.y) / 2) * h;
      const s = 7 * l.size * unit * 1.6;
      ctx.save();
      ctx.globalAlpha = fade * 0.85;
      ctx.translate(x, y);
      ctx.rotate(t * l.spin + l.ph);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * l.spin * 1.4 + l.ph))); // tumbling
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    });
    ctx.globalAlpha = 1;
  }
}
