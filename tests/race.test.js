import test from 'node:test';
import assert from 'node:assert/strict';
import { angleDelta, LENGTH, pose, project } from '../src/course.js';
import { CARS, emptyInput, Race } from '../src/race.js';

const dt = 1 / 120;

function simulate(race, seconds, input = {}) {
  const controls = { ...emptyInput(), ...input };
  for (let i = 0; i < seconds / dt; i++) race.update(dt, controls);
}

function driveCourse(race) {
  for (let i = 0; i < 160 / dt && race.player.finish === null; i++) {
    const p = race.player;
    const here = pose(p.distance);
    const aim = pose(p.distance + 16 + p.speed * 0.23);
    const error = angleDelta(Math.atan2(aim.x - p.x, aim.z - p.z), p.yaw);
    const curve = Math.max(...[18, 34, 50, 65].map(d =>
      Math.abs(angleDelta(pose(p.distance + d).heading, here.heading)) * 35 / d));
    const target = Math.max(25, 64 - 29 * (curve + Math.abs(error) * 0.31));
    race.update(dt, {
      steer: Math.abs(error) > 0.024 ? -Math.sign(error) : 0,
      throttle: p.speed < target,
      brake: p.speed > target + 2.8,
      boost: p.speed > 45 && curve < 0.10,
      drift: false,
    });
  }
}

test('course projection preserves lateral position and unwrapped distance near the line', () => {
  for (const distance of [-6, -0.5, 0.8, 43, 280, 701, LENGTH - 0.3, LENGTH + 4, LENGTH * 2 + 320]) {
    for (const lateral of [-8.3, 0, 6.6]) {
      const p = pose(distance, lateral);
      const projected = project(p.x, p.z, distance - 2);
      assert.ok(Math.abs(projected.distance - distance) < 0.65, JSON.stringify({ distance, lateral, projected }));
      assert.ok(Math.abs(projected.lateral - lateral) < 0.08);
    }
  }
});

test('countdown locks the grid, and braking from rest selects reverse', () => {
  const race = new Race({ mode: 'contra-relogio' });
  const original = race.player.distance;
  simulate(race, 2, { throttle: true });
  assert.equal(race.player.distance, original);
  assert.equal(race.time, 0);
  simulate(race, 2.1, { brake: true });
  assert.equal(race.player.reverse, true);
  assert.ok(race.player.distance < original);
});

test('nitro increases acceleration and consumes charge', () => {
  const a = new Race({ mode: 'contra-relogio' });
  const b = new Race({ mode: 'contra-relogio' });
  simulate(a, 4.5, { throttle: true });
  simulate(b, 4.5, { throttle: true });
  simulate(a, 0.65, { throttle: true });
  simulate(b, 0.65, { throttle: true, boost: true });
  assert.ok(b.player.speed > a.player.speed + 5);
  assert.ok(b.player.boost < a.player.boost);
  assert.ok(b.player.boosting);
});

test('a handbrake slide builds lateral slip and recharges nitro', () => {
  const race = new Race({ mode: 'contra-relogio' });
  simulate(race, 5.35, { throttle: true });
  const before = race.player.boost;
  simulate(race, 0.325, { throttle: true, steer: 1, drift: true });
  assert.ok(race.player.drifting);
  assert.ok(Math.abs(race.player.sideSpeed) > 4);
  assert.ok(race.player.boost > before + 0.038);
});

test('wall confines the car and recovery centers it without adding race progress', () => {
  const race = new Race({ mode: 'contra-relogio' });
  simulate(race, 4.0);
  simulate(race, 4.0, { throttle: true, steer: 1 });
  assert.ok(Math.abs(race.player.lateral) < 11.5);
  const distance = race.player.distance;
  race.recover();
  assert.equal(race.player.lateral, 0);
  assert.equal(race.player.speed, 0);
  assert.ok(race.player.distance <= distance);
});

test('models differ on acceleration, grip and top speed', () => {
  assert.equal(CARS.length, 3);
  assert.ok(CARS[1].max > CARS[0].max && CARS[2].grip > CARS[0].grip);
  const salitre = new Race({ car: 1, mode: 'contra-relogio' });
  const farol = new Race({ car: 2, mode: 'contra-relogio' });
  simulate(salitre, 4.95, { throttle: true });
  simulate(farol, 4.95, { throttle: true });
  assert.ok(farol.player.speed > salitre.player.speed + 4);
});

test('a complete timed lap triggers the finish exactly once', () => {
  const race = new Race({ mode: 'contra-relogio' });
  driveCourse(race);
  assert.ok(race.player.finish > 20 && race.player.finish < 65);
  assert.equal(race.player.lapTimes.length, 1);
  assert.ok(race.player.distance >= LENGTH);
  simulate(race, 1);
  assert.equal(race.player.lapTimes.length, 1);
});

test('Grand Prix completes three laps in order and ranks six drivers', () => {
  const race = new Race();
  driveCourse(race);
  const ranked = race.ranking();
  assert.ok(race.player.finish < 155 && race.player.finish > 70);
  assert.equal(race.player.lapTimes.length, 3);
  assert.equal(ranked.length, 6);
  assert.ok(ranked.every(driver => Number.isFinite(driver.finish)));
  assert.deepEqual(ranked.map(d => d.finish), ranked.map(d => d.finish).sort((a, b) => a - b));
});

test('AI difficulty changes race pace without changing the grid', () => {
  const easy = new Race({ difficulty: 'turista' });
  const hard = new Race({ difficulty: 'lenda' });
  assert.deepEqual(easy.ai.map(d => d.distance), hard.ai.map(d => d.distance));
  simulate(easy, 15);
  simulate(hard, 15);
  assert.ok(hard.ranking()[0].distance > easy.ranking()[0].distance + 50);
});
