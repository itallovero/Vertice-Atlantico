import * as T from 'three';
import { makeCar } from './car.js';
import { pose, clamp } from './course.js';
import { makeWorld } from './world.js';
import { canvasTexture, environmentMap, makeSky, makeWater, sunDirection } from './materials.js';

export const CAMERAS = ['Perseguição', 'Baixa', 'Capô'];
const qualities = {
  economica: { ratio: 0.71, floor: 0.53, shadows: false, particles: 65 },
  equilibrada: { ratio: 1, floor: 0.58, shadows: true, particles: 135 },
  alta: { ratio: 1.35, floor: 0.79, shadows: true, particles: 220 },
};

const spriteTexture = () => canvasTexture(64, 64, (ctx, w, h) => {
  const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  glow.addColorStop(0, '#ffffffaa');
  glow.addColorStop(.27, '#ffffff70');
  glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
});

function makeEffects(scene) {
  const capacity = 220;
  const coordinates = new Float32Array(capacity * 3);
  const kind = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  kind.fill(1);
  const particles = Array.from({ length: capacity }, () => ({ t: 0 }));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(coordinates, 3));
  geometry.setAttribute('kind', new T.BufferAttribute(kind, 1));
  geometry.setAttribute('life', new T.BufferAttribute(life, 1));
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { image: { value: spriteTexture() }, scale: { value: 1 } },
    vertexShader: `
      attribute float life;
      attribute float kind;
      uniform float scale;
      varying float type;
      varying float alpha;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        type = kind;
        alpha = max(life,0.);
        float size = mix(mix(52.,116.,1.-alpha),18.,step(1.5,type));
        gl_PointSize = min(110.,size*scale/max(1.,-eye.z));
      }`,
    fragmentShader: `
      uniform sampler2D image;
      varying float type;
      varying float alpha;
      void main() {
        vec3 color = type < .5 ? vec3(.78,.81,.86) : type < 1.5 ? vec3(.73,.57,.39) : vec3(1.,.48,.17);
        gl_FragColor = vec4(color,texture2D(image,gl_PointCoord).a*alpha*.68);
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, mat);
  points.frustumCulled = false;
  scene.add(points);

  const marks = new T.InstancedMesh(new T.PlaneGeometry(0.24, 1.15).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: '#1f2429', transparent: true, opacity: 0.45, depthWrite: false }),
    420);
  marks.count = 0;
  marks.frustumCulled = false;
  scene.add(marks);
  const dummy = new T.Object3D();
  dummy.rotation.order = 'YXZ';
  const randomSign = () => Math.random() - 0.5;
  let cursor = 0;
  let mark = 0;
  let markWait = 0;
  let smokeWait = 0;
  let hitWait = 0;

  function spawn(p, type) {
    const particle = particles[cursor % capacity];
    cursor++;
    particle.t = type === 2 ? 0.31 + Math.random() * 0.25 : 0.72 + Math.random() * 0.64;
    particle.max = particle.t;
    particle.x = p.x - Math.sin(p.yaw) * 1.5 + randomSign() * 1.9;
    particle.z = p.z - Math.cos(p.yaw) * 1.5 + randomSign() * 1.9;
    particle.y = pose(p.distance).y + 0.28;
    particle.dx = p.vx * 0.31 + randomSign() * (type === 2 ? 15 : 3);
    particle.dz = p.vz * 0.31 + randomSign() * (type === 2 ? 15 : 3);
    particle.dy = (type === 2 ? 1.2 : 0.33) + Math.random() * 0.9;
    particle.type = type;
  }

  return {
    reset() {
      mark = cursor = 0;
      marks.count = 0;
      life.fill(0);
      for (const particle of particles) particle.t = 0;
      geometry.getAttribute('life').needsUpdate = true;
      smokeWait = markWait = hitWait = 0;
    },
    resize(ratio) { mat.uniforms.scale.value = ratio * 3.3; },
    update(p, dt, quality, event) {
      smokeWait -= dt;
      markWait -= dt;
      hitWait -= dt;
      const sliding = p.drifting && Math.abs(p.sideSpeed) > 2.7;
      if ((sliding || (p.offroad && p.speed > 11)) && smokeWait < 0) {
        smokeWait = quality === qualities.economica ? 0.085 : 0.045;
        for (let i = 0; i < 2; i++) spawn(p, p.offroad ? 1 : 0);
      }
      if ((event === 'hit' || p.contact > 0.34) && hitWait < 0) {
        hitWait = 0.27;
        for (let i = 0; i < 9; i++) spawn(p, 2);
      }
      if (sliding && !p.offroad && markWait < 0) {
        markWait = 0.038;
        const course = pose(p.distance);
        for (const side of [-1, 1]) {
          dummy.position.set(p.x - Math.sin(p.yaw) * 1.41 + Math.cos(p.yaw) * side * 1.0,
            course.y + 0.029, p.z - Math.cos(p.yaw) * 1.41 - Math.sin(p.yaw) * side * 1.0);
          dummy.rotation.set(-course.pitch, p.yaw, 0);
          dummy.scale.set(1, 1, Math.max(1, p.speed / 26));
          dummy.updateMatrix();
          marks.setMatrixAt(mark++ % 420, dummy.matrix);
        }
        marks.count = Math.min(mark, 420);
        marks.instanceMatrix.needsUpdate = true;
      }
      let used = 0;
      for (const particle of particles) {
        if (particle.t <= 0) continue;
        particle.t -= dt;
        if (used >= quality.particles) continue;
        particle.x += particle.dx * dt;
        particle.y += particle.dy * dt;
        particle.z += particle.dz * dt;
        coordinates[used * 3] = particle.x;
        coordinates[used * 3 + 1] = particle.y;
        coordinates[used * 3 + 2] = particle.z;
        kind[used] = particle.type;
        life[used] = Math.max(0, particle.t / particle.max);
        used++;
      }
      geometry.setDrawRange(0, used);
      points.visible = used > 0;
      if (used) for (const key of ['position', 'kind', 'life']) geometry.getAttribute(key).needsUpdate = true;
    },
  };
}

export class View {
  constructor(canvas, onContextLoss, onContextRestore) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2('#9ca4a6', 0.00194);
    this.scene.environment = environmentMap();
    this.scene.environmentIntensity = 0.78;
    this.camera = new T.PerspectiveCamera(63, 1, 0.14, 2300);
    this.camera.rotation.order = 'YXZ';
    this.target = new T.Vector3();
    this.eye = new T.Vector3();
    this.look = new T.Vector3();
    this.sky = makeSky();
    this.water = makeWater();
    this.scene.add(this.sky, this.water);
    this.scene.add(new T.HemisphereLight('#ccdcee', '#947a64', 1.50));
    this.sun = new T.DirectionalLight('#ffd1a0', 3.05);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -19;
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = 19;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 120;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.bias = -0.00018;
    this.sun.shadow.intensity = 0.65;
    this.scene.add(this.sun, this.sun.target);
    this.fill = new T.DirectionalLight('#b7d8ff', 0.65);
    this.fill.position.set(0.6, 1, 1);
    this.scene.add(this.fill);
    this.flags = makeWorld(this.scene);
    this.scenery = [];
    this.lambertMaterials = new Map();
    this.scene.traverse(object => {
      if (object.isMesh && object.material.isMeshStandardMaterial) this.scenery.push([object, object.material]);
    });
    this.effects = makeEffects(this.scene);
    this.contactShadow = canvasTexture(128, 128, (ctx, w, h) => {
      const halo = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
      halo.addColorStop(0, '#10151adb');
      halo.addColorStop(0.53, '#10151a9e');
      halo.addColorStop(1, '#10151a00');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
    });
    this.shadowMaterial = new T.MeshBasicMaterial({ map: this.contactShadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.shadowGeometry = new T.PlaneGeometry(4.25, 7.3).rotateX(-Math.PI / 2);
    this.models = new Map();
    this.trackDrivers = [];
    this.quality = null;
    this.renderScale = 1;
    this.sampleTime = 0;
    this.sampleFrames = 0;
    this.fastSamples = 0;
    this.time = 0;
    this.cameraMode = 0;
    this.snap = true;
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      onContextLoss();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.snap = true;
      onContextRestore();
    });
    this.setQuality('equilibrada');
  }

  setQuality(key) {
    const quality = qualities[key] ?? qualities.equilibrada;
    if (this.quality === quality) return;
    this.quality = quality;
    this.renderScale = quality.ratio;
    this.sampleTime = this.sampleFrames = this.fastSamples = 0;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.sun.castShadow = this.quality.shadows;
    const economical = key === 'economica';
    this.sky.material.uniforms.detail.value = economical ? 0 : 1;
    this.water.material.uniforms.detail.value = economical ? 0 : 1;
    for (const [mesh, original] of this.scenery) {
      if (economical && !this.lambertMaterials.has(original)) {
        this.lambertMaterials.set(original, new T.MeshLambertMaterial({
          color: original.color, side: original.side, map: original.map,
          emissive: original.emissive, emissiveIntensity: original.emissiveIntensity,
          emissiveMap: original.emissiveMap,
        }));
      }
      mesh.material = economical ? this.lambertMaterials.get(original) : original;
    }
    this.resize();
  }

  resize() {
    const ratio = Math.min(devicePixelRatio, 1.5) * this.renderScale;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.effects?.resize(ratio);
  }

  getModel(color, variant, player) {
    const key = [color, variant, player].join('/');
    if (this.models.has(key)) return this.models.get(key);
    const car = makeCar(color, variant, player);
    const shadow = new T.Mesh(this.shadowGeometry, this.shadowMaterial);
    if (!player) car.root.traverse(object => { if (object.isMesh) object.castShadow = false; });
    this.scene.add(car.root, shadow);
    const model = { ...car, shadow };
    this.models.set(key, model);
    return model;
  }

  prepare(race, variant) {
    for (const model of this.models.values()) model.root.visible = model.shadow.visible = false;
    this.trackDrivers = race.drivers.map((driver, i) => this.getModel(driver.color, i === 0 ? variant : (i - 1) % 3, i === 0));
    this.snap = true;
    this.effects.reset();
  }

  showCar(driver, model, dt, visible = true) {
    const road = pose(driver.distance);
    const height = road.y;
    model.root.visible = model.shadow.visible = visible;
    if (!visible) return;
    model.root.position.set(driver.x, height + 0.011, driver.z);
    model.root.rotation.set(0, driver.yaw, 0);
    model.chassis.rotation.x = -road.pitch + driver.load * 0.044;
    model.chassis.rotation.z = -driver.steering * Math.min(driver.speed / 50, 1) * 0.091;
    model.chassis.position.y = Math.sin(this.time * 31) * Math.min(driver.speed / 60, 1) * (driver.offroad ? 0.092 : 0.022);
    model.tail.emissiveIntensity = driver.braking ? 4.25 : 1.95;
    for (const wheel of model.wheels) {
      wheel.steering.rotation.y = wheel.front ? -driver.steering * 0.35 : 0;
      wheel.spinning.rotation.x += driver.speed * dt / 0.46 * (driver.reverse ? 1 : -1);
    }
    model.shadow.position.set(driver.x, height + 0.034, driver.z);
    model.shadow.rotation.set(-road.pitch, driver.yaw, 0, 'YXZ');
  }

  adjustResolution(dt) {
    this.sampleTime += dt;
    this.sampleFrames++;
    if (this.sampleTime < 1.55) return;
    const fps = this.sampleFrames / this.sampleTime;
    this.fastSamples = fps >= 57 ? this.fastSamples + 1 : 0;
    const next = fps < 42 ? Math.max(this.quality.floor, this.renderScale * 0.82)
      : this.fastSamples >= 4 ? Math.min(this.quality.ratio, this.renderScale + 0.07) : this.renderScale;
    this.sampleTime = this.sampleFrames = 0;
    if (Math.abs(this.renderScale - next) < 0.005) return;
    this.renderScale = next;
    this.resize();
  }

  draw(race, dt, mode, reduceMotion, variant) {
    const p = race.player;
    if (dt > 0) this.adjustResolution(dt);
    this.time += dt;
    this.water.material.uniforms.seconds.value = this.time;
    const road = pose(p.distance);
    this.sun.target.position.set(p.x, road.y, p.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(sunDirection, 57);
    this.sun.position.y += 28;

    if (mode === 'garagem') {
      const angle = p.yaw - 0.96 + Math.sin(this.time * 0.32) * (reduceMotion ? 0 : 0.18);
      this.eye.set(p.x + Math.sin(angle) * 7.6, road.y + 2.35, p.z + Math.cos(angle) * 7.6);
      this.look.set(p.x, road.y + 0.63, p.z);
      const cameraOffset = this.camera.aspect > 1.1 ? -this.camera.aspect * 0.49 : 0;
      this.look.x += Math.cos(angle) * cameraOffset;
      this.look.z -= Math.sin(angle) * cameraOffset;
      for (const model of this.models.values()) model.root.visible = model.shadow.visible = false;
      this.showCar(p, this.getModel(p.color, variant, true), dt);
    } else {
      for (let i = 0; i < race.drivers.length; i++) {
        const driver = race.drivers[i];
        const near = i === 0 || Math.hypot(driver.x - p.x, driver.z - p.z) < 170;
        this.showCar(driver, this.trackDrivers[i], dt, near);
      }
      const camera = this.cameraMode;
      const heading = p.yaw;
      const intro = reduceMotion ? 0 : Math.max(0, race.countdown - 2.45);
      const gap = camera === 2 ? -1.37 : camera === 1 ? 5.5 : 8.45;
      const lift = camera === 2 ? 1.23 : camera === 1 ? 1.92 : 4.15;
      const back = gap + (camera === 2 ? 0 : intro * 2.2);
      const viewHeading = heading + intro * 0.26;
      this.eye.set(p.x - Math.sin(viewHeading) * back, road.y + lift + intro * 0.54, p.z - Math.cos(viewHeading) * back);
      const look = camera === 2 ? 16 : camera === 1 ? 16 : 15;
      const lookHeight = camera === 2 ? 1.62 : camera === 1 ? 1.20 : 0.82;
      const lead = pose(p.distance + look);
      this.look.set(p.x + Math.sin(heading) * look, road.y + lookHeight + (lead.y - road.y) * 0.65, p.z + Math.cos(heading) * look);
      if (p.contact > 0 && !reduceMotion && dt > 0) {
        this.eye.y += Math.sin(this.time * 95) * p.contact * 0.22;
        this.eye.x += Math.cos(this.time * 97) * p.contact * 0.11;
      }
      if (dt > 0) this.effects.update(p, dt, this.quality, race.event);
    }

    const follow = mode === 'garagem' ? 5 : this.cameraMode === 2 ? 14 : 8;
    const blend = this.snap ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * follow);
    this.camera.position.lerp(this.eye, blend);
    this.target.lerp(this.look, blend);
    this.camera.lookAt(this.target);
    this.camera.fov = T.MathUtils.lerp(this.camera.fov,
      mode === 'garagem' ? 48 : 62 + (reduceMotion ? 0 : clamp(p.speed * 0.13 + (p.boosting ? 5 : 0), 0, 13)), blend);
    this.camera.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
    for (const flag of this.flags) {
      const geometry = flag.geometry;
      const attr = geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i);
        attr.setZ(i, Math.sin(this.time * 3.2 + attr.getY(i) + x * 4 + flag.position.z) * (0.56 - x) * 0.15);
      }
      attr.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
    this.snap = false;
  }
}
