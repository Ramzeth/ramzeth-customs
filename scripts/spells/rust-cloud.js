// Rust Cloud (PF2e, rank 4, Rage of Elements).
//
// A 20-foot burst of agitated rust for a minute. Creatures in it are
// concealed, and creatures outside it concealed to those in it. Any creature
// that starts its turn in it takes 5d10 slashing damage, a basic Fortitude
// save against the caster's spell DC, a die more for every two ranks above 4.
// When a metal creature takes damage from it, the cloud grows by 5 feet, to a
// 40-foot burst at most, and the creature starts to rust: 1d4 persistent
// slashing damage, a die more for every two ranks above 4.
//
// The spell is forked into Ramzeth Spells with its 40-foot template link
// turned to plain text, since placing it would make a cloud at its largest.
// Its save and damage stay as the system has them, but its chat card keeps
// only PF2e's button for the 20-foot burst (lib/cast-card.js): the module
// rolls the damage and the save itself.
//
// The burst becomes a zone, as every such spell's does (lib/spell-zone.js):
// cast, tied to the caster's effect for its minute — which Dismisses the
// cloud when deleted — and hearing creatures begin their turn in it. Of its
// own:
//
// - A cloud of rust hangs over the tokens, half see-through
//   (lib/region-picture.js), and a wind howls for everyone as long as it lasts
//   (lib/region-sound.js).
// - With PF2e Visioner, the zone carries its concealment behavior, by which
//   whoever sees across the cloud's edge, into it or out of it, sees a
//   concealed creature.
// - A creature beginning its turn in it gets a card for the caster's owners
//   and the GM, with the damage as a button (lib/damage-card.js); for a metal
//   creature it also has a button, for the GM, that rusts it once it has
//   taken the damage: the cloud grows and the creature takes the persistent
//   damage.
//
// All of it runs on the active GM's client, but the damage, rolled by whoever
// owns the caster, and the saves, rolled from the messages by whoever owns
// each creature.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { areaOnlyCastCard } from "../lib/cast-card.js";
import { postDamageCard } from "../lib/damage-card.js";
import { registerRegionPicture } from "../lib/region-picture.js";
import { registerRegionSound } from "../lib/region-sound.js";
import { registerSpellZone } from "../lib/spell-zone.js";

const SPELL_SLUG = "rust-cloud";
const ICON = "icons/magic/air/fog-gas-smoke-orange.webp";
const FIELD_NAME = "Rust Cloud";
const FIELD_COLOR = "#b5532a";

// 5d10 at rank 4 and a die more for every two ranks above. The rust's
// persistent damage is (rank / 2 − 1)d4. The cloud grows 5 feet at a time, to
// 40 feet.
const BASE_RANK = 4;
const BASE_DICE = 5;
const GROW_FEET = 5;
const MAX_FEET = 40;

// The cloud fills this share of its file's frame across, and is drawn half
// see-through over the tokens; its wind plays at this volume.
const CLOUD_SHARE = 0.85;
const CLOUD_OPACITY = 0.75;
const SOUND_VOLUME = 0.5;

// PF2e Visioner's region behavior for concealment: across its region's edge,
// creatures are concealed.
const VISIONER = "pf2e-visioner";
const CONCEALMENT = `${VISIONER}.Pf2eVisionerConcealment`;

let clouds = null;

export function registerRustCloud() {
  clouds = registerSpellZone({
    slug: SPELL_SLUG,
    flag: "rustCloud",
    castFlag: "rustCast",
    name: FIELD_NAME,
    color: FIELD_COLOR,
    icon: ICON,
    effectSlug: "spell-effect-rust-cloud",
    make: () => ({ behaviors: concealment() }),
    on: { tokenTurnStart: strike }
  });
  registerRegionPicture({ test: isCloud, src: ASSETS.rustCloud.cloud, share: CLOUD_SHARE, opacity: CLOUD_OPACITY, layer: "above" });
  registerRegionSound({ test: isCloud, src: ASSETS.rustCloud.sound, volume: SOUND_VOLUME });
  areaOnlyCastCard(SPELL_SLUG);
  Hooks.on("renderChatMessageHTML", markRusted);
  document.addEventListener("click", onRustButton);
  return { clouds: clouds.zones, rust, endSpell: clouds.endSpell };
}

function isCloud(region) {
  return !!clouds.zoneOf(region);
}

function report(err) {
  console.error(`${MOD} | rust cloud`, err);
  ui.notifications.error(`${FIELD_NAME}: ${err.message}`);
}

function feetToPixels(scene, feet) {
  return (feet / scene.grid.distance) * scene.grid.size;
}

// PF2e Visioner's concealment, when Visioner is on.
function concealment() {
  if (!game.modules.get(VISIONER)?.active) return [];
  return [{ type: CONCEALMENT, name: `${FIELD_NAME}: concealment`, system: { enabled: true, sourceTags: "rust" } }];
}

/* -------------------------------------------- */
/*  The cloud's harm                            */
/* -------------------------------------------- */

function isMetal(actor) {
  return (actor?.system?.traits?.value ?? []).includes("metal");
}

// A creature starting its turn in the cloud: the card asking the caster for
// its damage.
async function strike({ region, zone, token }) {
  const caster = zone.caster ? fromUuidSync(zone.caster) : null;
  const spell = zone.spell ? fromUuidSync(zone.spell) : null;
  const rank = zone.rank ?? BASE_RANK;
  const dice = BASE_DICE + Math.floor(Math.max(rank - BASE_RANK, 0) / 2);
  const rustDice = Math.max(Math.floor(rank / 2) - 1, 1);
  const rustButton = isMetal(token.actor)
    ? `<p data-visibility="gm"><a class="rc-rust">Rusts: the cloud grows ${GROW_FEET} feet, ${rustDice}d4 persistent slashing</a></p>`
    : "";
  await postDamageCard({
    caster,
    spell,
    token,
    title: FIELD_NAME,
    text: `<strong>${Handlebars.escapeExpression(token.name)}</strong> starts its turn in ${FIELD_NAME}.`,
    formula: `${dice}d10`,
    type: "slashing",
    save: { statistic: "fortitude", dc: zone.dc, basic: true },
    extra: rustButton,
    flags: { rustCloud: { region: region.uuid, token: token.uuid, rustDice, rusted: false } }
  });
}

/* -------------------------------------------- */
/*  Rust                                        */
/* -------------------------------------------- */

// The GM presses a card's rust button once the metal creature has taken the
// cloud's damage — not on a critically successful save, which takes none.
function onRustButton(event) {
  const button = event.target?.closest?.("a.rc-rust");
  if (!button) return;
  event.preventDefault();
  const card = game.messages.get(button.closest("[data-message-id]")?.dataset.messageId);
  const data = card?.getFlag(MOD, "rustCloud");
  if (!data) return;
  if (!game.user.isGM) {
    ui.notifications.warn(`${FIELD_NAME}: the GM rusts a creature.`);
    return;
  }
  if (data.rusted) {
    ui.notifications.warn(`${FIELD_NAME}: this creature has rusted already.`);
    return;
  }
  rust(card, data).catch(report);
}

// The cloud grows by 5 feet, to 40 at most, and the creature takes the
// persistent damage — PF2e's own condition — and the card's button is spent.
async function rust(card, data) {
  const region = fromUuidSync(data.region);
  if (region) {
    const scene = region.parent;
    const shape = region.shapes[0];
    const radius = Math.min(shape.radius + feetToPixels(scene, GROW_FEET), feetToPixels(scene, MAX_FEET));
    if (radius > shape.radius) {
      await region.update({ shapes: [{ type: "circle", x: shape.x, y: shape.y, radius, hole: false }] });
    }
  }
  const actor = fromUuidSync(data.token)?.actor;
  if (actor) {
    const condition = game.pf2e.ConditionManager.getCondition("persistent-damage").toObject();
    const persistent = foundry.utils.mergeObject(condition, {
      system: { persistent: { formula: `${data.rustDice}d4`, damageType: "slashing", dc: 15 } }
    });
    await actor.createEmbeddedDocuments("Item", [persistent]);
  }
  await card.update({ [`flags.${MOD}.rustCloud.rusted`]: true });
}

// A card whose creature has rusted shows its button spent.
function markRusted(message, html) {
  if (!message.getFlag(MOD, "rustCloud")?.rusted) return;
  const button = html.querySelector("a.rc-rust");
  if (!button) return;
  button.classList.add("disabled");
  button.textContent = "Rusted";
}
