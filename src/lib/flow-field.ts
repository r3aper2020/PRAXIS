/**
 * A small incompressible fluid (Stam's "stable fluids") on a coarse grid that
 * covers the viewport. The pointer stirs it; the particle shaders read the
 * resulting displacement field in screen space, so every layer and every form
 * moves like it is suspended in the same water.
 *
 * Grid cells are square on screen. Velocities are kept in cells per second;
 * the displacement written out for the shader is in NDC units (-1..1).
 */
import { DataUtils } from 'three';

export interface Brush {
  /** Pointer position in NDC. */
  x: number;
  y: number;
  /** Pointer velocity in NDC per second. */
  vx: number;
  vy: number;
  active: boolean;
}

const JACOBI = 18;
/** Brush radius as a fraction of the viewport width. */
const RADIUS = 0.085;
/** How much of the pointer's speed the water near it takes on. */
const DRAG = 0.5;
/** Flow dies off over roughly this many seconds. */
const VISCOUS = 0.9;
/** Carried particles drift home over roughly this many seconds. */
const RESTORE = 0.55;
/** Largest displacement, as a fraction of the viewport width. */
const MAX_SHIFT = 0.14;

export class FlowField {
  readonly w: number;
  readonly h: number;
  private readonly stride: number;
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  private readonly u0: Float32Array;
  private readonly v0: Float32Array;
  private readonly p: Float32Array;
  private readonly div: Float32Array;
  private readonly dx: Float32Array;
  private readonly dy: Float32Array;
  /** True while anything in the field is still moving. */
  live = false;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.stride = w + 2;
    const n = (w + 2) * (h + 2);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.u0 = new Float32Array(n);
    this.v0 = new Float32Array(n);
    this.p = new Float32Array(n);
    this.div = new Float32Array(n);
    this.dx = new Float32Array(n);
    this.dy = new Float32Array(n);
  }

  step(dt: number, brush: Brush) {
    const { w, h, stride: S, u, v, u0, v0, dx, dy } = this;

    // Stir: cells under the brush take on part of the pointer's velocity.
    if (brush.active) {
      const cx = (brush.x * 0.5 + 0.5) * w + 0.5;
      const cy = (brush.y * 0.5 + 0.5) * h + 0.5;
      const r = RADIUS * w * 0.5;
      const tx = brush.vx * w * 0.5 * DRAG;
      const ty = brush.vy * h * 0.5 * DRAG;
      const k = 1 - Math.exp(-dt * 14);
      const i0 = Math.max(1, Math.floor(cx - 3 * r));
      const i1 = Math.min(w, Math.ceil(cx + 3 * r));
      const j0 = Math.max(1, Math.floor(cy - 3 * r));
      const j1 = Math.min(h, Math.ceil(cy + 3 * r));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d2 = ((i - cx) ** 2 + (j - cy) ** 2) / (r * r);
          if (d2 > 9) continue;
          const g = Math.exp(-d2) * k;
          const id = i + j * S;
          u[id] += (tx - u[id]) * g;
          v[id] += (ty - v[id]) * g;
        }
      }
      this.live = true;
    }
    if (!this.live) return;

    // Viscous decay.
    const damp = Math.exp(-dt / VISCOUS);
    let energy = 0;
    for (let i = 0; i < u.length; i++) {
      u[i] *= damp;
      v[i] *= damp;
    }

    // Advect velocity along itself (semi-Lagrangian).
    u0.set(u);
    v0.set(v);
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const id = i + j * S;
        let x = i - dt * u0[id];
        let y = j - dt * v0[id];
        if (x < 0.5) x = 0.5; else if (x > w + 0.5) x = w + 0.5;
        if (y < 0.5) y = 0.5; else if (y > h + 0.5) y = h + 0.5;
        const i2 = Math.floor(x), j2 = Math.floor(y);
        const s1 = x - i2, s0 = 1 - s1, t1 = y - j2, t0 = 1 - t1;
        const a = i2 + j2 * S, b = a + S;
        u[id] = s0 * (t0 * u0[a] + t1 * u0[b]) + s1 * (t0 * u0[a + 1] + t1 * u0[b + 1]);
        v[id] = s0 * (t0 * v0[a] + t1 * v0[b]) + s1 * (t0 * v0[a + 1] + t1 * v0[b + 1]);
      }
    }
    this.project();

    // Carry the displacement with the flow, and let it drift home.
    const rest = Math.exp(-dt / RESTORE);
    const max = MAX_SHIFT * w * 0.5;
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const id = i + j * S;
        let x = (dx[id] + u[id] * dt) * rest;
        let y = (dy[id] + v[id] * dt) * rest;
        const len = Math.hypot(x, y);
        if (len > max) { x *= max / len; y *= max / len; }
        dx[id] = x;
        dy[id] = y;
        energy += len + Math.abs(u[id]) + Math.abs(v[id]);
      }
    }
    if (energy < 0.02) {
      u.fill(0); v.fill(0); dx.fill(0); dy.fill(0);
      this.live = false;
    }
  }

  /** Makes the velocity divergence-free, which is what turns strokes into eddies. */
  private project() {
    const { w, h, stride: S, u, v, p, div } = this;
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const id = i + j * S;
        div[id] = -0.5 * (u[id + 1] - u[id - 1] + v[id + S] - v[id - S]);
        p[id] = 0;
      }
    }
    this.edges(div);
    this.edges(p);
    for (let k = 0; k < JACOBI; k++) {
      for (let j = 1; j <= h; j++) {
        for (let i = 1; i <= w; i++) {
          const id = i + j * S;
          p[id] = (div[id] + p[id - 1] + p[id + 1] + p[id - S] + p[id + S]) * 0.25;
        }
      }
      this.edges(p);
    }
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const id = i + j * S;
        u[id] -= 0.5 * (p[id + 1] - p[id - 1]);
        v[id] -= 0.5 * (p[id + S] - p[id - S]);
      }
    }
    // Still water at the edges of the screen.
    for (let i = 0; i < S; i++) { u[i] = v[i] = 0; u[i + (h + 1) * S] = v[i + (h + 1) * S] = 0; }
    for (let j = 0; j <= h + 1; j++) { u[j * S] = v[j * S] = 0; u[w + 1 + j * S] = v[w + 1 + j * S] = 0; }
  }

  /** Copies the nearest interior value onto the border cells. */
  private edges(a: Float32Array) {
    const { w, h, stride: S } = this;
    for (let i = 1; i <= w; i++) { a[i] = a[i + S]; a[i + (h + 1) * S] = a[i + h * S]; }
    for (let j = 1; j <= h; j++) { a[j * S] = a[1 + j * S]; a[w + 1 + j * S] = a[w + j * S]; }
    a[0] = a[1 + S]; a[w + 1] = a[w + S]; a[(h + 1) * S] = a[1 + h * S]; a[w + 1 + (h + 1) * S] = a[w + h * S];
  }

  /** Writes the displacement (in NDC units) as RGBA half floats, one texel per cell. */
  write(out: Uint16Array) {
    const { w, h, stride: S, dx, dy } = this;
    const sx = 2 / w;
    const sy = 2 / h;
    const zero = DataUtils.toHalfFloat(0);
    const one = DataUtils.toHalfFloat(1);
    let o = 0;
    for (let j = 1; j <= h; j++) {
      for (let i = 1; i <= w; i++) {
        const id = i + j * S;
        out[o++] = DataUtils.toHalfFloat(dx[id] * sx);
        out[o++] = DataUtils.toHalfFloat(dy[id] * sy);
        out[o++] = zero;
        out[o++] = one;
      }
    }
  }
}
