// The saves made against a spell as it is cast, whichever way they are rolled,
// read from the spell's card.
//
// There are two ways. With PF2e Toolbelt, a creature targeted as the spell is
// cast has its save on the card, and Toolbelt writes how it came out into the
// card's own message, once the dice have landed. Otherwise the card's Save
// button rolls for the tokens selected, as a message of its own that does not
// say which card it is from: it is taken for the caster's latest card of that
// spell, and how it came out is written into that card's flags, likewise once
// the dice have landed.
//
// Either way the card's message changes, which every client hears of as
// updateChatMessage: a spell waiting for its saves reads them then.
//
// Toolbelt's part of the message is its own data, not a published interface:
// should it change, those saves are not seen, and the card's button is.

import { MOD } from "../const.js";
import { whenDiceLanded } from "./dice-landed.js";
import { casterOf, isCastOf } from "./item-use.js";

const FLAG = "spellSaves";

const slugs = new Set();

// Spells whose Save button is to be followed. slug: the spell's, as PF2e has
// it. At init.
export function keepSpellSaves(slug) {
  slugs.add(slug);
  if (slugs.size === 1) Hooks.on("createChatMessage", onSave);
}

// [{ token, outcome }]: each creature that has saved so far, a TokenDocument,
// and how its latest save came out, as PF2e has it: "criticalSuccess",
// "success", "failure", "criticalFailure".
export function savesAgainst(message) {
  const saves = new Map();
  const { targets = [], saveVariants = {} } = message.flags?.["pf2e-toolbelt"]?.targetHelper ?? {};
  for (const variant of Object.values(saveVariants)) {
    for (const [id, save] of Object.entries(variant?.saves ?? {})) {
      const uuid = targets.find((t) => t.endsWith(`.${id}`));
      const token = uuid ? fromUuidSync(uuid) : game.scenes.get(message.speaker?.scene)?.tokens.get(id);
      if (token && save?.success) saves.set(token.uuid, { token, outcome: save.success });
    }
  }
  for (const { uuid, outcome } of Object.values(message.getFlag(MOD, FLAG) ?? {})) {
    const token = fromUuidSync(uuid);
    if (token) saves.set(uuid, { token, outcome });
  }
  return [...saves.values()];
}

// A save rolled from the card's button, on the active GM's client.
function onSave(message) {
  if (game.user !== game.users.activeGM) return;
  const { context, origin } = message.flags?.pf2e ?? {};
  if (context?.type !== "saving-throw" || !context.outcome) return;
  const slug = [...slugs].find((s) => origin?.rollOptions?.includes(`origin:item:slug:${s}`));
  const token = slug && casterOf(message);
  const card = token && game.messages.contents
    .findLast((m) => isCastOf(m, slug) && m.flags.pf2e.origin.actor === origin.actor);
  if (!card) return;
  whenDiceLanded(message, () => {
    card.setFlag(MOD, FLAG, { [token.id]: { uuid: token.uuid, outcome: context.outcome } })
      .catch((err) => console.error(`${MOD} | spell saves`, err));
  });
}
