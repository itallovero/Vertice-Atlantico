import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.VERTICE_TEST_URL ?? 'http://127.0.0.1:3000/';
const captures = process.env.VERTICE_CAPTURES ?? 'test-results';
await mkdir(captures, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('response', response => {
  if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
});
const button = name => page.getByRole('button', { name, exact: true });
const diag = () => page.evaluate(() => window.verticeDiagnostics());
const until = (predicate, timeout = 45000) => page.waitForFunction(predicate, null, { timeout, polling: 150 });

try {
  await page.addInitScript(() => {
    window.testPad = null;
    Object.defineProperty(navigator, 'getGamepads', { value: () => window.testPad ? [window.testPad] : [] });
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('#game-title').waitFor();
  await page.screenshot({ path: join(captures, 'menu.png') });
  await button('Controles').click();
  assert.match(await page.locator('#dialog').innerText(), /Freio de mão/);
  await page.keyboard.press('Escape');
  await button('Opções').click();
  await page.locator('[name="quality"]').selectOption('economica');
  await page.locator('[name="difficulty"]').selectOption('turista');
  await page.keyboard.press('Escape');
  await button('Garagem').click();
  await page.locator('#garage').waitFor();
  await button('Próximo carro').click();
  assert.equal(await page.locator('#car-model').textContent(), 'Salitre');
  await button('Próximo carro').click();
  assert.equal(await page.locator('#car-model').textContent(), 'Farol');
  await button('Carro anterior').click();
  await button('Carro anterior').click();
  await button('Início').click();
  await page.reload({ waitUntil: 'networkidle' });
  await button('Correr agora').first().click();
  await until(() => window.verticeDiagnostics().countdown > 0.3);
  assert.equal(await page.locator('#standings li').count(), 6);
  assert.equal((await diag()).audio, 'running');
  await page.keyboard.down('w');
  await until(() => window.verticeDiagnostics().speed > 7);
  await page.keyboard.down('Shift');
  await until(() => window.verticeDiagnostics().boosting);
  const charge = (await diag()).charge;
  await until(() => window.verticeDiagnostics().charge < 0.50);
  assert.ok((await diag()).charge < charge);
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  await page.keyboard.press('c');
  assert.equal((await diag()).camera, 1);
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'Em pausa' }).waitFor();
  const pausedTime = (await diag()).raceTime;
  await page.waitForTimeout(450);
  assert.equal((await diag()).raceTime, pausedTime);
  await button('Controles').click();
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'Em pausa' }).waitFor();
  await button('Continuar').click();
  await page.keyboard.press('r');
  await until(() => window.verticeDiagnostics().speed < 0.1);
  await page.keyboard.down('s');
  await until(() => window.verticeDiagnostics().gear === 'R');
  await page.keyboard.up('s');
  await page.keyboard.press('Escape');
  await button('Reiniciar corrida').click();
  await until(() => window.verticeDiagnostics().countdown > 0.15);
  assert.equal((await diag()).raceTime, 0);
  await page.keyboard.press('Escape');
  await button('Voltar ao menu').click();
  await page.getByRole('button', { name: /Contra o Relógio/ }).click();
  await button('Opções').click();
  await page.locator('[name="camera"]').selectOption('0');
  await page.keyboard.press('Escape');
  await button('Correr agora').first().click();
  await until(() => window.verticeDiagnostics().screen === 'race');
  const sample = await page.evaluate(() => new Promise(resolve => {
    const durations = [];
    let last = performance.now();
    const start = last;
    const pad = { mapping: 'standard', axes: [0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
    window.testPad = pad;
    const update = now => {
      const d = window.verticeDiagnostics();
      if (d.modal === 'results') {
        durations.sort((a, b) => a - b);
        const sum = durations.reduce((total, value) => total + value, 0);
        resolve({ seconds: d.raceTime, lapTimes: d.lapTimes, samples: durations.length,
          meanFps: 1000 * durations.length / sum, p95ms: durations[Math.floor(durations.length * .95)] });
        return;
      }
      if (now - start > 90000) {
        resolve({ timeout: d });
        return;
      }
      if (d.raceTime > 4 && d.raceTime < 27) durations.push(now - last);
      last = now;
      const targetHeading = Math.atan2(d.path.x - d.x, d.path.z - d.z);
      const error = Math.atan2(Math.sin(targetHeading - d.yaw), Math.cos(targetHeading - d.yaw));
      const targetSpeed = Math.max(25, 64 - 29 * (d.curvature + Math.abs(error) * .31));
      const steer = Math.max(-1, Math.min(1, -error * 3.8));
      pad.axes[0] = steer ? Math.sign(steer) * (0.12 + Math.abs(steer) * 0.88) : 0;
      pad.buttons[7].value = d.speed < targetSpeed ? 1 : 0;
      pad.buttons[6].value = d.speed > targetSpeed + 2.8 ? 1 : 0;
      requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
  }));
  assert.ok(!sample.timeout, JSON.stringify(sample));
  assert.equal(sample.lapTimes.length, 1);
  await page.getByRole('heading', { name: 'Resultados' }).waitFor();
  assert.match(await page.locator('#result-record').textContent(), /Novo recorde pessoal/);
  await page.screenshot({ path: join(captures, 'resultados.png') });
  await page.locator('#dialog').getByRole('button', { name: 'Menu principal' }).click();
  assert.match(await page.locator('#time-trial-record').textContent(), /Recorde/);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ browser: browser.version(), viewport: page.viewportSize(), race: sample }, null, 2));
} finally {
  await browser.close();
}
