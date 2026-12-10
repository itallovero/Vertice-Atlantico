import { LENGTH, LAPS, ROAD, WALL, pose, project, angleDelta, clamp, mod } from './course.js';

export const CARS = [
  { name: 'VTR-08', model: 'Turbina', type: 'Equilibrado', color: '#fa672c', max: 68, power: 21.5, grip: 8.5, steer: 1.47, stats: [83, 86, 83] },
  { name: 'SLT-42', model: 'Salitre', type: 'Velocidade', color: '#42bad2', max: 74, power: 19, grip: 7.6, steer: 1.32, stats: [96, 75, 72] },
  { name: 'FRL-16', model: 'Farol', type: 'Aderência', color: '#f0c759', max: 63, power: 23, grip: 10, steer: 1.63, stats: [73, 92, 97] },
];

const opponents = [
  ['R. RIVA', '#52bed6', 0.98], ['M. VALE', '#e59749', 0.93],
  ['I. ROCHA', '#d44c57', 0.96], ['S. NORTE', '#d9dfd3', 0.88],
  ['L. PIRES', '#8871d8', 0.91],
];

const AI_SPEED = { turista: 0.86, esporte: 1, lenda: 1.15 };
export const emptyInput = () => ({ throttle: false, brake: false, steer: 0, drift: false, boost: false });
const approach = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));

function makeDriver(name, color, distance, lateral) {
  const point = pose(distance, lateral);
  return {
    name, color, distance, lateral, x: point.x, z: point.z, yaw: point.heading,
    vx: 0, vz: 0, speed: 0, sideSpeed: 0, steering: 0, load: 0, offroad: false,
    boosting: false, drifting: false, braking: false, boost: 0.60,
    contact: 0, finish: null, lapTimes: [], lapStart: null,
  };
}

export class Race {
  constructor({ car = 0, mode = 'grand-prix', difficulty = 'esporte' } = {}) {
    this.car = CARS[car] ?? CARS[0];
    this.mode = mode;
    this.laps = mode === 'contra-relogio' ? 1 : LAPS;
    this.aiFactor = AI_SPEED[difficulty] ?? 1;
    this.player = makeDriver('VOCÊ', this.car.color, mode === 'grand-prix' ? -28 : -8, mode === 'grand-prix' ? 2.5 : 0);
    this.ai = mode === 'grand-prix' ? opponents.map(([name, color, skill], i) => ({
      ...makeDriver(name, color, -5 - Math.floor(i / 2) * 8.5, i % 2 === 0 ? -2.5 : 2.5),
      skill, lane: i % 2 === 0 ? -2.5 : 2.5, phase: i * 1.7,
    })) : [];
    this.drivers = [this.player, ...this.ai];
    this.time = 0;
    this.countdown = 3.45;
    this.event = ' ';
    this.resetCooldown = 0;
  }

  get lap() { return Math.min(this.laps, 1 + this.player.lapTimes.length); }
  get wrongWay() {
    const heading = pose(this.player.distance).heading;
    return this.player.speed > 4 && Math.cos(this.player.yaw - heading) * (this.player.reverse ? -1 : 1) < -0.55;
  }

  ranking() {
    return this.drivers.slice().sort((a, b) => {
      if (a.finish !== null || b.finish !== null) return (a.finish ?? Infinity) - (b.finish ?? Infinity);
      return b.distance - a.distance;
    });
  }

  recover() {
    if (this.countdown > 0 || this.resetCooldown > 0 || this.player.finish !== null) return;
    const p = this.player;
    const distance = Math.max(this.mode === 'grand-prix' ? -28 : -8, p.distance - 6);
    const point = pose(distance);
    Object.assign(p, { x: point.x, z: point.z, yaw: point.heading, vx: 0, vz: 0, distance, lateral: 0, speed: 0, sideSpeed: 0, boost: Math.max(0, p.boost - 0.15) });
    this.resetCooldown = 0.9;
  }

  update(dt, input = emptyInput()) {
    this.event = '';
    if (this.countdown > 0) {
      this.countdown = Math.max(0, this.countdown - dt);
      this.player.steering = approach(this.player.steering, input.steer ?? 0, 11, dt);
      return;
    }
    this.time += dt;
    this.resetCooldown = Math.max(0, this.resetCooldown - dt);
    for (const driver of this.drivers) driver.contact = Math.max(0, driver.contact - dt);
    this.drive(dt, input);
    this.driveOpponents(dt);
    this.collide();
    for (const driver of this.drivers) this.updateLaps(driver);
  }

  drive(dt, input) {
    const p = this.player;
    const car = this.car;
    const offroad = Math.abs(p.lateral) > ROAD;
    p.offroad = offroad;
    let forward = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw);
    let lateral = -p.vx * Math.cos(p.yaw) + p.vz * Math.sin(p.yaw);
    p.steering = approach(p.steering, input.steer ?? 0, input.steer ? 8 : 12, dt);
    p.braking = Boolean(input.brake && forward > 1);
    p.drifting = Boolean(input.drift && forward > 9);
    p.boosting = input.boost && input.throttle && !offroad && forward > 6 && p.boost > 0.006;
    p.boost = clamp(p.boost + dt * (p.boosting ? -0.29 : p.drifting && Math.abs(lateral) > 2.8 ? 0.23 : 0.037), 0, 1);

    let force = -Math.sign(forward) * (0.32 + 0.012 * Math.abs(forward) + 0.0024 * forward * forward);
    if (input.throttle) force += input.throttle * (forward < -0.4 ? 32 : car.power * (1 - 0.23 * clamp(forward / car.max, 0, 1)));
    if (input.brake) force -= input.brake * (forward > 0.7 ? 37 : 7.5);
    if (p.boosting) force += 20;
    if (offroad) force -= Math.sign(forward) * (1.5 + 0.19 * Math.abs(forward));
    if (p.drifting) force -= 3.4;
    p.load = approach(p.load, clamp(force / 32, -1, 1), 8, dt);
    forward = clamp(forward + force * dt, -10, car.max + (p.boosting ? 11 : 2));
    if (!input.throttle && !input.brake && Math.abs(forward) < 0.13) forward = 0;

    const steerRate = car.steer * Math.min(1, Math.abs(forward) / 9) / (1 + Math.abs(forward) * 0.013);
    const yawStep = -p.steering * Math.sign(forward) * steerRate * (p.drifting ? 1.37 : 1) * (offroad ? 0.75 : 1) * dt;
    p.yaw += yawStep;
    lateral = (lateral * Math.cos(yawStep) + forward * Math.sin(yawStep)) *
      Math.exp(-dt * (p.drifting ? 1.35 : offroad ? car.grip * 0.54 : car.grip));
    p.vx = forward * Math.sin(p.yaw) - lateral * Math.cos(p.yaw);
    p.vz = forward * Math.cos(p.yaw) + lateral * Math.sin(p.yaw);
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const nearest = project(p.x, p.z, p.distance);
    p.distance = nearest.distance;
    p.lateral = nearest.lateral;

    if (Math.abs(p.lateral) > WALL - 0.85) {
      p.lateral = Math.sign(p.lateral) * (WALL - 0.9);
      const edge = pose(p.distance, p.lateral);
      p.x = edge.x;
      p.z = edge.z;
      const along = p.vx * edge.fx + p.vz * edge.fz;
      const across = -p.vx * edge.fz + p.vz * edge.fx;
      p.vx = along * edge.fx * 0.84 + across * edge.fz * 0.45;
      p.vz = along * edge.fz * 0.84 - across * edge.fx * 0.45;
      if (p.contact === 0 && Math.abs(across) > 3) this.hit(p);
    }
    p.speed = Math.hypot(p.vx, p.vz);
    p.reverse = forward < -0.2;
    p.sideSpeed = lateral;
  }

  driveOpponents(dt) {
    for (const ai of this.ai) {
      const here = pose(ai.distance);
      const ahead = pose(ai.distance + 23 + ai.speed * 0.57);
      const farther = pose(ai.distance + 52 + ai.speed * 0.45);
      const turn = Math.max(Math.abs(angleDelta(ahead.heading, here.heading)), Math.abs(angleDelta(farther.heading, ahead.heading)) * 0.8);
      let desired = (62 - Math.min(turn, 1.45) * 28) * ai.skill * this.aiFactor;
      let lane = clamp(ai.lane * 0.48 + angleDelta(ahead.heading, here.heading) * -1.5 + Math.sin(ai.distance * 0.013 + ai.phase) * 0.65, -4.5, 4.5);
      const traffic = ai.finish === null ? this.drivers.find(other => other !== ai && other.distance > ai.distance &&
        other.distance - ai.distance < 19 && Math.abs(other.lateral - ai.lateral) < 2.3) : null;
      if (traffic) {
        const left = traffic.lateral - 3.1;
        const right = traffic.lateral + 3.1;
        const choice = ai.lateral <= traffic.lateral ? (left >= -5.4 ? left : right) : (right <= 5.4 ? right : left);
        lane = clamp(choice, -5.4, 5.4);
        if (traffic.distance - ai.distance < 7) desired = Math.min(desired, traffic.speed + 1);
      }
      ai.braking = ai.speed > desired + 3;
      ai.speed += clamp(desired - ai.speed, -25 * dt, 15.8 * dt);
      ai.distance += ai.speed * dt;
      const lateral = ai.lateral;
      ai.lateral = approach(ai.lateral, lane, 2.2 * clamp(ai.speed / 19, 0, 1), dt);
      const point = pose(ai.distance, ai.lateral);
      ai.x = point.x;
      ai.z = point.z;
      ai.steering = clamp(angleDelta(here.heading, ahead.heading) * 1.2, -1, 1);
      ai.yaw = point.heading - clamp(Math.atan2((ai.lateral - lateral) / dt, Math.max(ai.speed, 8)), -0.17, 0.17);
    }
  }

  hit(driver) {
    driver.contact = 0.45;
    if (driver === this.player) this.event = 'hit';
  }

  collide() {
    const p = this.player;
    for (const ai of this.ai) {
      if (Math.abs(p.distance - ai.distance) > 5 || Math.abs(p.lateral - ai.lateral) > 2.2) continue;
      const lateralGap = p.lateral - ai.lateral;
      const forwardGap = p.distance - ai.distance;
      if (Math.abs(forwardGap) * 0.42 > Math.abs(lateralGap)) {
        p.distance = ai.distance + (Math.sign(forwardGap) || -1) * 4.3;
        if (forwardGap < 0) {
          const factor = Math.min(0.96, (ai.speed + 1) / Math.max(p.speed, 4));
          p.vx *= factor;
          p.vz *= factor;
        }
      } else {
        p.lateral = clamp(ai.lateral + (Math.sign(lateralGap) || 1) * 2.22, -WALL + 0.9, WALL - 0.9);
        p.vx *= 0.94;
        p.vz *= 0.94;
      }
      const point = pose(p.distance, p.lateral);
      p.x = point.x;
      p.z = point.z;
      if (p.contact === 0) this.hit(p);
    }
  }

  updateLaps(driver) {
    if (driver.finish !== null || driver.distance < 0) return;
    if (driver.lapStart === null) driver.lapStart = this.time;
    const target = (driver.lapTimes.length + 1) * LENGTH;
    if (driver.distance < target) return;
    driver.lapTimes.push(this.time - driver.lapStart);
    driver.lapStart = this.time;
    if (driver === this.player) {
      driver.boost = Math.min(1, driver.boost + 0.22);
      this.event = 'lap';
    }
    if (driver.lapTimes.length === this.laps) driver.finish = this.time;
  }

  progress(driver) {
    return mod(driver.distance, LENGTH) / LENGTH;
  }
}
