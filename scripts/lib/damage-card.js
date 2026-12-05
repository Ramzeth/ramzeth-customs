// A card asking for a spell's damage to one creature, and the damage message
// it leads to: for spells whose damage comes again and again to whoever is
// caught — a creature starting its turn in a cloud, entering a zone.
//
// The card goes to the caster's owners and the GM, naming the creature, with
// the damage as a button: PF2e's own inline damage roll, so pressing it rolls
// as any of the caster's spell damage does — through PF2e's damage dialog
// when the player keeps it on, with the caster's bonuses to spell damage, the
// dice rolled by whoever presses it.
//
// As PF2e makes the damage message, on the pressing client, it is given the
// creature as its target and the save it attempts, for PF2e Toolbelt's target
// helper: the owner rolls the save from the message, and the damage is
// applied from it as halved, doubled or full. The save lies under the
// helper's own key, which is the helper's data, not a published interface:
// should it change, the message is still a plain PF2e damage roll, applied
// by hand. Once rolled, the card's button is spent.

import { MOD } from "../const.js";

// The card whose damage button this client pressed last, and when. PF2e
// rolls the damage, through its dialog, and posts it; the press is held for
// the message it leads to for this long, which leaves time for the dialog.
let pressed = null;
const PRESS_HELD_MS = 120000;

const SAVE_LABELS = { fortitude: "Fortitude", reflex: "Reflex", will: "Will" };

let hooked = false;

// On every client, at init.
export function registerDamageCards() {
  if (hooked) return;
  hooked = true;
  // Capturing, so the press is seen before PF2e acts on it.
  document.addEventListener("click", onDamagePressed, true);
  Hooks.on("preCreateChatMessage", onDamageCreating);
  Hooks.on("renderChatMessageHTML", markRolledCard);
  Hooks.on("createChatMessage", onDamagePosted);
}

// Posts the card, as the caster.
//   caster, spell   the caster and the spell, if known
//   token           the creature caught
//   title           the spell's name: on the card and on the damage message,
//                   by which that message is known as the card's
//   text            the card's first line, HTML
//   formula, type   the damage: "9d8", "void"
//   save            { statistic, dc, basic } the creature attempts
//   extra           HTML after the damage, buttons of the spell's own, say
//   flags           more of the module's flags for the card
export async function postDamageCard({ caster, spell, token, title, text, formula, type, save = null, extra = "", flags = {} }) {
  const whisper = game.users
    .filter((u) => u.isGM || (caster && caster.testUserPermission(u, "OWNER")))
    .map((u) => u.id);
  const traits = (spell?.system?.traits?.value ?? []).join(",");
  const params = [`${formula}[${type}]`, "domains:spell-damage", `name:${title}`, traits && `traits:${traits}`];
  const damage = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
    `@Damage[${params.filter(Boolean).join("|")}]`,
    { rollData: { actor: caster ?? undefined } }
  );
  const against = save?.dc
    ? `<p class="rc-damage-save">${save.basic ? "Basic " : ""}${SAVE_LABELS[save.statistic] ?? save.statistic} DC ${save.dc}</p>`
    : "";
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: caster ?? undefined }),
    whisper,
    content: `<p>${text}</p><div class="rc-damage">${damage}</div>${against}${extra}`,
    flags: {
      [MOD]: {
        ...flags,
        damageCard: {
          token: token.uuid,
          title,
          caster: caster?.uuid ?? null,
          spell: spell?.uuid ?? null,
          save
        }
      }
    }
  });
}

// The damage message rolled from a card, if any.
export function rolledFor(cardId) {
  return game.messages.find((m) => m.getFlag(MOD, "damageRoll")?.card === cardId) ?? null;
}

// On the client of whoever presses a card's damage button, before PF2e acts
// on it. A card already rolled is not rolled again.
function onDamagePressed(event) {
  const link = event.target?.closest?.(".rc-damage a.inline-roll");
  if (!link) return;
  const card = game.messages.get(link.closest("[data-message-id]")?.dataset.messageId);
  const data = card?.getFlag(MOD, "damageCard");
  if (!data) return;
  if (rolledFor(card.id)) {
    event.preventDefault();
    event.stopPropagation();
    ui.notifications.warn(`${data.title}: this damage has been rolled.`);
    return;
  }
  pressed = { card: card.id, at: Date.now() };
}

// Still on that client, as PF2e's damage message is about to be made.
function onDamageCreating(message) {
  if (!pressed || message.flags?.pf2e?.context?.type !== "damage-roll") return;
  const data = game.messages.get(pressed.card)?.getFlag(MOD, "damageCard");
  if (!data || !(message.flavor ?? "").includes(data.title)) return;
  const { card: cardId, at } = pressed;
  pressed = null;
  if (Date.now() - at > PRESS_HELD_MS) return;
  const spell = data.spell ? fromUuidSync(data.spell) : null;
  const save = data.save;
  message.updateSource({
    flags: {
      "pf2e-toolbelt": {
        targetHelper: {
          targets: [data.token],
          ...(save?.dc ? {
            saveVariants: { null: { dc: save.dc, basic: !!save.basic, statistic: save.statistic } },
            options: save.basic ? ["damaging-effect"] : []
          } : {}),
          traits: spell?.system?.traits?.value ?? [],
          author: data.caster,
          item: data.spell
        }
      },
      [MOD]: { damageRoll: { card: cardId, token: data.token } }
    }
  });
}

// A card whose damage is rolled shows its button spent.
function markRolledCard(message, html) {
  if (!message.getFlag(MOD, "damageCard") || !rolledFor(message.id)) return;
  const button = html.querySelector(".rc-damage a.inline-roll");
  if (!button) return;
  button.classList.add("disabled");
  button.textContent = "Damage rolled";
}

// A damage message has been posted from a card: the card is drawn again, its
// button spent.
function onDamagePosted(message) {
  const cardId = message.getFlag(MOD, "damageRoll")?.card;
  const card = cardId && game.messages.get(cardId);
  if (card) ui.chat?.updateMessage?.(card);
}
