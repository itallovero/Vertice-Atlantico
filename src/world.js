import * as T from 'three';
import { LENGTH, ROAD, WALL, pose } from './course.js';
import { canvasTexture, groundTexture, seeded } from './materials.js';
import { batchMeshes } from './batch.js';

const material = (color, roughness = 0.82, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
const asphalt = () => new T.MeshStandardMaterial({ color: '#a6a5ac', map: groundTexture(true), bumpMap: groundTexture(true, true), bumpScale: 0.035, roughness: 0.79 });
const rock = material('#8e7c70', 0.96);
rock.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 stonePos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nstonePos = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 stonePos;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 strata = stonePos*vec3(.43,1.9,.36);
      float layers = sin(strata.y + sin(strata.x + strata.z)*.73) * .10
        + sin(strata.y*3.7+sin(strata.z*2.)*.47)*.05;
      float mineral = fract(sin(dot(floor(stonePos*17.),vec3(11.7,37.1,21.9)))*13517.2) * .123;
      diffuseColor.rgb *= .83 + layers + mineral;
      diffuseColor.rgb += vec3(.014,.021,.015) * smoothstep(.48,.78,sin(strata.x*.45+strata.z*.68)+layers);
    `);
};
const rail = material('#748b90', 0.43, 0.41);
const railDark = material('#344045', 0.64, 0.32);
const amber = new T.MeshStandardMaterial({ color: '#ffb475', emissive: '#f58135', emissiveIntensity: 0.85 });
const white = material('#eee3cf');
const orange = material('#d95a35');
const trim = material('#263239', 0.7);
const dummy = new T.Object3D();

function strip(scene, { left, right, lift = 0, mat, segments = 530, start = 0, end = LENGTH, relief, uv = 4 }) {
  const positions = [];
  const tex = [];
  const faces = [];
  for (let i = 0; i <= segments; i++) {
    const d = start + (end - start) * i / segments;
    for (const side of [left, right]) {
      const offset = typeof side === 'function' ? side(d) : side;
      const p = pose(d, offset);
      positions.push(p.x, p.y + lift + (relief ? relief(d, side === right) : 0), p.z);
      tex.push(offset / uv, d / uv);
    }
    const j = i * 2;
    if (i < segments) faces.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function instanced(scene, geometry, surface, transforms) {
  const mesh = new T.InstancedMesh(geometry, surface, transforms.length);
  transforms.forEach(({ x, y, z, sx, sy, sz, angle = 0, tint, rx = 0, rz = 0 }, i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(rx, angle, rz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (tint !== undefined) mesh.setColorAt(i, new T.Color(tint));
  });
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function boxAt(parent, mat, size, xyz) {
  const m = new T.Mesh(new T.BoxGeometry(...size), mat);
  m.position.set(...xyz);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function localGroup(scene, distance, offset = 0) {
  const p = pose(distance, offset);
  const group = new T.Group();
  group.position.set(p.x, p.y, p.z);
  group.rotation.y = p.heading;
  scene.add(group);
  return group;
}

function signTexture(kicker, title, detail, background = '#15232a') {
  return canvasTexture(1024, 256, ctx => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = '#f17a4b';
    ctx.fillRect(0, 0, 1024, 9);
    ctx.fillRect(27, 42, 8, 172);
    ctx.fillStyle = '#f79d78';
    ctx.font = '700 26px monospace';
    ctx.fillText(kicker, 57, 66);
    ctx.fillStyle = '#fcf5e9';
    ctx.font = '900 100px sans-serif';
    ctx.fillText(title, 50, 169, 930);
    ctx.fillStyle = '#b5c5c8';
    ctx.font = '600 25px monospace';
    ctx.fillText(detail, 55, 219);
  });
}

function sign(group, texture, size, x, y, z = -0.27) {
  const board = new T.Mesh(new T.PlaneGeometry(...size), new T.MeshStandardMaterial({
    map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.22, roughness: 0.83,
  }));
  board.position.set(x, y, z);
  board.rotation.y = Math.PI;
  group.add(board);
}

export function makeWorld(scene) {
  const random = seeded(2311);
  const coarse = groundTexture(false);
  const gravel = new T.MeshStandardMaterial({ color: '#b7a08a', map: coarse, roughness: 0.99 });
  const bank = new T.MeshStandardMaterial({ color: '#aa9a78', map: coarse, roughness: 1, side: T.DoubleSide });
  strip(scene, { left: -ROAD, right: ROAD, mat: asphalt(), uv: 3.7 });
  for (const side of [-1, 1]) {
    const lane = side * (ROAD - 0.19);
    const shoulder = side * ROAD;
    const berm = side * (WALL + 1.6);
    strip(scene, { left: lane - 0.077, right: lane + 0.077, lift: 0.013, mat: white });
    strip(scene, { left: Math.min(shoulder, berm), right: Math.max(shoulder, berm), lift: -0.018, mat: gravel });
    strip(scene, { left: side * WALL - 0.13, right: side * WALL + 0.13, lift: 0.74, mat: railDark });
    strip(scene, { left: side * WALL - 0.115, right: side * WALL + 0.115, lift: 0.80, mat: rail });
    strip(scene, { left: side * WALL - 0.12, right: side * WALL + 0.12, lift: 0.57, mat: rail });
  }
  const outerFoot = d => -27 - Math.sin(d * 0.052) * 5 - Math.sin(d * 0.019) * 5;
  strip(scene, { left: outerFoot, right: -12.9, mat: bank, uv: 14, relief: (d, inner) => inner ? -0.03 : -21 + Math.sin(d * 0.037) * 5 });
  const innerEdge = d => 29 + 8 * Math.sin(d * 0.011);
  strip(scene, { left: 12.9, right: innerEdge, mat: bank, uv: 9, relief: (d, inner) => inner ? 1.9 + 4.1 * Math.sin(d * 0.026) : -0.04 });
  const island = new T.Shape();
  for (let i = 0; i <= 180; i++) {
    const p = pose(i * LENGTH / 180, -24);
    if (i === 0) island.moveTo(p.x, -p.z);
    else island.lineTo(p.x, -p.z);
  }
  const earth = new T.Mesh(new T.ShapeGeometry(island), gravel);
  earth.rotation.x = -Math.PI / 2;
  earth.material = material('#4a4841');
  earth.position.y = 0.25;
  scene.add(earth);

  const curbRed = [];
  const curbWhite = [];
  const posts = [];
  const hazard = [];
  const poles = [];
  const poleLights = [];
  const pebbles = [];
  const shrubs = [];
  const stalks = [];
  const grass = [];
  const darkGrass = [];
  const cliffs = [];
  const trails = [];
  const paints = [];
  const rockTints = ['#9e8473', '#88766a', '#a5a096', '#cbaa8e', '#887f63'];
  for (let i = 0; i < LENGTH; i += 3.45) {
    for (const side of [-1, 1]) {
      const p = pose(i, side * WALL);
      posts.push({ x: p.x, y: p.y + 0.44, z: p.z, sx: 0.13, sy: 0.9, sz: 0.19, angle: p.heading });
      if (Math.round(i / 3.45) % 7 === 0) {
        const reflector = pose(i, side * (WALL - 0.17));
        hazard.push({ x: reflector.x, y: reflector.y + 0.77, z: reflector.z, sx: 0.07, sy: 0.13, sz: 0.27, angle: reflector.heading });
      }
      const middle = pose(i, side * (8.75 + random() * 2.3));
      if (random() < 0.63) {
        pebbles.push({ x: middle.x, y: middle.y + 0.015, z: middle.z, sx: 0.12 + random() * 0.31,
          sy: 0.035 + random() * 0.13, sz: 0.11 + random() * 0.4, angle: random() * 6.28, tint: rockTints[Math.floor(random() * rockTints.length)] });
      }
      if (random() < 0.58) {
        const plant = pose(i + random() * 3, side * (10.15 + random() * 0.85));
        for (let blade = 0; blade < 6; blade++) {
          const growth = 0.14 + random() * 0.32;
          (blade % 2 ? grass : darkGrass).push({
            x: plant.x + (random() - 0.5) * 0.37, y: plant.y + growth * 0.43, z: plant.z + (random() - 0.5) * 0.37,
            sx: 0.042, sy: growth, sz: 0.033, angle: random() * 6.28, rz: (random() - 0.5) * 0.75,
          });
        }
      }
    }
  }

  for (let i = 1.25; i < LENGTH; i += 1.75) {
    const change = T.MathUtils.euclideanModulo(pose(i + 10).heading - pose(i - 10).heading + Math.PI, 2 * Math.PI) - Math.PI;
    if (Math.abs(change) < 0.12) continue;
    for (const side of [-1, 1]) {
      const p = pose(i, side * (ROAD + 0.32));
      const band = Math.floor(i / 1.75) % 2 ? curbRed : curbWhite;
      band.push({ x: p.x, y: p.y + 0.021, z: p.z, sx: 0.97, sy: 0.083, sz: 1.74, angle: p.heading, rx: -p.pitch });
    }
    if (i > 52 && i < LENGTH - 74 && Math.abs(change) > 0.21 && Math.floor(i / 1.75) % 2) {
      for (const offset of [-1.28, -0.65, 0.64, 1.28]) {
        const p = pose(i, offset + Math.sin(i * 0.048) * 0.8);
        trails.push({ x: p.x, y: p.y + 0.014, z: p.z, sx: 0.14 + random() * 0.05, sy: 0.014, sz: 3.1, angle: p.heading, rx: -p.pitch });
      }
    }
  }

  for (let i = 4; i < LENGTH; i += 5.2) {
    const coast = i < 370 || i > 1100;
    const exterior = pose(i, -15.2 - random() * 12);
    const height = 3 + random() * (coast ? 10 : 6);
    cliffs.push({ x: exterior.x, y: exterior.y - (6 + random() * 10) - height * 0.35, z: exterior.z,
      sx: 2.5 + random() * 6, sy: height, sz: 3.3 + random() * 5, angle: random() * 6,
      tint: rockTints[Math.floor(random() * rockTints.length)], rz: (random() - 0.5) * 0.77 });
    const inside = pose(i, 15.7 + random() * 8);
    const ridge = i > 412 && i < 825;
    const rise = ridge ? 3.6 + random() * 7.3 : 0.65 + random() * 2.4;
    cliffs.push({ x: inside.x, y: inside.y + rise * 0.15, z: inside.z,
      sx: 2.2 + random() * 2.2, sy: rise, sz: 3 + random() * 4, angle: random() * 6.28,
      tint: rockTints[Math.floor(random() * rockTints.length)], rz: (random() - 0.5) * 0.48 });
    if (random() < 0.73) {
      const plant = pose(i + random() * 3, 13.5 + random() * 4);
      const size = random() * 1.15 + 0.5;
      shrubs.push({ x: plant.x, y: plant.y + size * 0.32, z: plant.z, sx: size, sy: size * 0.64, sz: size, angle: random() * 6.3,
        tint: ['#70845e', '#9ba37c', '#6d7462'][Math.floor(random() * 3)] });
    }
    if (i > 465 && i < 930 && random() > 0.72) {
      const tree = pose(i, 25 + random() * 7);
      const tall = 4 + random() * 3;
      stalks.push({ x: tree.x, y: tree.y + tall * 0.37, z: tree.z, sx: 0.19, sy: tall, sz: 0.19 });
      for (let layer = 0; layer < 3; layer++) {
        shrubs.push({ x: tree.x + layer * 0.43, y: tree.y + tall * (0.61 + layer * 0.15), z: tree.z - layer * 0.26,
          sx: 3.1 - layer * 0.6, sy: 1.5 - layer * 0.15, sz: 2.4 - layer * 0.42, angle: random() * 6.3, tint: '#657c59' });
      }
    }
  }

  // Towering stacks beyond the circuit frame the coastline.
  for (const [x, z, sy, sx] of [[-257,-70,17,22],[-296,-136,23,16],[-337,-180,16,25],[-279,-226,12,17],[-407,-269,25,31],[-514,-331,39,46],[-558,-425,37,57],[-460,-487,29,43]]) {
    for (let i = 0; i < 5; i++) cliffs.push({ x: x + (random() - 0.5) * sx, y: sy * 0.02 - 9, z: z + (random() - 0.5) * sx,
      sx: sx * (0.58 + random() * 0.42), sy: sy * (0.6 + random() * 0.65), sz: sx * (0.6 + random() * 0.35),
      angle: random() * 6.28, rz: (random() - 0.5) * 0.62, tint: '#a2978c' });
  }
  for (const [x, z, height, width] of [[27,-63,46,52],[52,-96,60,54],[11,-112,66,54],[-38,-66,37,48],[-13,-146,42,48],[99,-112,38,39],[-25,28,29,57],[27,118,19,46]]) {
    cliffs.push({ x, z, y: 2, sx: width, sy: height, sz: width * 0.78, angle: random() * 6.28, tint: '#9b8874' });
  }

  for (const d of [-82, -57, -33, -9, 16, 39, 64, 90, 114, 149, 250, 280, 550, 572, 605, 900, 945, 990, 1033]) {
    const p = pose(d, 10.78);
    const lean = pose(d, 9.9);
    poles.push({ x: p.x, y: p.y + 3.3, z: p.z, sx: 0.14, sy: 6.6, sz: 0.14, angle: p.heading });
    poles.push({ x: lean.x, y: lean.y + 6.52, z: lean.z, sx: 1.92, sy: 0.105, sz: 0.12, angle: p.heading });
    const end = pose(d, 8.97);
    poleLights.push({ x: end.x, y: end.y + 6.44, z: end.z, sx: 0.62, sy: 0.10, sz: 0.24, angle: p.heading });
  }

  for (let x = 0; x < 18; x++) for (let z = 0; z < 2; z++) {
    if ((x + z) % 2) continue;
    const p = pose(-0.44 + z * 0.85, (x - 8.5) * 0.85);
    paints.push({ x: p.x, y: p.y + 0.014, z: p.z, sx: 0.85, sy: 0.013, sz: 0.85, angle: p.heading });
  }
  for (let row = 0; row < 4; row++) for (const side of [-1, 1]) {
    for (const [offset, length, width, depth] of [[-1.25, 0, 0.06, 2.7], [1.25, 0, 0.06, 2.7], [0, -1.33, 2.5, 0.065]]) {
      const p = pose(-5 - row * 8.5 + length, side * 2.5 + offset);
      paints.push({ x: p.x, y: p.y + 0.014, z: p.z, sx: width, sy: 0.012, sz: depth, angle: p.heading });
    }
  }

  const box = new T.BoxGeometry();
  for (const [mat, data] of [[orange,curbRed],[white,curbWhite],[railDark, posts],[amber, hazard],[railDark, poles],[amber, poleLights],[trim,trails],[white,paints]]) {
    instanced(scene, box, mat, data);
  }
  instanced(scene, new T.ConeGeometry(1, 1, 3), material('#687056'), darkGrass);
  instanced(scene, new T.ConeGeometry(1, 1, 3), material('#a09463'), grass);
  instanced(scene, new T.CylinderGeometry(0.76, 1, 1, 6), material('#644e3a'), stalks);
  const boulder = new T.IcosahedronGeometry(1, 2);
  const stone = boulder.getAttribute('position');
  for (let i = 0; i < stone.count; i++) {
    const x = stone.getX(i);
    const y = stone.getY(i);
    const z = stone.getZ(i);
    const variation = 0.85 + 0.16 * Math.sin(x * 18.5 + y * 6.6 + z * 14);
    stone.setXYZ(i, x * variation, y * variation, z * variation);
  }
  boulder.computeVertexNormals();
  instanced(scene, boulder, rock, cliffs);
  instanced(scene, new T.DodecahedronGeometry(1), material('#a2a187'), pebbles);
  instanced(scene, new T.IcosahedronGeometry(1, 1), material('#778664'), shrubs);

  const gantry = localGroup(scene, 0);
  for (const x of [-9.75, 9.75]) {
    boxAt(gantry, trim, [0.64, 6.2, 0.65], [x, 3, 0.03]);
    boxAt(gantry, orange, [0.49, 2.79, 0.1], [x, 1.52, -0.339]);
    boxAt(gantry, trim, [1.05, 0.29, 1.10], [x, 0.145, 0]);
  }
  boxAt(gantry, trim, [20.2, 1.9, 0.52], [0, 5.95, 0]);
  sign(gantry, signTexture('CIRCUITO 01   /   GRANDE PRÊMIO', 'COSTA BRAVA', 'VÉRTICE ATLÂNTICO      /      LINHA DE LARGADA'), [10, 1.9], 0, 5.95, -0.271);
  for (const x of [-7.6, -6.85, -6.10, 6.10, 6.85, 7.6]) boxAt(gantry, amber, [0.34, 0.20, 0.075], [x, 5.54, -0.29]);

  const flags = [];
  for (let i = 0; i < 7; i++) {
    const group = localGroup(scene, -76 + i * 10.8, 12.2);
    boxAt(group, rail, [0.12, 7.1, 0.12], [0, 3.55, 0]);
    const cloth = new T.Mesh(new T.PlaneGeometry(1.14, 3.7, 6, 6), new T.MeshStandardMaterial({
      color: i % 3 === 1 ? '#a4dae0' : '#db673b', side: T.DoubleSide, roughness: 0.83,
    }));
    cloth.position.set(-0.64, 5.0, 0);
    group.add(cloth);
    flags.push(cloth);
  }
  const pits = localGroup(scene, -42, 20.8);
  boxAt(pits, trim, [8.6, 3.65, 61], [0, 1.85, 0]);
  boxAt(pits, railDark, [9, 0.24, 61.4], [0, 3.77, 0]);
  boxAt(pits, orange, [8.85, 0.17, 61.2], [0, 3.60, 0]);
  const window = new T.MeshStandardMaterial({ color: '#abc8cf', emissive: '#90a8b3', emissiveIntensity: 0.18, metalness: 0.35, roughness: 0.31 });
  for (let i = -27; i <= 27; i += 9) {
    boxAt(pits, window, [0.11, 1.18, 7.6], [4.34, 2.31, i]);
    boxAt(pits, rail, [0.18, 1.14, 0.19], [4.4, 2.31, i]);
  }
  const cabin = localGroup(scene, 293, -14.5);
  const tower = new T.Mesh(new T.CylinderGeometry(1.92, 2.75, 19, 14), white);
  tower.position.y = 8;
  cabin.add(tower);
  for (const y of [3.2, 12.8]) {
    const ring = new T.Mesh(new T.CylinderGeometry(2.65 - y * 0.034, 2.78 - y * 0.036, 2.6, 14), orange);
    ring.position.y = y;
    cabin.add(ring);
  }
  const platform = new T.Mesh(new T.CylinderGeometry(3.15, 2.18, 0.66, 16), trim);
  platform.position.y = 17.75;
  cabin.add(platform);
  const lantern = new T.Mesh(new T.CylinderGeometry(1.89, 1.89, 2.6, 12), amber);
  lantern.position.y = 19.12;
  cabin.add(lantern);
  const roof = new T.Mesh(new T.ConeGeometry(2.6, 1.7, 16), orange);
  roof.position.y = 21.1;
  cabin.add(roof);
  for (const [d, kicker, title, deets] of [[218,'SETOR 02','FAROL DO COBRE','LITORAL ATLÂNTICO  /  02'], [504,'SETOR 03','SERRA NEGRA','FREIE ANTES DAS CURVAS  /  03'], [846,'SETOR 04','ENSEADA','DESCIDA PARA O ESTREITO  /  04']]) {
    const display = localGroup(scene, d, 9.95);
    display.rotation.y -= 0.31;
    boxAt(display, railDark, [0.16, 2.72, 0.18], [0, 1.36, 0]);
    boxAt(display, trim, [4.7, 1.32, 0.16], [0, 2.73, 0]);
    sign(display, signTexture(kicker, title, deets), [4.65, 1.3], 0, 2.73, -0.093);
  }

  for (const d of [185, 198, 309, 318, 525, 536, 555, 692, 704, 719, 890, 904, 1022, 1034, 1179]) {
    const turn = T.MathUtils.euclideanModulo(pose(d + 34).heading - pose(d).heading + Math.PI, Math.PI * 2) - Math.PI;
    const edge = localGroup(scene, d, turn < 0 ? -11.35 : 11.35);
    boxAt(edge, railDark, [0.16, 2.72, 0.18], [0, 1.36, 0]);
    boxAt(edge, trim, [2.20, 0.78, 0.14], [0, 2.21, 0]);
    for (let i = -1; i <= 1; i++) {
      const direction = Math.sign(turn) || 1;
      boxAt(edge, amber, [0.43, 0.09, 0.06], [i * 0.58, 2.34, -0.088]).rotation.z = direction * -0.67;
      boxAt(edge, amber, [0.43, 0.09, 0.06], [i * 0.58, 2.08, -0.088]).rotation.z = direction * 0.67;
    }
  }
  const staticMeshes = [];
  scene.traverse(object => {
    if (object.isMesh && object.material.isMeshStandardMaterial && !object.isInstancedMesh && !flags.includes(object)) {
      staticMeshes.push(object);
    }
  });
  batchMeshes(scene, staticMeshes);
  return flags;
}
