/**
 * A tiny 360° viewer for the garden walk: draws an equirectangular render (from
 * Blender, see scripts/blender/garden_walk.py) seen from a given direction, and
 * cross-fades to the next one while nudging forward, like stepping along a path.
 *
 * Directions are in the garden's own frame: azimuth in radians, counter-clockwise
 * from +x (Blender's top view), elevation up from the horizon. Each render's centre
 * column faces that stop's `heading`; u runs left→right, v top→bottom.
 */

const VERT = `
attribute vec2 p;
varying vec2 vNdc;
void main() { vNdc = p; gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
varying vec2 vNdc;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
uniform float uHeadA;
uniform float uHeadB;
uniform vec3 uF;
uniform vec3 uR;
uniform vec3 uU;
uniform vec2 uTan;
uniform float uTime;
const float PI = 3.14159265;
vec2 equirect(vec3 w, float head) {
  float az = atan(w.y, w.x);
  float el = asin(clamp(w.z, -1.0, 1.0));
  return vec2(fract(0.5 - (az - head) / (2.0 * PI)), 0.5 - el / PI);
}
void main() {
  vec3 w = normalize(uF + uR * vNdc.x * uTan.x + uU * vNdc.y * uTan.y);
  vec4 a = texture2D(uA, equirect(w, uHeadA));
  vec4 b = texture2D(uB, equirect(w, uHeadB));
  vec4 c = mix(a, b, uMix);
  // lanterns and fairy lights breathe: the brightest warm pixels flicker a little,
  // each patch of the scene on its own beat (smooth in direction, so no seams)
  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  float warm = clamp((c.r - c.b) * 2.5, 0.0, 1.0);
  float lit = smoothstep(0.6, 0.9, luma) * (0.4 + 0.6 * warm);
  float f = sin(uTime * 2.3 + dot(w, vec3(23.0, 17.0, 31.0))) * sin(uTime * 3.9 + dot(w, vec3(-13.0, 29.0, 7.0)));
  c.rgb *= 1.0 + lit * 0.16 * f;
  gl_FragColor = c;
}
`;

export type View = { az: number; el: number; fov: number };

export type Basis = { f: number[]; r: number[]; u: number[]; tanX: number; tanY: number };

export function basis(v: View, aspect: number): Basis {
  const ca = Math.cos(v.az), sa = Math.sin(v.az), ce = Math.cos(v.el), se = Math.sin(v.el);
  const tanY = Math.tan(v.fov / 2);
  return {
    f: [ce * ca, ce * sa, se],
    r: [sa, -ca, 0],
    u: [-ca * se, -sa * se, ce],
    tanX: tanY * aspect,
    tanY,
  };
}

/** a point in a stop's render (u, v) as a world direction */
export function dirFromUV(u: number, v: number, heading: number): number[] {
  const az = heading + (0.5 - u) * 2 * Math.PI;
  const el = (0.5 - v) * Math.PI;
  return [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
}

/** where a world direction lands on screen, in -1..1 from the centre (y up); null if behind */
export function toScreen(dir: number[], b: Basis): { x: number; y: number } | null {
  const dz = dir[0] * b.f[0] + dir[1] * b.f[1] + dir[2] * b.f[2];
  if (dz <= 0.05) return null;
  const dx = dir[0] * b.r[0] + dir[1] * b.r[1] + dir[2] * b.r[2];
  const dy = dir[0] * b.u[0] + dir[1] * b.u[1] + dir[2] * b.u[2];
  return { x: dx / dz / b.tanX, y: dy / dz / b.tanY };
}

/**
 * where a world direction lands on screen, in 0..1 from the top-left; null if behind
 * or off screen. `wide` keeps points right up to the edge (a present lying low on the
 * ground is still worth tapping); otherwise labelled tags stay well inside the view,
 * since one cut off at the edge can't be tapped.
 */
export function project(dir: number[], b: Basis, wide = false): { x: number; y: number } | null {
  const at = toScreen(dir, b);
  if (!at) return null;
  const { x, y } = at;
  if (wide ? Math.abs(x) > 0.98 || Math.abs(y) > 0.97 : Math.abs(x) > 0.9 || y < -0.78 || y > 0.9) return null;
  return { x: (x + 1) / 2, y: (1 - y) / 2 };
}

export class Panorama {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private texA: WebGLTexture;
  private texB: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  headA = 0;
  headB = 0;
  mix = 0;
  time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    this.prog = prog;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uA', 'uB', 'uMix', 'uHeadA', 'uHeadB', 'uF', 'uR', 'uU', 'uTan', 'uTime']) this.loc[n] = gl.getUniformLocation(prog, n);
    this.texA = this.makeTex();
    this.texB = this.makeTex();
    gl.uniform1i(this.loc.uA, 0);
    gl.uniform1i(this.loc.uB, 1);
  }

  private makeTex() {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([20, 30, 24]));
    return t;
  }

  /** put an image in slot A (what's shown) or B (what we're walking into) */
  setImage(slot: 'A' | 'B', img: HTMLImageElement, heading: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, slot === 'A' ? this.texA : this.texB);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    if (slot === 'A') this.headA = heading;
    else this.headB = heading;
  }

  /** after a cross-fade: B becomes the current image */
  swap() {
    [this.texA, this.texB] = [this.texB, this.texA];
    this.headA = this.headB;
    this.mix = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  get aspect() {
    return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
  }

  draw(view: View) {
    const gl = this.gl;
    const b = basis(view, this.aspect);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texA);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texB);
    gl.uniform1f(this.loc.uMix, this.mix);
    gl.uniform1f(this.loc.uHeadA, this.headA);
    gl.uniform1f(this.loc.uHeadB, this.headB);
    gl.uniform3fv(this.loc.uF, b.f);
    gl.uniform3fv(this.loc.uR, b.r);
    gl.uniform3fv(this.loc.uU, b.u);
    gl.uniform2f(this.loc.uTan, b.tanX, b.tanY);
    gl.uniform1f(this.loc.uTime, this.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
