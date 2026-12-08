import * as THREE from 'three';

// A separate stage keeps the kart readable independently of arena scenery.
export function buildShowroom(): THREE.Group {
  const stage = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#28364d', roughness: 0.48, metalness: 0.3 });
  const edge = new THREE.MeshBasicMaterial({ color: '#ffc64a' });
  const cyan = new THREE.MeshBasicMaterial({ color: '#66eff5' });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.3, 0.35, 64), steel);
  floor.position.y = -0.19;
  floor.receiveShadow = true;
  stage.add(floor);

  for (const [radius, material] of [[3.92, edge], [4.04, cyan]] as const) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.022, radius, 96), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.01;
    stage.add(ring);
  }
  const tick = new THREE.Object3D();
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.014, 0.26), edge, 72);
  for (let i = 0; i < ticks.count; i++) {
    const angle = Math.PI * 2 * i / ticks.count;
    tick.position.set(Math.sin(angle) * 3.69, 0, Math.cos(angle) * 3.69);
    tick.rotation.y = angle;
    tick.updateMatrix();
    ticks.setMatrixAt(i, tick.matrix);
  }
  stage.add(ticks);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), steel);
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = -0.4;
  stage.add(deck);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(80, 35), new THREE.MeshStandardMaterial({ color: '#162940' }));
  wall.position.set(0, 8, -9);
  stage.add(wall);
  for (let i = -6; i <= 6; i++) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.075, 12, 0.14), i % 3 ? cyan : edge);
    light.rotation.z = -0.52;
    light.position.set(i * 2.8, 4.3, -8.5);
    stage.add(light);
  }
  return stage;
}
