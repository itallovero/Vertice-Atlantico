import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-900-italic.css';
import '@fontsource-variable/inter/wght.css';
import './style.css';
import { CARS, Race, emptyInput } from './race.js';
import { LENGTH, SECTORS, curvePreview, mod, clamp, pose, angleDelta } from './course.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const menu = $('menu');
const hud = $('hud');
const garage = $('garage');
const world = $('world');
const dialog = $('dialog');
const content = $('dialog-content');
const sound = new Sound();
const keys = new Set();
const touches = new Map();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const recordKey = 'vertice.records.v1';
const settingsKey = 'vertice.settings.v1';

function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}
function persist(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Racing is available when storage is disabled. */ }
}
const saved = readStorage(settingsKey);
const settings = {
  master: Number.isFinite(saved.master) ? clamp(saved.master, 0, 100) : 68,
  music: Number.isFinite(saved.music) ? clamp(saved.music, 0, 100) : 40,
  quality: ['economica', 'equilibrada', 'alta'].includes(saved.quality) ? saved.quality : 'equilibrada',
  difficulty: ['turista', 'esporte', 'lenda'].includes(saved.difficulty) ? saved.difficulty : 'esporte',
  camera: [0, 1, 2].includes(saved.camera) ? saved.camera : 0,
  reduced: Boolean(saved.reduced),
  mute: Boolean(saved.mute),
  car: CARS[saved.car] ? Number(saved.car) : 0,
  mode: saved.mode === 'contra-relogio' ? saved.mode : 'grand-prix',
};
const records = readStorage(recordKey);
const cameraNames = ['Perseguição', 'Baixa', 'Capô'];

let screen = 'home';
let modal = null;
let view = null;
let viewPending = null;
let transitionBusy = false;
let healthy = true;
let race = new Race(settings);
let countdownLabel = '';
let lastRank = '';
let lastHud = 0;
let accumulator = 0;
let previousFrame = performance.now();
let notice = '';
let noticeUntil = 0;
let requestDraw = false;
let input = emptyInput();
let previousPad = new Set();
let activeRaceSettings = { ...settings };

const timeFormat = seconds => {
  const millis = Math.max(0, Math.round(seconds * 1000));
  const min = String(Math.floor(millis / 60000)).padStart(2, '0');
  const sec = String(Math.floor(millis / 1000) % 60).padStart(2, '0');
  return `${min}:${sec}.${String(millis % 1000).padStart(3, '0')}`;
};

const mapBounds = curvePreview.reduce((box, p) => ({
  minX: Math.min(box.minX, p.x), maxX: Math.max(box.maxX, p.x),
  minZ: Math.min(box.minZ, p.z), maxZ: Math.max(box.maxZ, p.z),
}), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });

function drawMap(canvas, drivers = []) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const scale = Math.min((w - 18) / (mapBounds.maxX - mapBounds.minX), (h - 19) / (mapBounds.maxZ - mapBounds.minZ));
  const fit = p => [
    (p.x - (mapBounds.maxX + mapBounds.minX) / 2) * scale + w / 2,
    (p.z - (mapBounds.maxZ + mapBounds.minZ) / 2) * scale + h / 2,
  ];
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  curvePreview.forEach((point, i) => { if (i === 0) ctx.moveTo(...fit(point)); else ctx.lineTo(...fit(point)); });
  ctx.closePath();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#11191fbb';
  ctx.lineWidth = drivers.length ? 12 : 8;
  ctx.stroke();
  ctx.strokeStyle = '#eef5f3c9';
  ctx.lineWidth = drivers.length ? 4 : 3.5;
  ctx.stroke();
  if (drivers.length) {
    const player = drivers[0];
    for (const d of [...drivers.slice(1), player]) {
      ctx.beginPath();
      ctx.arc(...fit(d), d === player ? 6 : 4.2, 0, Math.PI * 2);
      ctx.fillStyle = d === player ? '#ff9168' : d.color;
      ctx.strokeStyle = d === player ? '#fff0da' : '#111720';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }
  } else {
    const [x, y] = fit(curvePreview[0]);
    ctx.fillStyle = '#fc7749';
    ctx.fillRect(x - 4, y - 4, 8, 8);
  }
}
drawMap($('menu-map'));
$('course-length').textContent = `${(LENGTH / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`;

function applySettings() {
  sound.settings(settings.master / 100, settings.music / 100, settings.mute);
  $('sound-toggle').setAttribute('aria-pressed', String(settings.mute));
  $('sound-toggle').setAttribute('aria-label', settings.mute ? 'Ativar áudio' : 'Silenciar áudio');
  $('sound-label').textContent = settings.mute ? 'Áudio desligado' : 'Áudio ligado';
  if (view) {
    if (view.cameraMode !== settings.camera) view.snap = true;
    view.cameraMode = settings.camera;
    view.setQuality(settings.quality);
    requestDraw = true;
  }
  persist(settingsKey, settings);
}

function refreshMenu() {
  const car = CARS[settings.car];
  $('selected-car-name').textContent = `${car.name} ${car.model}`;
  $('selected-car-color').style.backgroundColor = car.color;
  $('car-type').textContent = car.type;
  $('car-name').textContent = car.name;
  $('car-model').textContent = car.model;
  $('car-index').textContent = `${settings.car + 1} / ${CARS.length}`;
  ['stat-speed', 'stat-power', 'stat-grip'].forEach((id, i) => { $(id).value = car.stats[i]; });
  for (const button of document.querySelectorAll('[data-mode]')) {
    const selected = button.dataset.mode === settings.mode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  const best = records[`contra-relogio/${settings.car}`];
  $('time-trial-record').textContent = Number.isFinite(best) ? `Recorde · ${timeFormat(best)}` : '1 volta · recorde pessoal';
}
applySettings();
refreshMenu();

function setScreen(next) {
  screen = next;
  menu.hidden = next === 'race';
  hud.hidden = next !== 'race';
  world.hidden = next === 'home';
  garage.hidden = next !== 'garage';
  menu.classList.toggle('garage-mode', next === 'garage');
  for (const button of menu.querySelectorAll('nav button')) {
    const selected = (button.dataset.action === 'home' && next === 'home') || (button.dataset.action === 'garage' && next === 'garage');
    button.classList.toggle('selected', selected);
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  document.body.classList.remove('boosting');
}

async function ensureView() {
  if (view) return view;
  viewPending ??= import('./view.js').then(({ View }) => {
    view = new View(world, () => {
      healthy = false;
      if (screen === 'race' && modal === null) showModal('pause');
      setNotice('Conexão com a GPU interrompida', 5);
    }, () => { healthy = true; requestDraw = true; });
    applySettings();
    return view;
  });
  try { return await viewPending; }
  catch (error) {
    console.warn('Falha ao iniciar o renderizador WebGL', error.message);
    viewPending = null;
    showModal('error');
    return null;
  }
}

async function boot(target) {
  if (transitionBusy) return;
  transitionBusy = true;
  const buttons = Array.from(document.querySelectorAll('[data-action="start"],[data-action="restart"]'));
  buttons.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
  try {
    if (!await ensureView()) return;
    dismissModal();
    clearInput();
    accumulator = 0;
    notice = '';
    noticeUntil = 0;
    if (target === 'garage') {
      race = new Race({ car: settings.car, mode: 'contra-relogio' });
      view.prepare(race, settings.car);
      setScreen('garage');
      refreshMenu();
      return;
    }
    activeRaceSettings = { ...settings };
    race = new Race(activeRaceSettings);
    view.prepare(race, settings.car);
    setScreen('race');
    world.focus({ preventScroll: true });
    lastRank = '';
    countdownLabel = '';
    updateHud();
  } finally {
    transitionBusy = false;
    buttons.forEach(b => { b.disabled = false; b.removeAttribute('aria-busy'); });
  }
}

function dismissModal() {
  modal = null;
  if (dialog.open) dialog.close();
}

const dialogs = {
  controls: ['DIREÇÃO', 'Controles'],
  settings: ['PREFERÊNCIAS', 'Opções'],
  pause: ['CORRIDA INTERROMPIDA', 'Em pausa'],
  results: ['BANDEIRADA', 'Resultados'],
  error: ['VÉRTICE ATLÂNTICO', 'Gráficos indisponíveis'],
};

function showModal(type) {
  modal = type;
  clearInput();
  document.body.classList.remove('boosting');
  const [kicker, title] = dialogs[type];
  $('dialog-kicker').textContent = kicker;
  $('dialog-title').textContent = title;
  content.replaceChildren();
  const template = $(`${type}-template`);
  if (template) content.append(template.content.cloneNode(true));
  if (type === 'error') {
    const p = document.createElement('p');
    p.className = 'dialog-note';
    p.textContent = 'O jogo precisa de WebGL 2. Ative a aceleração de hardware no navegador ou tente outro navegador compatível.';
    content.append(p);
  }
  if (type === 'settings') {
    const fields = content.querySelector('form').elements;
    for (const name of ['master', 'music', 'quality', 'difficulty', 'camera']) fields.namedItem(name).value = settings[name];
    fields.namedItem('reduced').checked = settings.reduced;
    $('master-output').textContent = `${settings.master}%`;
    $('music-output').textContent = `${settings.music}%`;
  }
  if (type === 'results') fillResults();
  if (!dialog.open) dialog.showModal();
  const first = content.querySelector('button, input, select') ?? dialog.querySelector('.close-button');
  first.focus({ preventScroll: true });
}

function closeModal() {
  if (screen === 'race' && (modal === 'settings' || modal === 'controls')) return showModal('pause');
  if (modal === 'results') return goHome();
  dismissModal();
}

function goHome() {
  clearInput();
  dismissModal();
  setScreen('home');
  refreshMenu();
}

function setNotice(text, duration = 2.2) {
  notice = text;
  noticeUntil = performance.now() + duration * 1000;
}

dialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeModal();
});
content.addEventListener('submit', event => event.preventDefault());
content.addEventListener('input', event => {
  const { name, value, checked } = event.target;
  if (!['master', 'music', 'quality', 'difficulty', 'camera', 'reduced'].includes(name)) return;
  settings[name] = name === 'reduced' ? checked : ['master', 'music', 'camera'].includes(name) ? Number(value) : value;
  if (name === 'master' || name === 'music') $(`${name}-output`).textContent = `${value}%`;
  applySettings();
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { action, mode } = button.dataset;
  if (!action && !mode) return;
  sound.unlock();
  if (action !== 'sound') sound.effect('click');
  if (mode) {
    settings.mode = mode;
    persist(settingsKey, settings);
    refreshMenu();
    return;
  }
  switch (action) {
    case 'home': goHome(); break;
    case 'garage': void boot('garage'); break;
    case 'start':
    case 'restart': void boot('race'); break;
    case 'resume': dismissModal(); world.focus({ preventScroll: true }); break;
    case 'pause':
    case 'settings':
    case 'controls': showModal(action); break;
    case 'close': closeModal(); break;
    case 'sound':
      settings.mute = !settings.mute;
      applySettings();
      if (!settings.mute) sound.effect('click');
      break;
    case 'prev-car':
    case 'next-car':
      settings.car = mod(settings.car + (action === 'next-car' ? 1 : -1), CARS.length);
      persist(settingsKey, settings);
      race = new Race({ car: settings.car, mode: 'contra-relogio' });
      view.prepare(race, settings.car);
      refreshMenu();
      break;
  }
});

const drivingCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);
document.addEventListener('keydown', event => {
  if (modal) {
    if (!event.repeat && modal === 'pause' && event.code === 'KeyP') dismissModal();
    return;
  }
  if (screen !== 'race') {
    if (event.code === 'Enter' && !event.repeat && !event.target.closest('button, input, select')) {
      event.preventDefault();
      sound.unlock();
      void boot('race');
    }
    return;
  }
  if (drivingCodes.has(event.code)) {
    event.preventDefault();
    keys.add(event.code);
    return;
  }
  if (event.repeat) return;
  if (event.code === 'Escape' || event.code === 'KeyP') {
    event.preventDefault();
    showModal('pause');
  }
  if (event.code === 'KeyC') changeCamera();
  if (event.code === 'KeyR') recoverCar();
});

function changeCamera() {
  settings.camera = (settings.camera + 1) % 3;
  applySettings();
  setNotice(`Câmera · ${cameraNames[settings.camera]}`);
}

function recoverCar() {
  race.recover();
  view.snap = true;
  setNotice('Reposicionamento');
}
document.addEventListener('keyup', event => keys.delete(event.code));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  clearInput();
  if (screen === 'race' && !modal) showModal('pause');
});
window.addEventListener('blur', clearInput);
window.addEventListener('resize', () => {
  view?.resize();
  requestDraw = true;
});

function clearInput() {
  keys.clear();
  touches.clear();
  input = emptyInput();
}
for (const button of document.querySelectorAll('[data-drive]')) {
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    if (screen !== 'race' || modal) return;
    button.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, button.dataset.drive);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, event => touches.delete(event.pointerId));
  }
}
function inputState(pad) {
  const drive = name => Array.from(touches.values()).includes(name);
  const down = (first, second, touch) => keys.has(first) || keys.has(second) || drive(touch);
  const axis = pad?.axes[0] ?? 0;
  const steering = Number(down('KeyD', 'ArrowRight', 'right')) - Number(down('KeyA', 'ArrowLeft', 'left'));
  const analog = Math.abs(axis) > 0.12 ? Math.sign(axis) * (Math.abs(axis) - 0.12) / 0.88 : 0;
  return {
    throttle: down('KeyW', 'ArrowUp', 'throttle') ? 1 : (pad?.buttons[7]?.value ?? 0),
    brake: down('KeyS', 'ArrowDown', 'brake') ? 1 : (pad?.buttons[6]?.value ?? 0),
    steer: steering || analog,
    drift: keys.has('Space') || drive('drift') || pad?.buttons[2]?.pressed,
    boost: down('ShiftLeft', 'ShiftRight', 'boost') || pad?.buttons[0]?.pressed,
  };
}
function rankedRow(driver, index, result = false) {
  const row = document.createElement('li');
  if (driver === race.player) row.className = 'current';
  for (const value of [index + 1, driver.name]) {
    const span = document.createElement('span');
    span.textContent = value;
    row.append(span);
  }
  if (result) {
    const time = document.createElement('span');
    time.textContent = driver.finish === null ? 'Em pista' : timeFormat(driver.finish);
    row.append(time);
  } else {
    const marker = document.createElement('i');
    marker.style.setProperty('--driver', driver.color);
    row.insertBefore(marker, row.lastChild);
  }
  return row;
}
function updateHud() {
  const player = race.player;
  const ranking = race.ranking();
  const standingsId = ranking.map(driver => driver.name).join('/');
  if (standingsId !== lastRank) {
    lastRank = standingsId;
    const grandPrix = race.mode === 'grand-prix';
    $('position-block').hidden = !grandPrix;
    $('standings').hidden = !grandPrix;
    $('position').innerHTML = `${ranking.indexOf(player) + 1}<small>/ ${ranking.length}</small>`;
    $('standings').replaceChildren(...ranking.map((driver, i) => rankedRow(driver, i)));
  }
  $('lap').innerHTML = `${race.lap}<small>/ ${race.laps}</small>`;
  $('clock').textContent = timeFormat(race.time);
  $('best-lap').textContent = player.lapTimes.length ? `Melhor volta ${timeFormat(Math.min(...player.lapTimes))}` : '';
  const kmh = Math.round(player.speed * 3.6);
  $('speed').textContent = String(kmh).padStart(3, '0');
  $('speed').parentElement.parentElement.style.setProperty('--arc', `${Math.min(kmh / 300, 1) * 252}deg`);
  $('gear').textContent = player.reverse ? 'R' : kmh < 2 ? 'N' : Math.min(6, 1 + Math.floor(kmh / 49));
  $('nitro-fill').style.transform = `scaleX(${player.boost})`;
  const percent = String(Math.floor(player.boost * 100));
  $('nitro-value').textContent = `${percent}%`;
  $('nitro-fill').parentElement.setAttribute('aria-valuenow', percent);
  $('race-hint').hidden = race.time > 4.6;
  const distance = player.distance < 0 ? 0 : mod(player.distance, LENGTH);
  const sector = SECTORS.findLast(value => value.distance <= distance);
  $('sector-name').textContent = sector.name;
  drawMap($('race-map'), race.drivers);
  const label = race.countdown > 0 ? String(Math.min(3, Math.ceil(race.countdown))) : race.time < 0.74 ? 'Vai!' : '';
  if (label !== countdownLabel) {
    countdownLabel = label;
    $('countdown').textContent = label;
    $('countdown').hidden = !label;
    $('countdown').classList.toggle('go', label === 'Vai!');
    if (label) sound.effect(label === 'Vai!' ? 'go' : 'count');
  }
  const message = performance.now() < noticeUntil ? notice : race.wrongWay ? 'Sentido contrário · R para reposicionar' : player.drifting && Math.abs(player.sideSpeed) > 3.2 ? 'Drift · recarregando nitro' : '';
  $('race-message').hidden = !message;
  $('race-message').textContent = message;
  document.body.classList.toggle('boosting', player.boosting && !settings.reduced && !motion.matches);
}

function fillResults() {
  const ranked = race.ranking();
  const position = ranked.indexOf(race.player) + 1;
  const grandPrix = race.mode === 'grand-prix';
  const key = grandPrix ? `grand-prix/${activeRaceSettings.difficulty}/${activeRaceSettings.car}` : `contra-relogio/${activeRaceSettings.car}`;
  const best = records[key];
  const time = race.player.finish;
  const isRecord = !Number.isFinite(best) || time < best;
  if (isRecord) {
    records[key] = time;
    persist(recordKey, records);
  }
  $('result-label').textContent = grandPrix ? 'POSIÇÃO FINAL' : 'VOLTA RÁPIDA';
  $('result-position').textContent = grandPrix ? `${position}º / ${ranked.length}` : timeFormat(race.player.lapTimes[0]);
  $('result-time').textContent = timeFormat(time);
  $('result-record').hidden = false;
  $('result-record').textContent = isRecord ? 'Novo recorde pessoal!' : `Seu recorde  ·  ${timeFormat(best)}`;
  $('results-list').hidden = !grandPrix;
  $('results-list').replaceChildren(...ranked.map((driver, i) => rankedRow(driver, i, true)));
  sound.effect(!grandPrix || position === 1 ? 'win' : 'finish');
}

function activeGamepad() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).find(pad => pad?.mapping === 'standard');
  } catch (error) {
    if (error.name === 'SecurityError') return undefined;
    throw error;
  }
}

function frame(now) {
  const dt = Math.min((now - previousFrame) / 1000, 0.75);
  previousFrame = now;
  const pad = screen === 'race' ? activeGamepad() : undefined;
  const heldButtons = new Set();
  if (pad) {
    for (const code of [3, 5, 9]) if (pad.buttons[code]?.pressed) heldButtons.add(code);
    const tapped = code => heldButtons.has(code) && !previousPad.has(code);
    if (tapped(9) && modal === 'pause') dismissModal();
    else if (tapped(9) && !modal) showModal('pause');
    if (!modal && tapped(3)) recoverCar();
    if (!modal && tapped(5)) changeCamera();
  }
  previousPad = heldButtons;
  const running = healthy && screen === 'race' && !modal && !document.hidden;
  if (running) {
    input = inputState(pad);
    accumulator += dt;
    let impact = false;
    let lap = false;
    while (accumulator >= 1 / 120) {
      race.update(1 / 120, input);
      impact ||= race.event === 'hit';
      lap ||= race.event === 'lap';
      accumulator -= 1 / 120;
      if (race.player.finish !== null) break;
    }
    if (impact) sound.effect('hit');
    if (lap) {
      sound.effect('lap');
      setNotice(race.player.finish === null ? `Volta ${race.lap} de ${race.laps} · Nitro +22%` : 'Bandeirada!');
    }
    if (now - lastHud > 51) {
      updateHud();
      lastHud = now;
    }
    if (race.player.finish !== null) {
      updateHud();
      showModal('results');
    }
  }
  if (view && healthy && (running || screen === 'garage' || requestDraw && screen === 'race')) {
    view.draw(race, running || screen === 'garage' ? dt : 0, screen === 'garage' ? 'garagem' : 'race',
      settings.reduced || motion.matches, settings.car);
    requestDraw = false;
  }
  sound.update(race.player, input, running, modal !== 'pause' && modal !== 'results' && !document.hidden);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  window.verticeDiagnostics = () => {
    const p = race.player;
    const path = pose(p.distance + 16 + p.speed * 0.23);
    const here = pose(p.distance);
    const curvature = Math.max(...[18, 34, 50, 65].map(d =>
      Math.abs(angleDelta(pose(p.distance + d).heading, here.heading)) * 35 / d));
    return { screen, modal, healthy, raceTime: race.time, countdown: race.countdown, lap: race.lap,
      x: p.x, z: p.z, yaw: p.yaw, speed: p.speed, sideSpeed: p.sideSpeed, distance: p.distance,
      lateral: p.lateral, gear: $('gear').textContent, boosting: p.boosting, charge: p.boost,
      path, curvature, mode: race.mode, lapTimes: p.lapTimes.slice(), pos: race.ranking().indexOf(p) + 1,
      audio: sound.ctx?.state, camera: settings.camera, quality: settings.quality, drawCalls: view?.renderer.info.render.calls, triangles: view?.renderer.info.render.triangles };
  };
}
