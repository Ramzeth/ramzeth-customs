// Whip (PF2e, weapon).
//
// Every Strike with a whip is seen and heard by the whole table as its attack
// roll shows in the chat (lib/item-use.js): the whip comes round from behind
// the attacker and cracks (lib/cord.js draws it) — on its target if it hits,
// in the air beside it if it misses, and before the attacker when it was
// rolled against no one. Any whip will do: with runes, a name of its own, or
// in an NPC's hands.
//
// A critical hit is a scene of its own. An adventurer's march strikes up while
// the whip is swung round overhead, faster and faster, and it cracks on the
// march's strongest beat. As long as the music plays there is a hat over the
// attacker's token: it hovers above, drops onto the token as the whip cracks,
// and lifts off at the end, swaying to the march throughout.
//
// A reroll is seen and heard only when it turns out a critical hit: the whip
// has cracked for the attack already. The march is never played over itself: a
// critical hit while it lasts cracks the whip as any other hit.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { playCord, registerCord } from "../lib/cord.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { onStrike } from "../lib/item-use.js";

const ID = "whip";

// Both files are as loud as a file can be.
const CRACK_VOLUME = 0.5;
const CRITICAL_VOLUME = 0.5;

// When in each file the whip cracks, and how long the critical hit's sound
// is, fading out at its end.
const CRACK_MS = 324;
const CRITICAL_CRACK_MS = 2435;
const CRITICAL_MS = 7850;

// The hat on the token: this many times as wide, its brim this far down from
// the token's top edge.
const HAT_WIDTH = 1.35;
const HAT_SHAPE = 415 / 555;
const HAT_DOWN = 0.2;

// It hovers this many squares higher, then falls, bouncing: it first touches
// the token 4/11 of the way into the fall, where Sequencer's easing has it.
const HOVER_SQUARES = 0.9;
const FALL_MS = 600;
const FALL_AT_MS = CRITICAL_CRACK_MS - Math.round(FALL_MS * 4 / 11);

// It sways this many degrees either way, a swing every two beats of the march,
// and goes up this many squares as it fades.
const SWAY_DEGREES = 5;
const SWAY_MS = 950;
const LIFT_SQUARES = 0.6;
const LIFT_MS = 600;

// When the march now playing ends, by this client's clock.
let playingUntil = 0;

export function registerWhip() {
  registerCord(ID, { motion, handle: HANDLE_SQUARES, thickness: [0.055, 0.042, 0.014] });
  onStrike("whip", strike, { rerolls: true });
  Hooks.once("ready", preload);
}

function preload() {
  const { crack, critical, hat } = ASSETS.whip;
  preloadSounds([crack, critical]);
  Promise.resolve(Sequencer.Preloader.preload([hat]))
    .catch((err) => console.warn(`${MOD} | whip preload`, err));
}

async function strike({ caster, target, outcome, isReroll }) {
  const critical = outcome === "criticalSuccess" && Date.now() >= playingUntil;
  if (isReroll && !critical) return;
  if (critical) {
    playingUntil = Date.now() + CRITICAL_MS;
    playSound(ASSETS.whip.critical, { volume: CRITICAL_VOLUME });
  } else {
    playSound(ASSETS.whip.crack, { volume: CRACK_VOLUME });
  }
  if (caster?.parent !== canvas.scene) return;
  lash(caster, target, { critical, hit: !["failure", "criticalFailure"].includes(outcome) });
  if (critical) await putOnHat(caster);
}

/* -------------------------------------------- */
/*  The whip                                    */
/* -------------------------------------------- */

// The whip is moved by its handle, as a real one is: what the hand does runs
// along the thong as a wave, and reaches its end TRAVEL_S later. So the whole
// motion is which way the handle, a stiff one, points at each moment; every
// point further on points where the handle did a little while ago. The handle
// comes round to the target and stops, the wave runs on, and as it gets to the
// end the whip lies straight out and cracks. It goes the faster the nearer to
// the end, as the whip is thinner there.
const TRAVEL_S = 0.14;
const HANDLE_SQUARES = 0.28;

// Where the handle points, in turns, by the time in seconds, ending on the
// target at a whole one. For a critical hit it points at the target at each
// swish of the sound, seven of them.
const SWINGS = {
  strike: [[0, 0.3], [CRACK_MS / 1000 - TRAVEL_S, 1]],
  critical: [
    [0, 0.65], [0.17, 1], [0.62, 2], [1.05, 3], [1.44, 4], [1.77, 5], [2.04, 6],
    [CRITICAL_CRACK_MS / 1000 - TRAVEL_S, 7]
  ]
};

// Once cracked it goes slack, snakes and is pulled back in, this long.
const RECOIL_S = 0.5;
const SNAP_S = 0.2;

// Overhead this much of it is swung, in squares, and it is let out to reach
// the target over this long before it cracks.
const OVERHEAD_SQUARES = 1.6;
const LET_OUT_S = 0.24;

// The whip is never shorter than this from the hand to the target, nor
// longer, with no one to strike at, than this. In squares.
const SHORTEST = 1.25;
const AT_NO_ONE = 2;

// How far beside its target, past the target's edge, a miss cracks.
const MISS_SQUARES = 0.35;

// Swings the whip from the attacker's token at the target's, for everyone. A
// hidden attacker is not given away.
function lash(attacker, target, { critical, hit }) {
  if (attacker.hidden) return;
  const square = attacker.parent.grid.size;
  const size = attacker.getSize().width / square;
  const from = attacker.getCenterPoint();
  const at = target && target !== attacker && target.parent === attacker.parent ? target : null;

  // Where it cracks, from the attacker's centre.
  let x, y;
  if (at) {
    const to = at.getCenterPoint();
    x = (to.x - from.x) / square;
    y = (to.y - from.y) / square;
    const distance = Math.hypot(x, y) || 1;
    if (!hit) {
      const aside = (at.getSize().width / square / 2 + MISS_SQUARES) * (Math.random() < 0.5 ? -1 : 1);
      [x, y] = [x - (y / distance) * aside, y + (x / distance) * aside];
    }
  } else {
    // A token turned by 0 degrees faces down the screen.
    const facing = (attacker.rotation + 90) * Math.PI / 180;
    x = Math.cos(facing) * AT_NO_ONE;
    y = Math.sin(facing) * AT_NO_ONE;
  }

  // The hand is on the token, towards the target and a little to the side.
  const distance = Math.hypot(x, y) || 1;
  const forward = Math.min(size * 0.3, distance - SHORTEST);
  const hand = [
    (x / distance) * forward - (y / distance) * size * 0.18,
    (y / distance) * forward + (x / distance) * size * 0.18
  ];
  playCord(ID, attacker, {
    data: {
      swing: critical ? "critical" : "strike",
      hand,
      angle: Math.atan2(y - hand[1], x - hand[0]),
      reach: Math.hypot(x - hand[0], y - hand[1]),
      snap: at && hit ? (critical ? 0.9 : 0.6) : 0.35
    },
    elevation: Math.max(attacker.elevation, at?.elevation ?? attacker.elevation)
  });
}

const clamp = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };

// The whip so many seconds after its swing began (lib/cord.js).
function motion(time, { swing, hand, angle, reach, snap }) {
  const keys = SWINGS[swing];
  const crackAt = keys.at(-1)[0] + TRAVEL_S;
  const since = time - crackAt;
  if (since >= RECOIL_S) return null;

  const overhead = swing === "critical";
  const letOut = smooth(1 + since / LET_OUT_S);
  const pulledIn = since > 0 ? (since / RECOIL_S) ** 1.6 : 0;
  const coiled = overhead ? OVERHEAD_SQUARES : reach * 0.6;
  const length = (coiled + (reach - coiled) * letOut) * (1 - 0.75 * pulledIn);

  // Overhead the hand is over the middle of the token.
  const placed = overhead ? letOut : 1;
  const slack = since > 0 ? smooth(since / 0.14) : 0;

  const points = (count) => {
    const step = length / (count - 1);
    const handle = Math.min(HANDLE_SQUARES / length, 0.5);
    const line = [];
    let x = hand[0] * placed, y = hand[1] * placed;
    for (let i = 0; i < count; i++) {
      line.push([x, y]);
      const f = i / (count - 1);
      const thong = Math.max((f - handle) / (1 - handle), 0);
      const delay = TRAVEL_S * (1 - (1 - thong) ** 1.6);
      const snaking = slack * 1.1 * thong * Math.sin(2 * Math.PI * (1.5 * thong - 3 * since));
      const way = angle + 2 * Math.PI * turnsAt(keys, time - delay) + snaking;
      x += Math.cos(way) * step;
      y += Math.sin(way) * step;
    }
    return line;
  };

  const cracked = since >= 0 && since < SNAP_S;
  return {
    points,
    strength: Math.min(clamp(time / 0.05), clamp((RECOIL_S - since) / 0.16)),
    height: overhead ? 0.12 + 0.6 * (1 - letOut) * smooth(time / 0.3) : 0.12,
    snap: cracked ? {
      x: hand[0] + Math.cos(angle) * reach,
      y: hand[1] + Math.sin(angle) * reach,
      size: snap,
      age: since / SNAP_S
    } : null
  };
}

// The handle's turns at a moment: a smooth curve through the keys, never
// turning back, at rest at the last of them and after.
function turnsAt(keys, time) {
  if (time <= keys[0][0]) return keys[0][1];
  const next = keys.findIndex(([t]) => t > time);
  if (next === -1) return keys.at(-1)[1];
  const [t0, v0] = keys[next - 1], [t1, v1] = keys[next];
  const span = t1 - t0, u = (time - t0) / span;
  const m0 = speedAt(keys, next - 1) * span, m1 = speedAt(keys, next) * span;
  return v0 * (1 + 2 * u) * (1 - u) ** 2 + m0 * u * (1 - u) ** 2
    + v1 * u * u * (3 - 2 * u) + m1 * u * u * (u - 1);
}

// How fast it turns at a key: between the speeds before and after it.
function speedAt(keys, i) {
  const speed = (a, b) => (b[1] - a[1]) / (b[0] - a[0]);
  if (i === keys.length - 1) return 0;
  if (i === 0) return keys.length > 2 ? speed(keys[0], keys[1]) : 0;
  const before = speed(keys[i - 1], keys[i]), after = speed(keys[i], keys[i + 1]);
  return 2 * before * after / (before + after);
}

/* -------------------------------------------- */
/*  The hat                                     */
/* -------------------------------------------- */

// Follows the token as it moves, but does not turn with it. The effect is
// placed where the hat hovers, and falls from there.
async function putOnHat(token) {
  const square = token.parent.grid.size;
  const size = token.getSize();
  const width = (size.width / square) * HAT_WIDTH;
  const height = width * HAT_SHAPE;
  const up = (0.5 - HAT_DOWN) * (size.height / square) + height / 2;
  await new Sequence().effect()
    .file(ASSETS.whip.hat)
    .attachTo(token, {
      offset: { x: 0, y: -(up + HOVER_SQUARES) },
      gridUnits: true,
      bindAlpha: false,
      bindScale: false,
      bindRotation: false
    })
    .size({ width, height }, { gridUnits: true })
    .duration(CRITICAL_MS)
    .fadeIn(400)
    .fadeOut(LIFT_MS)
    .animateProperty("spriteContainer", "position.y", {
      from: 0, to: HOVER_SQUARES, delay: FALL_AT_MS, duration: FALL_MS, ease: "easeOutBounce", gridUnits: true
    })
    .animateProperty("spriteContainer", "position.y", {
      from: 0, to: -LIFT_SQUARES, duration: LIFT_MS, ease: "easeInQuad", gridUnits: true, fromEnd: true
    })
    .loopProperty("sprite", "rotation", {
      from: -SWAY_DEGREES, to: SWAY_DEGREES, duration: SWAY_MS, ease: "easeInOutSine", pingPong: true
    })
    .aboveLighting()
    .play();
}
