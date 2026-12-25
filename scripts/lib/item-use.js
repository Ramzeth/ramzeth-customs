// Something done each time a spell is cast or a weapon strikes — a sound, an
// animation.
//
// What counts as a spell's cast is the spell's to say:
//
//   "cast"    the spell's card PF2e posts when the spell is cast — from the
//             sheet, a scroll, a wand, a staff — which it marks with the roll
//             option below. A spell only sent to chat from its sheet carries
//             no such mark.
//   "attack"  the spell's attack roll, rolled from its card.
//
// A weapon strikes with each attack roll of a Strike made with it, whether it
// hits or not. Its Trips, Disarms and the like are skill checks, and are not
// Strikes.
//
// An attack is seen and heard as its roll shows in the chat — with Dice So
// Nice, once the die has landed (lib/dice-landed.js). A reroll — a hero
// point, say — is the same attack again, and does nothing.
//
// Runs once, on the client of whoever cast or rolled, which is where the
// targets were picked. What it plays has to reach everyone: playSound
// (lib/effects.js) and Sequencer both do. A spell or weapon played here must
// have nothing of its own in Automated Animations, or both play.

import { MOD } from "../const.js";
import { whenDiceLanded } from "./dice-landed.js";

const CAST = "origin:action:slug:cast-a-spell";
const ATTACK_TYPES = ["attack-roll", "spell-attack-roll"];

// What is acted on: { moment, options, handler }, the moment one of "cast",
// "attack" and "strike", and the options roll options any one of which tells
// the item.
const uses = [];

let hooked = false;

// slug: the spell's, as PF2e has it. handler({ message, caster, target }):
// caster, the token it was cast from, and target, the token its attack was
// rolled against — each a TokenDocument, or null.
export function onSpellCast(slug, handler, { on = "cast" } = {}) {
  register({ moment: on, options: [`origin:item:slug:${slug}`], handler });
}

// base: the weapon's base item, as PF2e has it — "longsword" — so a weapon
// with runes, a name of its own or a special material counts as well. An
// NPC's attack made by hand has no base item, and is known by its name.
// handler as above, the caster being the token that strikes.
export function onStrike(base, handler) {
  register({
    moment: "strike",
    options: [`origin:item:base:${base}`, `origin:item:slug:${base}`],
    handler
  });
}

function register(use) {
  uses.push(use);
  if (hooked) return;
  hooked = true;
  Hooks.on("createChatMessage", onMessage);
}

// What the message is of an item's: "cast", "attack", "strike" or null.
function momentOf(flags) {
  const context = flags?.context;
  const cast = (flags?.origin?.rollOptions ?? []).includes(CAST);
  if (!context || context.type === "spell-cast") return cast ? "cast" : null;
  if (!ATTACK_TYPES.includes(context.type) || context.isReroll) return null;
  return context.action === "strike" ? "strike" : "attack";
}

function onMessage(message) {
  if (message.author?.id !== game.user.id) return;
  const flags = message.flags?.pf2e;
  const moment = momentOf(flags);
  if (!moment) return;
  const rollOptions = flags.origin?.rollOptions ?? [];
  const use = uses.find((u) => u.moment === moment && u.options.some((o) => rollOptions.includes(o)));
  if (!use) return;
  // Who acted and at whom is read now, before the user can target anew.
  const act = { message, caster: casterOf(message), target: targetOf(flags) };
  whenDiceLanded(message, () => {
    Promise.resolve()
      .then(() => use.handler(act))
      .catch((err) => console.error(`${MOD} | ${use.options[0]}`, err));
  });
}

// The token the message is spoken by.
function casterOf(message) {
  const { scene, token } = message.speaker ?? {};
  return game.scenes.get(scene)?.tokens.get(token) ?? null;
}

// The token an attack was rolled against: PF2e names it in the roll; else the
// one this user has targeted.
function targetOf(flags) {
  const uuid = flags?.context?.target?.token;
  const named = uuid ? fromUuidSync(uuid) : null;
  return named ?? game.user.targets.first()?.document ?? null;
}
