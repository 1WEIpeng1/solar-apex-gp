// All sound is synthesised with WebAudio: an engine hum pitched by speed, skid noise, the
// countdown beeps, a lap chime and a small bass-and-hat music loop. Nothing is fetched. The
// context is created lazily on the first user gesture, so a quiet page load stays silent.
export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;

  // A short, bright bassline that loops under the race (A minor, driving eighths).
  const BASS_NOTES = [55, 0, 55, 65.41, 55, 0, 82.41, 73.42, 55, 0, 55, 65.41, 49, 0, 58.27, 73.42];
  const STEP_SECONDS = 0.21;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);

      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 90;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();

      const noiseLength = context.sampleRate;
      const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = context.createBufferSource();
      skidSource.buffer = noiseBuffer;
      skidSource.loop = true;
      const skidFilter = context.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 800;
      skidFilter.Q.value = 1.2;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();

      musicGain = context.createGain();
      musicGain.gain.value = 0.16;
      musicGain.connect(master);
      musicTimer = window.setInterval(scheduleMusicStep, STEP_SECONDS * 1000);
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  function scheduleMusicStep() {
    if (!context || context.state !== 'running') return;
    const note = BASS_NOTES[musicStep % BASS_NOTES.length];
    musicStep += 1;
    if (note === 0) return;
    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = note;
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0.9, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + STEP_SECONDS * 0.95);
    osc.connect(gain);
    gain.connect(musicGain);
    osc.start(now);
    osc.stop(now + STEP_SECONDS);
    // A soft hat tick on every other step.
    if (musicStep % 2 === 0) {
      const tick = context.createOscillator();
      tick.type = 'sine';
      tick.frequency.value = 6000;
      const tickGain = context.createGain();
      tickGain.gain.setValueAtTime(0.08, now);
      tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      tick.connect(tickGain);
      tickGain.connect(musicGain);
      tick.start(now);
      tick.stop(now + 0.04);
    }
  }

  function tone(frequency, duration, type, volume, when = 0) {
    if (!ensure() || !context) return;
    const now = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    /** Call from any user gesture so the context is allowed to start. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Engine pitch and skid level follow the player's speed and drift, every frame. */
    update(speedNorm, drifting, racing) {
      if (!context) return;
      if (context.state === 'suspended') return;
      const target = racing ? 0.05 + speedNorm * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      const freq = 62 + speedNorm * 190;
      engineOsc.frequency.setTargetAtTime(freq, context.currentTime, 0.06);
      engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 4, context.currentTime, 0.06);
      skidGain.gain.setTargetAtTime(drifting && racing ? 0.11 : 0, context.currentTime, 0.05);
    },
    beep(final) {
      tone(final ? 880 : 440, final ? 0.5 : 0.16, 'sine', 0.35);
    },
    lapChime() {
      tone(660, 0.14, 'sine', 0.3);
      tone(880, 0.14, 'sine', 0.3, 0.12);
      tone(1320, 0.3, 'sine', 0.3, 0.24);
    },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.32, i * 0.14));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
