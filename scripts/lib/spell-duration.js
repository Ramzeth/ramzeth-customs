// A spell's duration: the spell's effect on its caster, and what the spell
// leaves on the map — a zone, a summoned creature, a wall, an orb — lasting
// exactly as long. Common to every spell with a duration, and done here alike
// for each:
//
// - The caster gets the spell's effect, on a PF2e timer for the spell's
//   duration, carrying the cast it is for.
// - When the effect ends — run out, deleted by hand to Dismiss the spell, or
//   let lapse in PF2e Auto Action Tracker — what the spell left goes with it.
// - When what the spell left is gone — destroyed, or deleted by hand — and
//   nothing of the cast is left, the effect goes with it.
// - What the spell left whose effect is missing — deleted while the GM was
//   away, say — is ended as a turn begins on its scene.
//
// The effect is removed by PF2e when it runs out, and never by the module:
// both would delete it at the turn change, and the second deletion fails with
// an error.
//
// All of it runs on the active GM's client.

import { MOD } from "../const.js";

// The option on a deletion made because the other half of the spell has
// gone, or to move it: the hooks that tie the two together leave such
// deletions alone.
export const SPELL_ENDING = `${MOD}SpellEnding`;

// Kinds of spell with a duration.
const kinds = [];

// Document types whose deletion is heard.
const heard = new Set();

let hooked = false;

// One spell:
//   name          the spell's, for its errors
//   castFlag      the key of the cast among the flags of the caster's effect
//   documentName  what the spell leaves on the map: "Region", "Token"
//   castOf(doc)   whether a document of that type is the spell's: its cast,
//                 { castId, caster } — the caster's UUID — or null
// Returns the spell's duration, read and ended:
//   effectOf(actor, castId)   the caster's effect for a cast
//   castOfEffect(item)        the cast an effect is for
//   startEffect(caster, castId, { name, img, slug, rank, duration, tokenIcon,
//                 origin })   gives the caster the effect, unless they have
//                 it: duration { value, unit }, a minute by default;
//                 tokenIcon, whether it shows on their token; origin, the
//                 spell's UUID, for PF2e Auto Action Tracker to find a
//                 sustained spell's effect by
//   placed(castId)            what the cast left, on every scene
//   remove(documents, { ending })   deletes what the spell left; with ending
//                 false, as if by hand, so that the effect goes too
//   endSpell(castId)          both halves of a cast, whichever is left
export function registerSpellDuration({ name, castFlag, documentName, castOf }) {
  const kind = { name, castFlag, documentName, castOf };
  kinds.push(kind);
  if (!hooked) {
    hooked = true;
    Hooks.on("deleteItem", onSpellEffectDeleted);
    Hooks.on("updateCombat", onCombatUpdated);
  }
  if (!heard.has(documentName)) {
    heard.add(documentName);
    Hooks.on(`delete${documentName}`, (document, options) => onPlacedDeleted(documentName, document, options));
  }
  return {
    effectOf: (actor, castId) => effectOf(kind, actor, castId),
    castOfEffect: (item) => item.getFlag(MOD, castFlag) ?? null,
    startEffect: (caster, castId, options) => startEffect(kind, caster, castId, options),
    placed: (castId) => placed(kind, castId),
    remove: (documents, options) => remove(documents, options),
    endSpell: (castId) => endSpell(kind, castId)
  };
}

function effectOf(kind, actor, castId) {
  if (!castId) return null;
  return actor?.items.find((i) => i.getFlag(MOD, kind.castFlag) === castId) ?? null;
}

function placedOn(kind, scene) {
  return scene.getEmbeddedCollection(kind.documentName).filter((d) => !!kind.castOf(d));
}

function placed(kind, castId) {
  if (!castId) return [];
  return game.scenes.contents.flatMap((s) => placedOn(kind, s).filter((d) => kind.castOf(d).castId === castId));
}

function report(kind, err) {
  console.error(`${MOD} | ${kind.name}`, err);
  ui.notifications.error(`${kind.name}: ${err.message}`);
}

async function startEffect(kind, caster, castId, {
  name, img, slug, rank = null, duration = { value: 1, unit: "minutes" }, tokenIcon = true, origin = null
}) {
  if (!caster || effectOf(kind, caster, castId)) return;
  await caster.createEmbeddedDocuments("Item", [{
    type: "effect",
    name,
    img,
    system: {
      slug,
      level: { value: rank ?? 1 },
      duration: { ...duration, expiry: "turn-start", sustained: false },
      tokenIcon: { show: tokenIcon }
    },
    flags: {
      [MOD]: { [kind.castFlag]: castId },
      ...(origin ? { pf2e: { origin: { uuid: origin } } } : {})
    }
  }]);
}

async function remove(documents, { ending = true } = {}) {
  for (const [scene, list] of Map.groupBy(documents, (d) => d.parent)) {
    await scene.deleteEmbeddedDocuments(list[0].documentName, list.map((d) => d.id), ending ? { [SPELL_ENDING]: true } : {});
  }
}

async function endSpell(kind, castId) {
  const left = placed(kind, castId);
  const casterUuid = left[0] ? kind.castOf(left[0]).caster : null;
  await remove(left);
  const effect = effectOf(kind, casterUuid ? fromUuidSync(casterUuid) : null, castId);
  if (effect) await effect.delete({ [SPELL_ENDING]: true });
}

// The caster's effect is gone: what the spell left goes.
function onSpellEffectDeleted(item, options) {
  if (options?.[SPELL_ENDING] || game.user !== game.users.activeGM) return;
  for (const kind of kinds) {
    const castId = item.getFlag(MOD, kind.castFlag);
    if (castId) remove(placed(kind, castId)).catch((err) => report(kind, err));
  }
}

// What a spell left is gone, and nothing of its cast is left: the effect goes.
function onPlacedDeleted(documentName, document, options) {
  if (options?.[SPELL_ENDING] || game.user !== game.users.activeGM) return;
  for (const kind of kinds) {
    if (kind.documentName !== documentName) continue;
    const cast = kind.castOf(document);
    if (!cast?.castId || placed(kind, cast.castId).length) continue;
    const caster = cast.caster ? fromUuidSync(cast.caster) : null;
    effectOf(kind, caster, cast.castId)?.delete({ [SPELL_ENDING]: true }).catch((err) => report(kind, err));
  }
}

// As a turn begins, what a spell left on the encounter's scene is ended if
// its caster's effect is missing.
function onCombatUpdated(combat, changed) {
  if (!("turn" in changed) && !("round" in changed)) return;
  if (game.user !== game.users.activeGM || !combat?.started) return;
  const scene = combat.scene ?? canvas.scene;
  if (!scene) return;
  for (const kind of kinds) {
    const lapsed = new Set();
    for (const document of placedOn(kind, scene)) {
      const { castId, caster } = kind.castOf(document);
      if (caster && !effectOf(kind, fromUuidSync(caster), castId)) lapsed.add(castId);
    }
    for (const castId of lapsed) endSpell(kind, castId).catch((err) => report(kind, err));
  }
}
