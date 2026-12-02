// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, with the player driven by the same AI
// controller the rivals use, so the frame is what a real race looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { driveAI, PHASE_FINISHED, PHASE_RACE } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 300;

/** Drive the player's car with the AI controller for one step. */
function autopilot(world) {
  const player = world.state.player;
  return driveAI(player, world.state, STEP);
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best lap to show.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'end') {
    world.reset();
    return { screen: SCREEN_TITLE, best: null };
  }
  world.startRace(true);
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    world.step(STEP, autopilot(world));
    if (world.state.phase === PHASE_FINISHED) break;
  }
  if (name === 'end') {
    return { screen: SCREEN_RESULTS, best: world.state.player.bestLap };
  }
  return { screen: SCREEN_PLAY, best: world.state.player.bestLap };
}
