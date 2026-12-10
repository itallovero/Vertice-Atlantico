import * as T from 'three';
import { canvasTexture } from './materials.js';
import { batchMeshes } from './batch.js';

const standard = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
const underbody = standard('#141a22', 0.57, 0.28);
const carbon = standard('#202a32', 0.35, 0.44);
const glass = standard('#293e4e', 0.16, 0.7);
const silver = standard('#a8adad', 0.32, 0.76);
const rubber = standard('#18191b', 0.96);
const brakeDisc = standard('#505860', 0.45, 0.65);
const lampWhite = new T.MeshStandardMaterial({ color: '#e8faff', emissive: '#ace1ff', emissiveIntensity: 1.65 });
const black = standard('#090f12', 0.85);
const rims = new T.TorusGeometry(0.34, 0.048, 5, 16);
const tireGeometry = new T.LatheGeometry([
  new T.Vector2(0.337, -0.2), new T.Vector2(0.39, -0.2), new T.Vector2(0.445, -0.14),
  new T.Vector2(0.465, -0.09), new T.Vector2(0.465, 0.09), new T.Vector2(0.445, 0.14),
  new T.Vector2(0.39, 0.2), new T.Vector2(0.337, 0.2), new T.Vector2(0.337, -0.2),
], 18);
tireGeometry.rotateZ(Math.PI / 2);

function box(group, material, size, pos) {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), material);
  mesh.position.set(...pos);
  group.add(mesh);
  return mesh;
}

function fender(chassis, paint, side, axle) {
  const positions = [];
  const uv = [];
  const indices = [];
  const profile = [[0.71, 0.50], [0.98, 0.544], [1.195, 0.526], [1.267, 0.505], [1.27, 0.473]];
  for (let i = 0; i <= 16; i++) {
    const angle = 0.04 + (Math.PI - 0.08) * i / 16;
    for (let j = 0; j < profile.length; j++) {
      const [width, radius] = profile[j];
      positions.push(side * width, 0.464 + radius * Math.sin(angle), axle + radius * Math.cos(angle));
      uv.push(j / 4, i / 16);
      const a = i * 5 + j;
      if (i < 16 && j < 4) {
        if (side > 0) indices.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
        else indices.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  chassis.add(new T.Mesh(geometry, paint));
}

function shell(rows, cross, material) {
  const positions = [];
  const indices = [];
  for (const [z, width, bottom, top] of rows) {
    for (const [x, h] of cross) positions.push(x * width, bottom + (top - bottom) * h, z);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < cross.length; j++) {
      const a = i * cross.length + j;
      const b = i * cross.length + (j + 1) % cross.length;
      indices.push(a, b, a + cross.length, b, b + cross.length, a + cross.length);
    }
  }
  for (let i = 1; i < cross.length - 1; i++) {
    indices.push(0, i + 1, i);
    const end = (rows.length - 1) * cross.length;
    indices.push(end, end + i, end + i + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new T.Mesh(geometry, material);
}

const bodyRows = [
  [-2.49, 0.96, 0.36, 0.78], [-2.34, 1.11, 0.31, 0.87], [-1.69, 1.24, 0.28, 1.02],
  [-1.20, 1.15, 0.26, 0.97], [-0.55, 1.05, 0.23, 0.84], [0.45, 1.02, 0.22, 0.79],
  [1.19, 1.15, 0.23, 0.84], [1.65, 1.19, 0.25, 0.81], [2.10, 1.06, 0.29, 0.62],
  [2.39, 0.93, 0.33, 0.54], [2.50, 0.83, 0.36, 0.5],
];
const bodyCross = [[-0.79, 0], [-1, 0.37], [-0.99, 0.70], [-0.77, 1], [-0.42, 0.91], [0, 0.89], [0.42, 0.91], [0.77, 1], [0.99, 0.70], [1, 0.37], [0.79, 0]];
const cabinCross = [[-1, 0], [-0.91, 0.31], [-0.73, 0.88], [-0.55, 1], [0.55, 1], [0.73, 0.88], [0.91, 0.31], [1, 0]];

// The loft uses a clockwise cross-section as seen from the nose.
for (const section of [bodyCross, cabinCross]) section.reverse();

export function makeCar(color, variant = 0, detailed = false) {
  const root = new T.Group();
  const chassis = new T.Group();
  root.add(chassis);
  const paint = new T.MeshPhysicalMaterial({ color, metalness: 0.44, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.23, envMapIntensity: 1.2 });
  const tail = new T.MeshStandardMaterial({ color: '#fb5131', emissive: '#ff1507', emissiveIntensity: 2.1, roughness: 0.24 });
  chassis.add(shell(bodyRows, bodyCross, paint));
  const cabin = [
    [-1.57, 0.75, 0.89, 0.93], [-1.01, 0.78, 0.88, 1.21],
    [-0.61, 0.78, 0.83, 1.41 + variant * 0.041], [-0.02, 0.76, 0.78, 1.45 + variant * 0.041],
    [0.35, 0.75, 0.75, 1.33], [0.94, 0.71, 0.72, 0.78],
  ];
  chassis.add(shell(cabin, cabinCross, glass));
  chassis.add(shell([[-0.67, 0.43, 1.398 + variant * 0.041, 1.443 + variant * 0.041],
    [-0.23, 0.45, 1.432 + variant * 0.041, 1.475 + variant * 0.041],
    [0.03, 0.42, 1.437 + variant * 0.04, 1.455 + variant * 0.039]], cabinCross, paint));
  box(chassis, carbon, [1.96, 0.15, 4.43], [0, 0.30, -0.035]);
  box(chassis, carbon, [2.03, 0.09, 0.50], [0, 0.325, 2.22]);
  box(chassis, black, [1.73, 0.22, 0.075], [0, 0.602, -2.46]);
  box(chassis, carbon, [1.83, 0.23, 0.19], [0, 0.36, -2.425]);
  box(chassis, tail, [1.92, 0.045, 0.028], [0, 0.734, -2.512]);
  box(chassis, black, [1.89, 0.07, 0.18], [0, 0.256, -2.46]);
  for (const x of [-0.73, -0.45, -0.22, 0.22, 0.45, 0.73]) {
    box(chassis, carbon, [0.052, 0.19, 0.31], [x, 0.32, -2.47]).rotation.x = -0.18;
  }
  if (variant === 0 || detailed) {
    const accent = standard(variant === 0 ? '#e9d6ab' : '#cddddd', 0.48, 0.2);
    box(chassis, accent, [0.33, 0.018, 0.95], [0, 0.716, 1.36]).rotation.x = 0.115;
  }
  for (const side of [-1, 1]) {
    fender(chassis, paint, side, 1.47);
    fender(chassis, paint, side, -1.55);
    box(chassis, lampWhite, [0.44, 0.048, 0.09], [side * 0.66, 0.506, 2.329]).rotation.y = side * 0.18;
    box(chassis, black, [0.37, 0.115, 0.08], [side * 0.66, 0.404, 2.39]);
    box(chassis, carbon, [0.23, 0.14, 1.33], [side * 0.98, 0.32, 0.00]);
    box(chassis, black, [0.08, 0.18, 0.42], [side * 1.046, 0.54, -0.49]).rotation.x = side * 0.13;
    box(chassis, paint, [0.26, 0.11, 0.24], [side * 0.928, 1.003, 0.497]).rotation.y = side * 0.24;
    box(chassis, tail, [0.13, 0.115, 0.041], [side * 0.85, 0.685, -2.457]).rotation.y = side * 0.33;
    if (variant !== 2) {
      box(chassis, carbon, [0.1, 0.42, 0.15], [side * 0.57, 1.087, -2.03]).rotation.x = -0.28;
      box(chassis, paint, [0.06, 0.22, 0.51], [side * 0.983, 1.306, -2.10]).rotation.x = 0.13;
    }
  }
  if (variant !== 2) box(chassis, carbon, [1.96, 0.087, 0.54], [0, 1.29, -2.09]).rotation.x = 0.13;
  if (variant === 2) box(chassis, paint, [1.83, 0.13, 0.29], [0, 0.90, -2.33]).rotation.x = 0.28;
  if (detailed) {
    const decal = canvasTexture(128, 64, ctx => {
      ctx.fillStyle = '#e6edf0';
      ctx.textAlign = 'center';
      ctx.font = '800 36px sans-serif';
      ctx.fillText(['08', '42', '16'][variant], 64, 43);
    });
    const material = new T.MeshBasicMaterial({ map: decal, transparent: true, depthWrite: false });
    const number = new T.Mesh(new T.PlaneGeometry(0.48, 0.24), material);
    number.position.set(0, 0.59, -2.51);
    number.rotation.y = Math.PI;
    chassis.add(number);
  }
  const wheels = [];
  for (const x of [-1.095, 1.095]) for (const z of [-1.55, 1.47]) {
    const steering = new T.Group();
    const spinning = new T.Group();
    steering.position.set(x, 0.465, z);
    steering.add(spinning);
    chassis.add(steering);
    spinning.add(new T.Mesh(tireGeometry, rubber));
    const disc = new T.Mesh(new T.CylinderGeometry(0.336, 0.336, 0.032, 14), brakeDisc);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = Math.sign(x) * 0.167;
    spinning.add(disc);
    const rim = new T.Mesh(rims, silver);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = Math.sign(x) * 0.205;
    spinning.add(rim);
    if (detailed) {
      for (let i = 0; i < 5; i++) {
        const spoke = box(spinning, silver, [0.042, 0.61, 0.046], [Math.sign(x) * 0.207, 0, 0]);
        spoke.rotation.x = i * Math.PI / 5;
      }
    }
    wheels.push({ steering, spinning, front: z > 0 });
  }
  batchMeshes(chassis, chassis.children.filter(object => object.isMesh));
  for (const wheel of wheels) batchMeshes(wheel.spinning, wheel.spinning.children.slice());
  chassis.traverse(object => {
    if (object.isMesh) object.castShadow = true;
  });
  return { root, chassis, wheels, tail };
}
