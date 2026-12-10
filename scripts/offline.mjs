import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build } from 'vite';

const output = resolve(process.argv[2] ?? 'dist/vertice-atlantico.html');
const temp = await mkdtemp(join(tmpdir(), 'vertice-offline-'));

const mimeTypes = {
  webp: 'image/webp',
  png: 'image/png',
  woff: 'font/woff',
  woff2: 'font/woff2',
};
async function inlineAsset(path) {
  const type = mimeTypes[path.split('.').at(-1)];
  if (!type) throw new Error(`Formato de recurso inesperado: ${path}`);
  const bytes = await readFile(path);
  return `data:${type};base64,${bytes.toString('base64')}`;
}

try {
  await build({
    build: {
      outDir: temp,
      emptyOutDir: true,
      chunkSizeWarningLimit: 800,
      modulePreload: false,
      cssCodeSplit: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  let html = await readFile(join(temp, 'index.html'), 'utf8');
  const script = html.match(/<script type="module"[^>]* src="([^"]+)"><\/script>/);
  const stylesheet = html.match(/<link rel="stylesheet"[^>]* href="([^"]+)">/);
  const favicon = html.match(/<link rel="icon" href="([^"]+)"/);
  if (!script || !stylesheet || !favicon) throw new Error('Recursos de entrada ausentes no build.');
  const javascript = await readFile(join(temp, script[1]), 'utf8');
  const cssPath = join(temp, stylesheet[1]);
  let css = await readFile(cssPath, 'utf8');
  for (const entry of css.matchAll(/url\((['"]?)(?!data:)([^'")]+)\1\)/g)) {
    const url = entry[2];
    css = css.replaceAll(entry[0], `url(${await inlineAsset(resolve(dirname(cssPath), url))})`);
  }
  const icon = await inlineAsset(join(temp, favicon[1]));
  const licenses = await Promise.all(['three-MIT.txt', 'inter-OFL.txt', 'barlow-condensed-OFL.txt']
    .map(name => readFile(join(temp, 'licenses', name), 'utf8')));
  const notices = `<script type="text/plain" id="third-party-licenses">\n${licenses.join('\n\n')}\n</script>`;
  html = html.replace(script[0], '').replace('</body>', () => `<script type="module">${javascript.replaceAll(/<\/script/gi, '<\\/script')}</script>\n${notices}\n</body>`);
  html = html.replace(stylesheet[0], () => `<style>${css}</style>`).replace(favicon[0], `<link rel="icon" href="${icon}"`);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, html);
  console.log(output);
} finally {
  await rm(temp, { recursive: true, force: true });
}
