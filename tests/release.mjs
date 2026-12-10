import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const locations = process.argv.slice(2);
if (!locations.length) throw new Error('Indique pelo menos uma URL de build estático ou de arquivo HTML.');

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
});

try {
  for (const url of locations) {
    const offline = url.startsWith('file:');
    const entry = offline ? 'http://vertice-offline.invalid/' : url;
    const context = await browser.newContext({ viewport: { width: 960, height: 540 }, offline });
    const page = await context.newPage();
    const failures = [];
    const network = [];
    if (offline) {
      // Serve the single file from memory so this check also runs where file:// navigation is restricted.
      const html = await readFile(new URL(url), 'utf8');
      await page.route(entry, route => route.fulfill({ body: html, contentType: 'text/html' }));
    }
    page.on('pageerror', error => failures.push(error.message));
    page.on('console', message => { if (message.type() === 'error') failures.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
    page.on('requestfailed', request => failures.push(`${request.failure()?.errorText} ${request.url()}`));
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && !(offline && request.url() === entry)) network.push(request.url());
    });

    await page.addInitScript(() => {
      localStorage.setItem('vertice.settings.v1', JSON.stringify({ quality: 'economica', music: 0 }));
      const Audio = window.AudioContext;
      window.AudioContext = class extends Audio {
        createDynamicsCompressor() {
          const compressor = super.createDynamicsCompressor();
          const meter = this.createAnalyser();
          compressor.connect(meter);
          window.testAudioLevel = () => {
            const data = new Float32Array(meter.fftSize);
            meter.getFloatTimeDomainData(data);
            return Math.sqrt(data.reduce((energy, x) => energy + x * x, 0) / data.length);
          };
          return compressor;
        }
      };
    });

    await page.goto(entry, { waitUntil: 'networkidle' });
    assert.equal(await page.title(), 'Vértice Atlântico — Arcade de corrida');
    assert.equal(await page.evaluate(() => window.verticeDiagnostics), undefined);
    const artUrl = await page.locator('.hero-art').evaluate(el =>
      getComputedStyle(el).backgroundImage.slice(5, -2));
    assert.ok(await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth > 1400;
    }, artUrl));
    if (offline) assert.match(await page.locator('#third-party-licenses').textContent(), /SIL OPEN FONT LICENSE/i);

    await page.getByRole('button', { name: 'Correr agora', exact: true }).first().click();
    await page.locator('#world').waitFor();
    await page.keyboard.down('w');
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 40,
      null, { timeout: 35000, polling: 120 });
    const audioLevel = await page.evaluate(() => window.testAudioLevel?.());
    assert.ok(audioLevel > 0.005, String(audioLevel));
    const frameSize = await page.locator('#world').evaluate(canvas => [canvas.width, canvas.height]);
    assert.ok(frameSize[0] > 300);
    await page.keyboard.up('w');
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Em pausa' }).waitFor();
    assert.deepEqual(failures, []);
    if (offline) assert.equal(network.length, 0);
    console.log(JSON.stringify({ url, browser: browser.version(), frameSize, audioRms: +audioLevel.toFixed(4),
      httpRequests: network.length, criticalErrors: failures.length }));
    await context.close();
  }
} finally {
  await browser.close();
}
