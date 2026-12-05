// Telekinetic Projectile (PF2e, cantrip).
//
// The system's own spell, used as it is. The projectile flies as its attack
// roll shows in the chat (lib/spell-cast.js), and the whole table sees and hears it: energy
// gathers at the caster's token for a moment, then a shot cracks across to
// the target and flashes on it — a gauss rifle rather than a thrown stone —
// to a sound of its own. With no target, only the charge is seen; cast from
// off the map, only the sound is heard.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { feetBetween, nearest, rangedTemplate } from "../lib/jb2a-ranged.js";
import { onSpellCast } from "../lib/spell-cast.js";

// Everything is timed from the start of the sound, measured on the files.
//
// The sound: the charge swells from silence for about a second, the shot
// cracks at 0.94 s — where its high end peaks — and a deep boom takes over at
// about 1.1 s, dying away over six seconds more.
//
// The charge file is brightest from 330 to 460 ms and gone by 800 ms. Slowed
// to CHARGE_RATE and started at CHARGE_AT_MS, it gathers through the swell
// and is at its brightest as the shot cracks.
//
// The shot file, at every length alike, shows its streak across the whole
// path 100 ms in and its flash on the target at its brightest at 264 ms.
// Started at SHOT_AT_MS, the streak falls on the crack and the flash on the
// boom.
const CHARGE_AT_MS = 170;
const CHARGE_RATE = 0.6;
const SHOT_AT_MS = 840;
const VOLUME = 0.8;

// The charge file is three squares across as drawn, its flare pointing right.
const CHARGE_SQUARES = 3;

export function registerTelekineticProjectile() {
  onSpellCast("telekinetic-projectile", fire, { on: "attack" });
  Hooks.once("ready", preload);
}

// Every client loads the files once the world is ready: a shot that is over
// in a second would otherwise be gone before its file arrived, the first time
// a client saw one.
function preload() {
  const tp = ASSETS.telekineticProjectile;
  preloadSounds([tp.sound]);
  Promise.resolve(Sequencer.Preloader.preload([tp.charge, ...tp.shots.map((s) => s.src)]))
    .catch((err) => console.warn(`${MOD} | telekinetic projectile preload`, err));
}

async function fire({ caster, target }) {
  const tp = ASSETS.telekineticProjectile;
  playSound(tp.sound, { volume: VOLUME });

  const scene = canvas.scene;
  if (!caster || caster.parent !== scene) return;
  const from = caster.getCenterPoint();
  const to = target && target !== caster && target.parent === scene ? target.getCenterPoint() : null;
  const seq = new Sequence();

  // The charge flares one way — to the right, as drawn — so it is turned to
  // face the target.
  const charge = seq.effect()
    .file(tp.charge)
    .atLocation(from)
    .size(CHARGE_SQUARES, { gridUnits: true })
    .delay(CHARGE_AT_MS)
    .playbackRate(CHARGE_RATE)
    .aboveLighting();
  if (to) charge.rotateTowards(to);

  if (to) {
    seq.effect()
      .file(nearest(tp.shots, feetBetween(scene, from, to)).src)
      .atLocation(from)
      .stretchTo(to)
      .template(rangedTemplate())
      .delay(SHOT_AT_MS)
      .aboveLighting();
  }

  await seq.play();
}
