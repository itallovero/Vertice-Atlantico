import { CatmullRomCurve3, Vector3 } from 'three';

export const ROAD = 7.7;
export const WALL = 11.5;
export const LAPS = 3;
export const mod = (value, period) => ((value % period) + period) % period;
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const points = [
  [-172, 7, 130], [-172, 8, 20], [-177, 11, -75], [-163, 17, -148],
  [-106, 25, -196], [-34, 31, -208], [35, 30, -185], [105, 24, -204],
  [175, 19, -170], [198, 14, -100], [161, 11, -50], [104, 13, -8],
  [101, 17, 52], [153, 17, 109], [173, 12, 175], [106, 6, 229],
  [17, 4, 224], [-60, 4, 251], [-129, 5, 227], [-172, 6, 177],
];

const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), true, 'centripetal');
curve.arcLengthDivisions = 5000;
export const LENGTH = curve.getLength();
const count = 720;
const step = LENGTH / count;
const samples = Array.from({ length: count }, (_, index) => {
  const u = index / count;
  const { x, y, z } = curve.getPointAt(u);
  const tangent = curve.getTangentAt(u);
  const heading = Math.atan2(tangent.x, tangent.z);
  return { x, y, z, heading, fx: Math.sin(heading), fz: Math.cos(heading) };
});

export function pose(distance, lateral = 0) {
  const fractional = mod(distance, LENGTH) / step;
  const index = Math.floor(fractional) % count;
  const amount = fractional - Math.floor(fractional);
  const a = samples[index];
  const b = samples[(index + 1) % count];
  const heading = a.heading + angleDelta(b.heading, a.heading) * amount;
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  return {
    x: a.x + (b.x - a.x) * amount - fz * lateral,
    y: a.y + (b.y - a.y) * amount,
    z: a.z + (b.z - a.z) * amount + fx * lateral,
    heading, fx, fz, pitch: Math.atan2(b.y - a.y, step),
  };
}

export function project(x, z, lastDistance) {
  const cursor = Math.floor(lastDistance / step);
  let best = Infinity;
  let result;
  for (let i = cursor - 8; i <= cursor + 8; i++) {
    const a = samples[mod(i, count)];
    const b = samples[mod(i + 1, count)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const ox = x - (a.x + dx * t);
    const oz = z - (a.z + dz * t);
    const distance2 = ox * ox + oz * oz;
    if (distance2 >= best) continue;
    best = distance2;
    result = { distance: (i + t) * step, lateral: (-dz * ox + dx * oz) / Math.hypot(dx, dz) };
  }
  return result;
}

export const curvePreview = Array.from({ length: 150 }, (_, i) => pose(i * LENGTH / 150));
export const SECTORS = [
  { distance: 0, name: 'Costa Brava' },
  { distance: 295, name: 'Farol do Cobre' },
  { distance: 565, name: 'Serra Negra' },
  { distance: 925, name: 'Enseada' },
];
