// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between five screens: title, countdown, race, paused and results.
//
// ?seed=N fixes the track decoration and the race. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COUNTDOWN_TICK, EVENT_FINISH, EVENT_GO, EVENT_LAP, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACE, PHASE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, seed);
const audio = createAudio();

function readBest() {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '');
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.startRace(false);
    screen = SCREEN_COUNTDOWN;
    announce('Solar Apex GP. Lights out in three, two, one.');
  }

  function finishRace() {
    screen = SCREEN_RESULTS;
    const player = world.state.player;
    if (player.bestLap !== null && (best === null || player.bestLap < best)) {
      best = player.bestLap;
      saveBest(best);
    }
    audio.finishFanfare();
    announce(`Race over. You finished ${player.position} of ${world.state.cars.length}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE) startRace();
    }
    if (actions & ACTION_RESTART && screen === SCREEN_RESULTS) startRace();
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = world.state.phase === PHASE_COUNTDOWN ? SCREEN_COUNTDOWN : SCREEN_PLAY;
        announce('Racing.');
      }
    }
  }

  function step() {
    const events = world.step(STEP, input.drive());
    if (events & EVENT_COUNTDOWN_TICK) audio.beep(false);
    if (events & EVENT_GO) audio.beep(true);
    if (events & EVENT_LAP) audio.lapChime();
    if (world.state.phase === PHASE_FINISHED && screen !== SCREEN_RESULTS) finishRace();
    if (world.state.phase === PHASE_COUNTDOWN) screen = SCREEN_COUNTDOWN;
    else if (world.state.phase === PHASE_RACE && screen === SCREEN_COUNTDOWN) screen = SCREEN_PLAY;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: cars sit on the grid, nothing moves.
    } else if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = world.state.player;
    audio.update(Math.abs(player.forwardSpeed) / 435, player.drifting, screen === SCREEN_PLAY);
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Solar Apex GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
