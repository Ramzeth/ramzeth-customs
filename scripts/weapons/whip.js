// Whip (PF2e, weapon).
//
// Every Strike with a whip cracks it, for the whole table, as its attack roll
// shows in the chat (lib/item-use.js), hit or miss. Any whip will do: with
// runes, a name of its own, or in an NPC's hands.
//
// A critical hit is a scene of its own. An adventurer's march strikes up while
// the whip is swung round, faster and faster, and it cracks on the march's
// strongest beat. As long as the music plays there is a hat over the
// attacker's token: it hovers above, drops onto the token as the whip cracks,
// and lifts off at the end, swaying to the march throughout.
//
// A reroll is heard only when it turns out a critical hit: the whip has
// cracked for the attack already. The march is never played over itself: a
// critical hit while it lasts only cracks the whip, as any other Strike.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { onStrike } from "../lib/item-use.js";

// Both files are as loud as a file can be.
const CRACK_VOLUME = 0.5;
const CRITICAL_VOLUME = 0.5;

// The critical hit's sound: how long it is, fading out at its end, and when in
// it the whip cracks.
const CRITICAL_MS = 7850;
const CRITICAL_CRACK_MS = 2435;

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
  onStrike("whip", strike, { rerolls: true });
  Hooks.once("ready", preload);
}

function preload() {
  const { crack, critical, hat } = ASSETS.whip;
  preloadSounds([crack, critical]);
  Promise.resolve(Sequencer.Preloader.preload([hat]))
    .catch((err) => console.warn(`${MOD} | whip preload`, err));
}

async function strike({ caster, outcome, isReroll }) {
  if (outcome !== "criticalSuccess" || Date.now() < playingUntil) {
    if (!isReroll) playSound(ASSETS.whip.crack, { volume: CRACK_VOLUME });
    return;
  }
  playingUntil = Date.now() + CRITICAL_MS;
  playSound(ASSETS.whip.critical, { volume: CRITICAL_VOLUME });
  if (caster?.parent === canvas.scene) await putOnHat(caster);
}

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
