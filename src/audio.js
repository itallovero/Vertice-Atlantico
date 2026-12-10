const bass = [38, 38, 45, 36, 38, 48, 43, 36];
const arp = [62, 69, 72, 65, 62, 69, 74, 65];
const frequency = note => 440 * 2 ** ((note - 69) / 12);

export class Sound {
  constructor() {
    this.ctx = null;
    this.masterVolume = 0.68;
    this.musicVolume = 0.40;
    this.mute = false;
    this.beat = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const a = this.ctx = new Audio();
    this.master = a.createGain();
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 5;
    this.master.connect(comp).connect(a.destination);
    this.master.gain.value = this.mute ? 0 : this.masterVolume;
    this.music = a.createGain();
    this.music.gain.value = this.musicVolume;
    this.music.connect(this.master);
    this.motorGain = a.createGain();
    this.motorGain.gain.value = 0;
    this.motorFilter = a.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 320;
    this.motorFilter.Q.value = 1.0;
    this.motorFilter.connect(this.motorGain).connect(this.master);
    const wave = a.createPeriodicWave(new Float32Array(8), new Float32Array([0, 0.74, 0.32, 0.49, 0.22, 0.17, 0.11, 0.1]));
    this.motor = a.createOscillator();
    this.motor.setPeriodicWave(wave);
    this.motor.frequency.value = 44;
    this.motor.connect(this.motorFilter);
    this.motor.start();
    this.sub = a.createOscillator();
    this.sub.type = 'triangle';
    this.sub.frequency.value = 32;
    this.sub.connect(this.motorFilter);
    this.sub.start();
    this.noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const data = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.46 + (Math.random() * 2 - 1) * 0.54;
      data[i] = last;
    }
    const hiss = a.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    this.hissFilter = a.createBiquadFilter();
    this.hissFilter.type = 'bandpass';
    this.hissFilter.Q.value = 0.8;
    this.hissGain = a.createGain();
    this.hissGain.gain.value = 0;
    hiss.connect(this.hissFilter).connect(this.hissGain).connect(this.master);
    hiss.start();
    this.nextBeat = a.currentTime + 0.075;
    void a.resume().catch(() => {});
  }

  settings(masterVolume, musicVolume, mute) {
    this.masterVolume = masterVolume;
    this.musicVolume = musicVolume;
    this.mute = mute;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(mute ? 0 : masterVolume, this.ctx.currentTime, 0.05);
    this.music.gain.setTargetAtTime(musicVolume, this.ctx.currentTime, 0.05);
  }

  tone(f, duration, volume, type = 'sine', when = this.ctx?.currentTime, to = f, channel = this.master) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(f, when);
    osc.frequency.exponentialRampToValueAtTime(to, when + duration);
    osc.type = type;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain).connect(channel);
    osc.start(when);
    osc.stop(when + duration + 0.01);
  }

  effect(name) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (name === 'click') this.tone(390, 0.09, 0.12, 'triangle', t, 190);
    if (name === 'count') this.tone(358, 0.21, 0.19, 'triangle');
    if (name === 'go') this.tone(740, 0.33, 0.22, 'triangle');
    if (name === 'lap') [62, 69, 74].forEach((note, i) => this.tone(frequency(note), 0.28, 0.14, 'triangle', t + i * 0.083));
    if (name === 'win' || name === 'finish') {
      const notes = name === 'win' ? [50, 57, 62, 66, 69, 74] : [57, 62, 65, 62];
      notes.forEach((note, i) => this.tone(frequency(note), 0.54, 0.19, 'triangle', t + i * 0.13));
    }
    if (name === 'hit') {
      this.tone(91, 0.19, 0.3, 'triangle', t, 33);
      const source = this.ctx.createBufferSource();
      source.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1030;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      source.connect(filter).connect(gain).connect(this.master);
      source.start(t, Math.random());
      source.stop(t + 0.28);
    }
  }

  update(driver, input, active, musicOn) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const fraction = driver.speed / 18;
    const gear = Math.min(5, Math.floor(fraction));
    const rpm = 35 + (fraction - gear) * 31 + gear * 5.5 + (driver.boosting ? 15 : 0);
    this.motor.frequency.setTargetAtTime(rpm, now, 0.079);
    this.sub.frequency.setTargetAtTime(rpm * 0.52, now, 0.1);
    this.motorFilter.frequency.setTargetAtTime(260 + rpm * 8 + (input.throttle ? 170 : 0), now, 0.13);
    this.motorGain.gain.setTargetAtTime(active ? 0.077 + (input.throttle ? 0.13 : 0) + driver.speed * 0.0011 : 0, now, 0.15);
    const drag = Math.abs(driver.sideSpeed);
    const hiss = driver.boosting ? 0.19 : driver.drifting ? Math.min(drag * 0.053, 0.29) : driver.offroad ? 0.12 : driver.braking ? 0.045 : 0.014 + driver.speed * 0.00085;
    this.hissFilter.frequency.setTargetAtTime(driver.drifting ? 1900 + drag * 100 : driver.boosting ? 2050 : 440 + driver.speed * 9, now, 0.14);
    this.hissGain.gain.setTargetAtTime(active ? hiss : 0, now, 0.11);
    if (!musicOn || this.mute || this.musicVolume === 0) {
      this.nextBeat = now + 0.075;
      return;
    }
    if (this.nextBeat < now) this.nextBeat = now + 0.018;
    while (this.nextBeat < now + 0.15) {
      const bar = Math.floor(this.beat / 8) % bass.length;
      const beat = this.beat % 8;
      const at = this.nextBeat;
      if (beat % 2 === 0) this.tone(frequency(bass[bar] + (beat === 6 ? 12 : 0)), 0.26, 0.22, 'triangle', at, frequency(bass[bar] + (beat === 6 ? 12 : 0)), this.music);
      if (beat === 0 || beat === 4) this.tone(91, 0.22, 0.24, 'sine', at, 31, this.music);
      if (beat % 2 === 1) {
        const note = arp[(bar + beat) % arp.length] + (beat === 7 ? 12 : 0);
        this.tone(frequency(note), 0.28, 0.092, 'triangle', at, frequency(note), this.music);
      }
      this.beat++;
      this.nextBeat += 0.238;
    }
  }
}
