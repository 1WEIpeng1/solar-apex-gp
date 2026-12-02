// The game's rules and state, with no drawing and no browser in it: car physics, the AI
// rivals, laps and checkpoints, race timing, positions and the race state machine. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound. Nothing here allocates after createWorld
// returns, except the small skid/particle pools, which are capped.
import { CAR, CAR_COUNT, COUNTDOWN_SECONDS, DRIVERS, LAPS, NITRO, STEP } from './config.js';
import { buildTrack, CHECKPOINTS, CURB_WIDTH, HALF_WIDTH } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_COUNTDOWN_TICK = 4;
export const EVENT_GO = 8;
export const EVENT_DRIFT = 16;

const MAX_SKID = 240;
const MAX_SMOKE = 120;

/** Format seconds as M:SS.cc for the HUD and the results table. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Ordinal for a position: 1st, 2nd, 3rd, 4th... */
export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * The AI driver: steer toward a point ahead on the racing line (with this car's own
 * lateral offset), brake for sharp bends ahead, use nitro on straights, and rubber-band
 * gently so the field stays close for a whole race.
 */
export function driveAI(car, world, dt) {
  const track = world.track;
  const speed = Math.abs(car.forwardSpeed);
  const lookahead = 100 + speed * 0.3;
  const target = track.pointAt(car.u + lookahead);
  // Steer by the track's direction at the target point, plus a gentle correction toward
  // this car's own racing line (its lateral offset). Aiming at a point, as before, made
  // the car swerve hard whenever it sat off its line (the grid lanes are 56 px apart).
  const near = track.nearest(car.x, car.y, car.hintIndex, 10);
  const tangentAngle = Math.atan2(target.ty, target.tx);
  const lateralError = car.offset - near.lateral;
  const correction = clamp(Math.atan2(lateralError, lookahead), -0.5, 0.5);
  const steer = clamp(angleDiff(tangentAngle + correction, car.angle) * 2.2, -1, 1);
  // Target speed from the bends ahead: brake early for the hairpin, lift for the S-curves.
  let targetSpeed = car.topSpeed;
  for (const ahead of [120, 220, 320]) {
    const bend = Math.abs(track.curvatureAt(car.u + 30, ahead));
    if (bend > 0.9) targetSpeed = Math.min(targetSpeed, 175);
    else if (bend > 0.55) targetSpeed = Math.min(targetSpeed, 250);
    else if (bend > 0.3) targetSpeed = Math.min(targetSpeed, 330);
  }
  // Off the racing line, slow down to get back on it.
  if (Math.abs(near.lateral) > HALF_WIDTH) targetSpeed = Math.min(targetSpeed, 200);
  const throttle = speed > targetSpeed + 15 ? -1 : 1;
  const straight = Math.abs(track.curvatureAt(car.u, 220)) < 0.12;
  const nitro = straight && speed > 200 && car.nitro > 45;
  return { throttle, steer, nitro };
}

export function createWorld(random) {
  const track = buildTrack();
  const cars = [];
  for (let i = 0; i < CAR_COUNT; i += 1) {
    const driver = DRIVERS[i];
    cars.push({
      index: i,
      name: driver.name,
      color: driver.color,
      accent: driver.accent,
      skill: driver.skill,
      isPlayer: !!driver.player,
      topSpeed: CAR.topSpeed * driver.skill,
      x: 0,
      y: 0,
      angle: 0,
      vx: 0,
      vy: 0,
      forwardSpeed: 0,
      lateralSpeed: 0,
      u: 0,
      hintIndex: 0,
      offTrack: false,
      onCurb: false,
      drifting: false,
      nitro: NITRO.max,
      nitroActive: false,
      lap: 0,
      nextCheckpoint: 0,
      lapStartTime: 0,
      lastLap: null,
      bestLap: null,
      lapTimes: [],
      finished: false,
      finishTime: null,
      position: i + 1,
      offset: [-30, -16, 14, 28, -8, 20][i],
      progress: 0,
    });
  }
  const skids = [];
  for (let i = 0; i < MAX_SKID; i += 1) skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0 });
  const smoke = [];
  for (let i = 0; i < MAX_SMOKE; i += 1) smoke.push({ active: false, x: 0, y: 0, r: 0, life: 0, maxLife: 1 });
  const state = {
    track,
    cars,
    skids,
    smoke,
    phase: PHASE_TITLE,
    countdown: COUNTDOWN_SECONDS,
    countdownShown: COUNTDOWN_SECONDS,
    raceTime: 0,
    elapsed: 0,
    player: cars[0],
    seed: 0,
  };

  function freeSkid() {
    for (let i = 0; i < skids.length; i += 1) if (!skids[i].active) return skids[i];
    return skids[0];
  }
  function freeSmoke() {
    for (let i = 0; i < smoke.length; i += 1) if (!smoke[i].active) return smoke[i];
    return smoke[0];
  }

  /** Put every car on the grid behind the start line, player last for the fight through. */
  function reset() {
    const start = track.start;
    // Grid order: fastest AI up front, player at the back.
    const gridOrder = [1, 2, 3, 4, 5, 0];
    for (let row = 0; row < gridOrder.length; row += 1) {
      const car = cars[gridOrder[row]];
      const lane = row % 2 === 0 ? -26 : 26;
      const back = -46 - Math.floor(row / 2) * 52;
      const p = track.pointAt(back);
      car.x = p.x + p.nx * lane;
      car.y = p.y + p.ny * lane;
      car.angle = Math.atan2(p.ty, p.tx);
      car.vx = 0;
      car.vy = 0;
      car.forwardSpeed = 0;
      car.lateralSpeed = 0;
      car.u = back;
      car.hintIndex = p.index;
      car.offTrack = false;
      car.onCurb = false;
      car.drifting = false;
      car.nitro = NITRO.max;
      car.nitroActive = false;
      car.lap = 0;
      car.nextCheckpoint = 0;
      car.lapStartTime = 0;
      car.lastLap = null;
      car.bestLap = null;
      car.lapTimes.length = 0;
      car.finished = false;
      car.finishTime = null;
      car.position = row + 1;
      car.progress = back;
    }
    for (const s of skids) s.active = false;
    for (const s of smoke) s.active = false;
    state.phase = PHASE_TITLE;
    state.countdown = COUNTDOWN_SECONDS;
    state.countdownShown = COUNTDOWN_SECONDS;
    state.raceTime = 0;
    state.elapsed = 0;
  }

  function startRace(skipCountdown) {
    reset();
    state.phase = skipCountdown ? PHASE_RACE : PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN_SECONDS;
    state.countdownShown = COUNTDOWN_SECONDS;
    state.raceTime = 0;
    for (const car of cars) car.lapStartTime = 0;
  }

  function completeLap(car) {
    const lapTime = state.raceTime - car.lapStartTime;
    car.lapTimes.push(lapTime);
    car.lastLap = lapTime;
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStartTime = state.raceTime;
    car.nitro = Math.min(NITRO.max, car.nitro + NITRO.lapBonus);
    car.lap += 1;
    if (car.lap >= LAPS) {
      car.finished = true;
      car.finishTime = state.raceTime;
      return true;
    }
    return false;
  }

  function updatePositions() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < order.length; i += 1) order[i].position = i + 1;
    return order;
  }

  function stepCar(car, drive, dt) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;
    let vF = car.vx * fx + car.vy * fy;
    let vL = car.vx * rx + car.vy * ry;

    // Where the car is relative to the road, from its nearest centreline sample.
    const near = track.nearest(car.x, car.y, car.hintIndex, 10);
    const dist = near.dist;
    car.offTrack = dist > HALF_WIDTH + 2;
    car.onCurb = !car.offTrack && dist > HALF_WIDTH - CURB_WIDTH;
    // Advance progress along the loop, clamped so a cut across the infield cannot jump it.
    let deltaIndex = near.index - car.hintIndex;
    if (deltaIndex > track.count / 2) deltaIndex -= track.count;
    if (deltaIndex < -track.count / 2) deltaIndex += track.count;
    const maxDelta = Math.ceil((Math.abs(vF) * dt + 8) / 8);
    deltaIndex = clamp(deltaIndex, -maxDelta, maxDelta);
    car.hintIndex = ((car.hintIndex + deltaIndex) % track.count + track.count) % track.count;
    const prevU = car.u;
    car.u += deltaIndex * (track.length / track.count);
    car.progress = car.u;

    // Lap logic: checkpoints in order, then the start line. Cutting the course skips a
    // checkpoint, so crossing the line then does not count a lap.
    const lapProgress = ((car.u % track.length) + track.length) % track.length;
    const prevLapProgress = ((prevU % track.length) + track.length) % track.length;
    const cps = track.checkpointDistances;
    if (car.nextCheckpoint < CHECKPOINTS && prevLapProgress < cps[car.nextCheckpoint] && lapProgress >= cps[car.nextCheckpoint]) {
      car.nextCheckpoint += 1;
    }
    let finishedNow = false;
    if (Math.floor(car.u / track.length) > Math.floor(prevU / track.length)) {
      // Crossed the start/finish line going forward.
      if (car.nextCheckpoint >= CHECKPOINTS) {
        finishedNow = completeLap(car);
      }
      car.nextCheckpoint = 0;
    }

    // Steering: less bite at very low speed, less at very high speed.
    const speedAbs = Math.abs(vF);
    const steerAuthority = clamp(speedAbs / 130, 0, 1) * (1 - 0.3 * clamp(speedAbs / car.topSpeed, 0, 1));
    car.drifting = Math.abs(drive.steer) > 0.72 && speedAbs > 250 && !car.offTrack;
    const turn = drive.steer * CAR.turnRate * steerAuthority * (car.drifting ? 1.28 : 1) * (vF >= 0 ? 1 : -1);
    const prevAngle = car.angle;
    car.angle += turn * dt;

    // Engine, brake and reverse.
    let topSpeed = car.topSpeed;
    let accel = 0;
    if (car.isPlayer === false) {
      // Rubber-banding: a rival far behind the player gains a little top speed, one far
      // ahead loses a little, so the field stays close for a whole race.
      const player = state.player;
      const gap = player.progress - car.progress;
      topSpeed *= 1 + clamp(gap / 1600, -0.05, 0.07);
    }
    const offFactor = car.offTrack ? CAR.offTrackFactor : 1;
    topSpeed *= offFactor;
    if (drive.throttle > 0) {
      accel = CAR.engineAccel * offFactor * (1 - 0.55 * clamp(vF / topSpeed, 0, 1)) * drive.throttle;
    } else if (drive.throttle < 0) {
      if (vF > 5) accel = -CAR.brakeDecel;
      else accel = CAR.reverseAccel * -drive.throttle;
    }
    car.nitroActive = false;
    if (drive.nitro && car.nitro > 0 && drive.throttle > 0 && vF > 40) {
      accel += NITRO.accel;
      topSpeed += NITRO.topSpeed;
      car.nitro = Math.max(0, car.nitro - NITRO.drain * dt);
      car.nitroActive = true;
    } else {
      car.nitro = Math.min(NITRO.max, car.nitro + NITRO.refill * dt);
    }
    vF += accel * dt;
    // Speed past the top is bled off hard, so nitro and the engine can never run away.
    if (vF > topSpeed) vF = Math.max(topSpeed, vF - 1200 * dt);
    if (vF < -CAR.maxReverse) vF = -CAR.maxReverse;
    // Drag, heavier off the road; curbs scrub a little speed too.
    let drag = CAR.drag + (car.offTrack ? CAR.offTrackDrag : 0) + (car.onCurb ? 0.35 : 0);
    vF -= vF * drag * dt;
    // Lateral grip: drifting lets the tail slide.
    const grip = car.offTrack ? 2.6 : car.drifting ? CAR.driftGrip : CAR.grip;
    vL *= Math.exp(-grip * dt);

    const nfx = Math.cos(car.angle);
    const nfy = Math.sin(car.angle);
    const nrx = -nfy;
    const nry = nfx;
    car.vx = nfx * vF + nrx * vL;
    car.vy = nfy * vF + nry * vL;
    car.forwardSpeed = vF;
    car.lateralSpeed = vL;

    // Skid marks and smoke while drifting.
    if (car.drifting) {
      const backX = car.x - nfx * CAR.length * 0.42;
      const backY = car.y - nfy * CAR.length * 0.42;
      for (const side of [-1, 1]) {
        const wx = backX + nrx * side * (CAR.width / 2 - 2);
        const wy = backY + nry * side * (CAR.width / 2 - 2);
        const mark = freeSkid();
        mark.active = true;
        mark.x1 = wx;
        mark.y1 = wy;
        mark.x2 = wx - car.vx * dt * 2.2;
        mark.y2 = wy - car.vy * dt * 2.2;
        mark.life = 1;
      }
      if (random() < 0.6) {
        const puff = freeSmoke();
        puff.active = true;
        puff.x = backX + (random() - 0.5) * 10;
        puff.y = backY + (random() - 0.5) * 10;
        puff.r = 4 + random() * 3;
        puff.life = 1;
        puff.maxLife = 0.7 + random() * 0.4;
      }
    }
    return { finishedNow, angleDelta: car.angle - prevAngle };
  }

  function separateCars() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const min = CAR.radius * 2 - 4;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        // Scrub a little speed off both cars in the bump.
        a.vx *= 0.985;
        a.vy *= 0.985;
        b.vx *= 0.985;
        b.vy *= 0.985;
      }
    }
  }

  function step(dt, playerDrive) {
    let events = 0;
    state.elapsed += dt;
    if (state.phase === PHASE_COUNTDOWN) {
      const before = state.countdown;
      state.countdown -= dt;
      const shown = Math.ceil(state.countdown);
      if (shown !== state.countdownShown && shown > 0) {
        state.countdownShown = shown;
        events |= EVENT_COUNTDOWN_TICK;
      }
      if (before > 0 && state.countdown <= 0) {
        state.phase = PHASE_RACE;
        state.raceTime = 0;
        for (const car of cars) car.lapStartTime = 0;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase !== PHASE_RACE) return events;
    state.raceTime += dt;
    let playerFinished = false;
    for (const car of cars) {
      const drive = car.isPlayer ? playerDrive : driveAI(car, state, dt);
      const result = stepCar(car, drive, dt);
      if (result.finishedNow && car.isPlayer) {
        playerFinished = true;
        events |= EVENT_LAP | EVENT_FINISH;
      } else if (result.finishedNow) {
        events |= EVENT_LAP;
      }
      if (car.drifting) events |= EVENT_DRIFT;
    }
    separateCars();
    for (const car of cars) {
      car.x += car.vx * dt;
      car.y += car.vy * dt;
    }
    for (const s of skids) if (s.active) {
      s.life -= dt / 5;
      if (s.life <= 0) s.active = false;
    }
    for (const s of smoke) if (s.active) {
      s.life -= dt / s.maxLife;
      s.r += 14 * dt;
      if (s.life <= 0) s.active = false;
    }
    updatePositions();
    if (playerFinished || cars.every((c) => c.finished)) {
      state.phase = PHASE_FINISHED;
      events |= EVENT_FINISH;
    }
    return events;
  }

  reset();
  return { state, track, cars, reset, startRace, step, updatePositions };
}
