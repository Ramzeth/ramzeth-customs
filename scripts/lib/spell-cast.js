// Something done each time a spell is cast — a sound, an animation.
//
// What counts as the cast is the spell's to say:
//
//   "cast"    the spell's card PF2e posts when the spell is cast — from the
//             sheet, a scroll, a wand, a staff — which it marks with the roll
//             option below. A spell only sent to chat from its sheet carries
//             no such mark.
//   "attack"  the spell's attack roll, rolled from its card: a spell that
//             strikes is seen and heard as its roll shows in the chat — with
//             Dice So Nice, once the die has landed (lib/dice-landed.js). A
//             reroll — a hero point, say — is the same attack again, and
//             does nothing.
//
// Runs once, on the client of whoever cast or rolled, which is where the
// targets were picked. What it plays has to reach everyone: playSound
// (lib/effects.js) and Sequencer both do. A spell played here must have
// nothing of its own in Automated Animations, or both play.

import { MOD } from "../const.js";
import { whenDiceLanded } from "./dice-landed.js";

const CAST = "origin:action:slug:cast-a-spell";
const ATTACK_TYPES = ["attack-roll", "spell-attack-roll"];

// Spell slug → { on, handler }.
const spells = new Map();

let hooked = false;

// slug: the spell's, as PF2e has it. handler({ message, caster, target }):
// caster, the token it was cast from, and target, the token its attack was
// rolled against — each a TokenDocument, or null.
export function onSpellCast(slug, handler, { on = "cast" } = {}) {
  spells.set(slug, { on, handler });
  if (hooked) return;
  hooked = true;
  Hooks.on("createChatMessage", onMessage);
}

// What the message is of a spell's: "cast", "attack" or null.
function momentOf(flags) {
  const context = flags?.context;
  const cast = (flags?.origin?.rollOptions ?? []).includes(CAST);
  if (!context || context.type === "spell-cast") return cast ? "cast" : null;
  if (ATTACK_TYPES.includes(context.type) && !context.isReroll) return "attack";
  return null;
}

function onMessage(message) {
  if (message.author?.id !== game.user.id) return;
  const flags = message.flags?.pf2e;
  const moment = momentOf(flags);
  if (!moment) return;
  const rollOptions = flags.origin?.rollOptions ?? [];
  for (const [slug, { on, handler }] of spells) {
    if (on !== moment || !rollOptions.includes(`origin:item:slug:${slug}`)) continue;
    // Who cast and at whom is read now, before the user can target anew.
    const cast = { message, caster: casterOf(message), target: targetOf(flags) };
    whenDiceLanded(message, () => {
      Promise.resolve()
        .then(() => handler(cast))
        .catch((err) => console.error(`${MOD} | ${slug}`, err));
    });
    return;
  }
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
