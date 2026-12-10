import { Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function batchMeshes(parent, meshes) {
  parent.updateWorldMatrix(true, true);
  const inverse = parent.matrixWorld.clone().invert();
  const groups = new Map();
  for (const mesh of meshes) {
    const key = `${mesh.material.id}/${mesh.castShadow}/${mesh.receiveShadow}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(mesh);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const buffers = group.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    });
    const merged = mergeGeometries(buffers);
    for (const buffer of buffers) buffer.dispose();
    if (!merged) continue;
    for (const original of group) original.removeFromParent();
    const mesh = new Mesh(merged, group[0].material);
    mesh.castShadow = group[0].castShadow;
    mesh.receiveShadow = group[0].receiveShadow;
    parent.add(mesh);
  }
}
