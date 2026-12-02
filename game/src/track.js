// The Helios Ring: a closed-loop circuit built from a Catmull-Rom spline through control
// points. The track is sampled once into a polyline; every car, the AI, the lap logic and the
// renderer all read the same samples, so the racing line, the minimap and the drawn road can
// never disagree. Pure math only: no browser APIs, so node can import it for a logic test.
import { createRandom } from './random.js';

/** Half the road's width, in pixels. */
export const HALF_WIDTH = 56;
/** How wide the red/white curb strip runs outside the asphalt edge. */
export const CURB_WIDTH = 9;
/** Samples per spline segment. */
export const SAMPLES_PER_SEGMENT = 20;
/** Checkpoints per lap: a lap only counts when they are passed in order. */
export const CHECKPOINTS = 7;

/**
 * Control points, clockwise from the start/finish line on the long bottom straight.
 * The loop has a hairpin (right side), an S-curve (top), a fast left-hander and a long
 * straight back to the line.
 */
export const CONTROL_POINTS = [
  [560, 622], // start/finish, heading +x along the straight
  [880, 622],
  [1080, 602],
  [1170, 520],
  [1160, 400],
  [1090, 298], // hairpin
  [980, 278],
  [900, 340],
  [830, 252], // S-curve
  [700, 168],
  [560, 188],
  [480, 322],
  [340, 300],
  [220, 322],
  [150, 420],
  [170, 540],
  [280, 610],
  [420, 626],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled track: points with position, tangent, normal and distance along the loop. */
export function buildTrack() {
  const points = CONTROL_POINTS;
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT);
      samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, dist: 0 });
    }
  }
  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const seg = Math.hypot(dx, dy);
    a.dist = length;
    length += seg;
    a.seg = seg;
  }
  for (let i = 0; i < count; i += 1) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const s = samples[i];
    s.tx = tx;
    s.ty = ty;
    s.nx = -ty;
    s.ny = tx;
  }
  const checkpointDistances = [];
  for (let k = 1; k <= CHECKPOINTS; k += 1) checkpointDistances.push((k * length) / (CHECKPOINTS + 1));

  return {
    samples,
    count,
    length,
    halfWidth: HALF_WIDTH,
    checkpointDistances,
    start: samples[0],
    /** Distance along the loop of sample i. */
    sampleDist(i) {
      return samples[((i % count) + count) % count].dist;
    },
    /** Interpolate a point at distance d along the loop (wraps). */
    pointAt(d) {
      let wrapped = d % length;
      if (wrapped < 0) wrapped += length;
      // Linear scan is fine: a few hundred samples, called a handful of times per step.
      let lo = 0;
      let hi = count - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (samples[mid].dist <= wrapped) lo = mid;
        else hi = mid - 1;
      }
      const a = samples[lo];
      const b = samples[(lo + 1) % count];
      const span = (b.dist - a.dist + length) % length || a.seg;
      const f = span > 0 ? Math.min(1, Math.max(0, (wrapped - a.dist) / span)) : 0;
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        tx: a.tx,
        ty: a.ty,
        nx: a.nx,
        ny: a.ny,
        index: lo,
      };
    },
    /**
     * Nearest sample to (x, y), searching a window around `hint` (wrapped). Returns the
     * sample index, the distance to the centreline and the lateral offset (signed, along
     * the normal). The window keeps a car that cuts the infield from teleporting its
     * progress forward in one step.
     */
    nearest(x, y, hint, window = 10) {
      let best = -1;
      let bestD2 = Infinity;
      for (let off = -window; off <= window; off += 1) {
        const i = ((hint + off) % count + count) % count;
        const s = samples[i];
        const dx = x - s.x;
        const dy = y - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      const s = samples[best];
      return { index: best, dist: Math.sqrt(bestD2), lateral: (x - s.x) * s.nx + (y - s.y) * s.ny };
    },
    /** Full-scan nearest, used only at reset / teleport. */
    nearestAnywhere(x, y) {
      let best = 0;
      let bestD2 = Infinity;
      for (let i = 0; i < count; i += 1) {
        const s = samples[i];
        const dx = x - s.x;
        const dy = y - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      return best;
    },
    /** Curvature ahead: signed angle change of the tangent over the next `ahead` px. */
    curvatureAt(d, ahead = 140) {
      const a = this.pointAt(d + 20);
      const b = this.pointAt(d + ahead);
      const cross = a.tx * b.ty - a.ty * b.tx;
      const dot = a.tx * b.tx + a.ty * b.ty;
      return Math.atan2(cross, dot);
    },
  };
}

/**
 * Trackside decoration, placed once from a seed: trees kept clear of the road, tyre stacks
 * on the outside of the sharpest corners, and one grandstand on the infield by the start
 * straight. Pure data; the renderer draws it.
 */
export function buildDecorations(track, seed) {
  const random = createRandom(seed);
  const trees = [];
  let guard = 0;
  while (trees.length < 64 && guard < 900) {
    guard += 1;
    const x = 24 + random() * 1232;
    const y = 96 + random() * 600;
    const near = track.nearestAnywhere(x, y);
    const s = track.samples[near];
    if (Math.hypot(x - s.x, y - s.y) < HALF_WIDTH + 46) continue;
    // Keep the HUD corners and the nitro bar clear.
    if (y < 130 && (x < 360 || x > 1000)) continue;
    if (y > 668 && x < 260) continue;
    trees.push({ x, y, r: 9 + random() * 9, shade: random() });
  }
  // Tyre stacks outside the sharpest corners.
  const stacks = [];
  for (let i = 0; i < track.count; i += 24) {
    const a = track.samples[i];
    const b = track.samples[(i + 12) % track.count];
    const turn = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty));
    if (turn < 0.35) continue;
    const side = turn > 0 ? 1 : -1;
    // Outside of a corner is the side the normal points away from the turn centre.
    const ox = a.x + a.nx * side * (HALF_WIDTH + 26);
    const oy = a.y + a.ny * side * (HALF_WIDTH + 26);
    stacks.push({ x: ox, y: oy, r: 11 + random() * 3 });
  }
  return {
    trees,
    stacks,
    grandstand: { x: 500, y: 512, width: 280, height: 34 },
  };
}
