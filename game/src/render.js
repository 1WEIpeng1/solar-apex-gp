// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred; the camera is fixed, so the whole Helios
// Ring, every car and the HUD are visible in one frame. All art is drawn in code.
import { CAR, FIELD, FONT, LAPS, PALETTE } from './config.js';
import { buildDecorations, CURB_WIDTH, HALF_WIDTH } from './track.js';
import { formatTime, ordinal, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACE, PHASE_TITLE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const MINIMAP = { x: 1042, y: 12, width: 222, height: 104 };

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas, decorationsSeed) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let decorations = null;

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}/${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function strokeSamples(samples, width, style, dash, dashOffset) {
    context.strokeStyle = style;
    context.lineWidth = width;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.setLineDash(dash || []);
    context.lineDashOffset = dashOffset || 0;
    context.beginPath();
    context.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i += 1) context.lineTo(samples[i].x, samples[i].y);
    context.closePath();
    context.stroke();
    context.setLineDash([]);
  }

  function offsetSamples(samples, offset) {
    return samples.map((s) => ({ x: s.x + s.nx * offset, y: s.y + s.ny * offset }));
  }

  function drawGrass() {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mow stripes: alternating bands across the infield.
    context.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < FIELD.height; y += 96) {
      if ((y / 96) % 2 === 0) context.fillRect(0, y, FIELD.width, 48);
    }
    context.fillStyle = PALETTE.grassLight;
    for (let y = 48; y < FIELD.height; y += 96) {
      if (((y - 48) / 96) % 2 === 0) context.fillRect(0, y, FIELD.width, 48);
    }
  }

  function drawDecorations() {
    const d = decorations;
    // Grandstand on the infield by the start straight.
    const g = d.grandstand;
    context.fillStyle = PALETTE.grandstandRoof;
    context.fillRect(g.x - 6, g.y - 14, g.width + 12, 12);
    text('HELIOS RING', g.x + g.width / 2, g.y - 4, 11, '#ffffff', 'center', '800');
    context.fillStyle = PALETTE.grandstand;
    context.fillRect(g.x, g.y - 2, g.width, g.height);
    context.fillStyle = '#8a94a0';
    for (let row = 0; row < 3; row += 1) {
      context.fillRect(g.x + 8, g.y + 4 + row * 10, g.width - 16, 5);
    }
    // Tyre stacks outside the sharp corners.
    for (const stack of d.stacks) {
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(stack.x + 2, stack.y + 3, stack.r, stack.r * 0.8, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.tyre;
      context.beginPath();
      context.arc(stack.x, stack.y, stack.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.tyreRed;
      context.beginPath();
      context.arc(stack.x, stack.y, stack.r * 0.55, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#3a3d42';
      context.beginPath();
      context.arc(stack.x, stack.y, stack.r * 0.3, 0, Math.PI * 2);
      context.fill();
    }
    // Trees.
    for (const tree of d.trees) {
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(tree.x + 2, tree.y + 3, tree.r, tree.r * 0.85, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = tree.shade > 0.66 ? PALETTE.treeLight : tree.shade > 0.33 ? PALETTE.tree : PALETTE.treeDark;
      context.beginPath();
      context.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.beginPath();
      context.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTrack(track) {
    const samples = track.samples;
    // Curb bed: a red ring wider than the asphalt, then asphalt over it leaves the red
    // showing as a border. The red/white curb cells sit on the bed, one per edge.
    strokeSamples(samples, (HALF_WIDTH + CURB_WIDTH) * 2, PALETTE.curbRed);
    strokeSamples(samples, HALF_WIDTH * 2, PALETTE.asphalt);
    // Curb cells, not a dashed stroke: a dashed offset path folds over itself at a sharp
    // inside corner and leaves a starburst of overlapping dashes. Small rotated cells
    // along each edge, alternating red/white (the two edges offset by one cell), cannot.
    const curbCell = 15;
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      const cell = (i / 2) % 2 === 0;
      for (const side of [1, -1]) {
        const red = side === 1 ? cell : !cell;
        context.fillStyle = red ? PALETTE.curbRed : PALETTE.curbWhite;
        context.save();
        context.translate(s.x + s.nx * side * (HALF_WIDTH + CURB_WIDTH / 2), s.y + s.ny * side * (HALF_WIDTH + CURB_WIDTH / 2));
        context.rotate(Math.atan2(s.ty, s.tx));
        context.fillRect(-curbCell / 2, -CURB_WIDTH / 2, curbCell, CURB_WIDTH);
        context.restore();
      }
    }
    // White edge lines and a dashed centre line.
    strokeSamples(offsetSamples(samples, HALF_WIDTH - 4), 3, PALETTE.lineWhite);
    strokeSamples(offsetSamples(samples, -(HALF_WIDTH - 4)), 3, PALETTE.lineWhite);
    strokeSamples(samples, 3, PALETTE.lineYellow, [26, 30]);
    // Checkered start/finish line across the road at sample 0.
    const s = samples[0];
    const cols = 8;
    const rows = 2;
    const cellW = (HALF_WIDTH * 2) / cols;
    const cellH = 14;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const along = -cellH + r * cellH;
        const across = -HALF_WIDTH + c * cellW;
        const cx = s.x + s.tx * along + s.nx * across;
        const cy = s.y + s.ty * along + s.ny * across;
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
        context.save();
        context.translate(cx + (s.tx * cellH) / 2 + (s.nx * cellW) / 2, cy + (s.ty * cellH) / 2 + (s.ny * cellW) / 2);
        context.rotate(Math.atan2(s.ty, s.tx));
        context.fillRect(-cellH / 2, -cellW / 2, cellH, cellW);
        context.restore();
      }
    }
  }

  function drawSkidsAndSmoke(state) {
    for (const mark of state.skids) {
      if (!mark.active) continue;
      context.strokeStyle = `rgba(15, 15, 18, ${0.55 * mark.life})`;
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(mark.x1, mark.y1);
      context.lineTo(mark.x2, mark.y2);
      context.stroke();
    }
    for (const puff of state.smoke) {
      if (!puff.active) continue;
      context.fillStyle = `rgba(220, 220, 220, ${0.4 * puff.life})`;
      context.beginPath();
      context.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCar(car) {
    const L = CAR.length;
    const W = CAR.width;
    // Shadow.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(car.x + 3, car.y + 4, L * 0.55, W * 0.62, car.angle, 0, Math.PI * 2);
    context.fill();
    // Headlight cones.
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    context.fillStyle = 'rgba(255, 246, 200, 0.10)';
    context.beginPath();
    context.moveTo(L * 0.45, -W * 0.28);
    context.lineTo(L * 0.45 + 46, -W * 0.62);
    context.lineTo(L * 0.45 + 46, W * 0.62);
    context.lineTo(L * 0.45, W * 0.28);
    context.closePath();
    context.fill();
    // Nitro flame behind the car.
    if (car.nitroActive) {
      context.fillStyle = '#ff9f1c';
      context.beginPath();
      context.moveTo(-L / 2 - 2, -5);
      context.lineTo(-L / 2 - 18 - Math.random() * 8, 0);
      context.lineTo(-L / 2 - 2, 5);
      context.closePath();
      context.fill();
      context.fillStyle = '#ffe66d';
      context.beginPath();
      context.moveTo(-L / 2 - 2, -3);
      context.lineTo(-L / 2 - 12 - Math.random() * 5, 0);
      context.lineTo(-L / 2 - 2, 3);
      context.closePath();
      context.fill();
    }
    // Wheels.
    context.fillStyle = '#101114';
    const wheelY = W / 2 - 1;
    const wheelX = L * 0.3;
    context.fillRect(-wheelX - CAR.wheelLength / 2, -wheelY - CAR.wheelWidth / 2, CAR.wheelLength, CAR.wheelWidth);
    context.fillRect(-wheelX - CAR.wheelLength / 2, wheelY - CAR.wheelWidth / 2, CAR.wheelLength, CAR.wheelWidth);
    context.fillRect(wheelX - CAR.wheelLength / 2, -wheelY - CAR.wheelWidth / 2, CAR.wheelLength, CAR.wheelWidth);
    context.fillRect(wheelX - CAR.wheelLength / 2, wheelY - CAR.wheelWidth / 2, CAR.wheelLength, CAR.wheelWidth);
    // Body: nose, cockpit, rear wing, in the driver's colour.
    context.fillStyle = car.color;
    context.beginPath();
    context.moveTo(L / 2, 0);
    context.lineTo(L * 0.28, -W * 0.42);
    context.lineTo(-L * 0.32, -W / 2);
    context.lineTo(-L / 2, -W * 0.42);
    context.lineTo(-L / 2, W * 0.42);
    context.lineTo(-L * 0.32, W / 2);
    context.lineTo(L * 0.28, W * 0.42);
    context.closePath();
    context.fill();
    // Centre stripe.
    context.fillStyle = car.accent;
    context.fillRect(-L * 0.28, -2.5, L * 0.62, 5);
    // Cockpit.
    context.fillStyle = '#14181d';
    context.beginPath();
    context.ellipse(-L * 0.02, 0, 6, 4.5, 0, 0, Math.PI * 2);
    context.fill();
    // Rear wing.
    context.fillStyle = shade(car.color, 0.7);
    context.fillRect(-L / 2 - 2, -W / 2 - 2, 4, W + 4);
    // Player marker: a small gold chevron above the player's car.
    if (car.isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(0, -W / 2 - 12);
      context.lineTo(-6, -W / 2 - 20);
      context.lineTo(6, -W / 2 - 20);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawHud(state, screen) {
    const player = state.player;
    const track = state.track;
    // Lap + position panel, top-left.
    context.fillStyle = PALETTE.panel;
    roundRect(12, 12, 300, 62, 10);
    context.fill();
    text(`LAP ${Math.min(player.lap + 1, LAPS)}/${LAPS}`, 28, 40, 26, PALETTE.text, 'left', '800');
    text(ordinal(player.position), 150, 40, 26, player.position === 1 ? PALETTE.gold : PALETTE.text, 'left', '800');
    text(`/ ${state.cars.length}`, 196, 40, 18, PALETTE.muted, 'left', '600');
    text(player.finished ? 'FINISHED' : 'HELIOS RING', 28, 62, 13, PALETTE.muted, 'left', '600');
    // Speed + lap times panel, top-centre.
    context.fillStyle = PALETTE.panel;
    roundRect(460, 12, 360, 62, 10);
    context.fill();
    const kmh = Math.round(Math.abs(player.forwardSpeed) * 0.55);
    text(`${kmh}`, 480, 44, 30, PALETTE.text, 'left', '800');
    text('km/h', 542, 44, 16, PALETTE.muted, 'left', '600');
    const lapTime = player.finished ? player.lastLap : state.raceTime - player.lapStartTime;
    text(`LAP ${formatTime(lapTime)}`, 640, 34, 14, PALETTE.text, 'left', '600');
    text(`LAST ${formatTime(player.lastLap)}  BEST ${formatTime(player.bestLap)}`, 640, 56, 14, PALETTE.muted, 'left', '600');
    // Nitro bar, bottom-left (off the road).
    context.fillStyle = PALETTE.panel;
    roundRect(12, 686, 272, 22, 8);
    context.fill();
    text('NITRO', 22, 701, 12, PALETTE.text, 'left', '800');
    context.fillStyle = PALETTE.nitroEmpty;
    roundRect(78, 692, 122, 10, 5);
    context.fill();
    context.fillStyle = player.nitro > 25 ? PALETTE.nitro : '#e33e2f';
    if (player.nitro > 0) {
      roundRect(78, 692, Math.max(10, 122 * (player.nitro / 100)), 10, 5);
      context.fill();
    }
    text('[SHIFT]', 212, 701, 11, PALETTE.muted, 'left', '600');
    drawMinimap(state);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawMinimap(state) {
    const track = state.track;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of track.samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    const scale = Math.min((MINIMAP.width - 16) / (maxX - minX), (MINIMAP.height - 16) / (maxY - minY));
    const ox = MINIMAP.x + (MINIMAP.width - (maxX - minX) * scale) / 2;
    const oy = MINIMAP.y + (MINIMAP.height - (maxY - minY) * scale) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height, 10);
    context.fill();
    context.strokeStyle = PALETTE.lineWhite;
    context.lineWidth = 3;
    context.beginPath();
    for (let i = 0; i < track.samples.length; i += 2) {
      const s = track.samples[i];
      const px = ox + (s.x - minX) * scale;
      const py = oy + (s.y - minY) * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(ox + (car.x - minX) * scale, oy + (car.y - minY) * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#101408';
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function drawCountdown(state) {
    const seconds = Math.max(1, Math.ceil(state.countdown));
    const cx = FIELD.width / 2;
    // Lights.
    for (let i = 0; i < 3; i += 1) {
      const lit = seconds <= 3 - i;
      context.fillStyle = '#1c1e22';
      context.beginPath();
      context.arc(cx - 56 + i * 56, 118, 20, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = lit ? '#e33e2f' : '#3a2a28';
      context.beginPath();
      context.arc(cx - 56 + i * 56, 118, 15, 0, Math.PI * 2);
      context.fill();
    }
    text(String(seconds), cx, 320, 120, PALETTE.text, 'center', '800');
    text('GET READY', cx, 380, 26, PALETTE.muted, 'center', '700');
  }

  function drawGoFlash(state) {
    if (state.phase !== PHASE_RACE || state.raceTime > 0.9) return;
    const cx = FIELD.width / 2;
    context.fillStyle = '#2fae4e';
    context.beginPath();
    context.arc(cx - 56, 118, 15, 0, Math.PI * 2);
    context.arc(cx, 118, 15, 0, Math.PI * 2);
    context.arc(cx + 56, 118, 15, 0, Math.PI * 2);
    context.fill();
    text('GO!', cx, 320, 120, '#7dff9b', 'center', '800');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 36;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.14)';
    context.lineWidth = 1;
    context.stroke();
    text(title, FIELD.width / 2, y + 72, 52, PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 118 + i * 36, 21, PALETTE.muted, 'center', '500');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.gold, 'center', '700');
  }

  function drawTitle(state, bestLap) {
    const lines = [
      'Helios Ring  ·  3 laps  ·  6 cars  ·  nitro on SHIFT',
      'Arrows / WASD to drive  ·  P pause  ·  M mute',
      bestLap ? `Best lap here: ${formatTime(bestLap)}` : 'No lap recorded yet — set the pace.',
    ];
    drawPanel('SOLAR APEX GP', lines, 'Press Space or click to start');
  }

  function drawResults(state) {
    const order = [...state.cars].sort((a, b) => a.position - b.position);
    const width = 680;
    const rowH = 38;
    const height = 190 + order.length * rowH;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.14)';
    context.lineWidth = 1;
    context.stroke();
    const player = state.player;
    text(player.position === 1 ? 'YOU WIN!' : `RACE OVER — ${ordinal(player.position)}`, FIELD.width / 2, y + 62, 44, player.position === 1 ? PALETTE.gold : PALETTE.text, 'center', '800');
    text(`Your best lap ${formatTime(player.bestLap)}`, FIELD.width / 2, y + 98, 18, PALETTE.muted, 'center', '600');
    let rowY = y + 138;
    for (const car of order) {
      const time = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap + 1, LAPS)}/${LAPS}`;
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(x + 52, rowY - 8, 9, 0, Math.PI * 2);
      context.fill();
      text(ordinal(car.position), x + 76, rowY, 20, PALETTE.text, 'left', '800');
      text(car.name + (car.isPlayer ? '  (YOU)' : ''), x + 150, rowY, 20, PALETTE.text, 'left', '600');
      text(car.finished ? time : `${time}  ·  best ${formatTime(car.bestLap)}`, x + width - 40, rowY, 20, PALETTE.muted, 'right', '600');
      rowY += rowH;
    }
    text('Press R to race again', FIELD.width / 2, y + height - 30, 20, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: the field, the cars, the HUD, then the screen's overlay. */
  function draw(state, screen, bestLap) {
    if (!decorations) decorations = buildDecorations(state.track, decorationsSeed);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass();
    drawTrack(state.track);
    drawDecorations();
    drawSkidsAndSmoke(state);
    const cars = [...state.cars].sort((a, b) => a.position - b.position);
    for (const car of cars) drawCar(car);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, bestLap);
      return;
    }
    drawHud(state, screen);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
    else if (screen === SCREEN_PLAY) drawGoFlash(state);
    else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The field waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_RESULTS) {
      drawResults(state);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
