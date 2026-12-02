// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer shows the whole track at once (a fixed camera), so no rule below depends on
// the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race. */
export const LAPS = 3;

/** Cars on the grid: the player plus five AI rivals. */
export const CAR_COUNT = 6;

export const CAR = {
  length: 30,
  width: 16,
  wheelWidth: 5,
  wheelLength: 9,
  radius: 15,
  engineAccel: 430,
  brakeDecel: 720,
  reverseAccel: 280,
  maxReverse: 150,
  /** Top speed of the player car, px/s. AI cars scale from this by skill. */
  topSpeed: 435,
  /** Steering: radians per second at full lock, scaled by speed. */
  turnRate: 3.0,
  /** Lateral grip: how fast sideways velocity is scrubbed off (per second). */
  grip: 6.5,
  /** Grip while drifting (steering hard at speed). */
  driftGrip: 1.4,
  /** Extra drag while off the asphalt (per second). */
  offTrackDrag: 0.85,
  /** Top speed and acceleration kept while off the asphalt (fraction). */
  offTrackFactor: 0.55,
  /** Drag on the racing line (per second). */
  drag: 0.10,
};

export const NITRO = {
  max: 100,
  drain: 34,
  refill: 6,
  lapBonus: 30,
  accel: 300,
  topSpeed: 95,
};

export const COUNTDOWN_SECONDS = 3;

export const PALETTE = {
  backdrop: '#101408',
  grass: '#3e9e4d',
  grassDark: '#378f45',
  grassLight: '#46ad57',
  asphalt: '#3b4048',
  asphaltEdge: '#2e3238',
  curbRed: '#e33e2f',
  curbWhite: '#f2f0e6',
  lineWhite: '#f5f5f0',
  lineYellow: '#f2c94c',
  treeDark: '#1f6b2e',
  tree: '#2c8a3c',
  treeLight: '#4cb85c',
  tyre: '#1c1e22',
  tyreRed: '#c93a2e',
  grandstand: '#d8d3c4',
  grandstandRoof: '#b8452f',
  panel: 'rgba(12, 16, 22, 0.82)',
  panelSolid: '#141a21',
  text: '#f2f4f0',
  muted: '#aab3ad',
  gold: '#f2c94c',
  nitro: '#ff9f1c',
  nitroEmpty: '#3a3f45',
  shadow: 'rgba(0, 0, 0, 0.28)',
};

/** The six cars: name, body colour, accent colour, AI skill (top-speed factor). */
export const DRIVERS = [
  { name: 'YOU', color: '#ffcf3f', accent: '#1c1e22', skill: 1.0, player: true },
  { name: 'VEX', color: '#e33e2f', accent: '#ffffff', skill: 0.985 },
  { name: 'NOVA', color: '#2f7fe3', accent: '#ffffff', skill: 0.97 },
  { name: 'JUNO', color: '#8e44e3', accent: '#ffffff', skill: 0.955 },
  { name: 'ORIN', color: '#18b5a6', accent: '#10201e', skill: 0.94 },
  { name: 'KIP', color: '#f27d16', accent: '#1c1e22', skill: 0.925 },
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap time (seconds) is kept between visits (this browser only). */
export const BEST_KEY = 'solar-apex-gp.best-lap';
