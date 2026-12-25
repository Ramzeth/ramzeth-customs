// Whip (PF2e, weapon).
//
// Every Strike with a whip cracks it, for the whole table, as its attack roll
// shows in the chat (lib/item-use.js), hit or miss. Any whip will do: with
// runes, a name of its own, or in an NPC's hands.

import { ASSETS } from "../assets.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { onStrike } from "../lib/item-use.js";

// The file is as loud as a file can be at the crack.
const VOLUME = 0.5;

export function registerWhip() {
  onStrike("whip", () => playSound(ASSETS.whip.crack, { volume: VOLUME }));
  Hooks.once("ready", () => preloadSounds([ASSETS.whip.crack]));
}
