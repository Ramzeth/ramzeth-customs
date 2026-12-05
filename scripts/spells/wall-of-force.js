// Wall of Force (PF2e, rank 6, Player Core).
//
// An invisible wall of force, up to 50 feet long and 20 high, for a minute.
// It blocks physical effects and creatures — the incorporeal too — and lets
// light, sight and teleportation through. It has AC 10, Hardness 30 and 60
// Hit Points, 20 more for every two ranks above 6, and is immune to critical
// hits and precision damage. Its Hit Points are the whole wall's, not a
// section's.
//
// The player places the wall from the @Template link added to the spell's
// description: a line drawn out between two points of their choosing, no
// longer than 50 feet (lib/region-placement.js). That line becomes the wall
// straight away:
//
// - A new actor for each cast (lib/spell-actors.js keeps it in its folder and
//   deletes it once its token is gone), with the wall's statistics.
// - A token named "Wall of Force" lying along the whole wall, turned to it,
//   so that the wall can be clicked and targeted anywhere along it — its
//   shape for clicks and its border turned with it too (lib/token-shape.js),
//   and fixed where it stands. Its picture is JB2A's wall of force seen from
//   above, a thin glowing bar of force, looped and stretched along the line:
//   the wall is invisible, but the table needs to see what it can target.
// - One Foundry wall along the line, attached to the token (lib/attach.js),
//   that stops movement and nothing else — light, sight and sound pass. With
//   the Wall Height module it reaches 20 feet up.
// - The spell's effect on the caster for its minute, which the wall lasts
//   exactly as long as (lib/spell-duration.js): when the effect ends — run
//   out, or removed by hand — the wall goes; when the wall is destroyed or
//   its token deleted, the effect goes with it.
//
// All of it runs on the active GM's client: a player can place a template,
// but cannot create actors, tokens or walls.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { attach } from "../lib/attach.js";
import { handlePlacement, linePlacement, lineTemplate } from "../lib/region-placement.js";
import { spellActorFolder, spellActorOwnership } from "../lib/spell-actors.js";
import { registerSpellDuration } from "../lib/spell-duration.js";
import { registerTokenShape, turnedBox } from "../lib/token-shape.js";

const SLUG = "origin:item:slug:wall-of-force";
const NAME = "Wall of Force";
const ICON = "systems/pf2e/icons/spells/wall-of-force.webp";
const LINE_COLOR = "#9fd3ff";

// 50 feet long at most, 20 high. AC 10, Hardness 30, 60 Hit Points and 20
// more for every two ranks above 6.
const MAX_FEET = 50;
const HEIGHT_FEET = 20;
const BASE_RANK = 6;
const BASE_HP = 60;
const HP_PER_HEIGHTENING = 20;
const AC = 10;
const HARDNESS = 30;
const IMMUNITIES = [
  { type: "critical-hits", exceptions: [] },
  { type: "precision", exceptions: [] }
];

// A wall has no saving throws in the rules, but a spell attack turned against
// a DC other than AC — against Reflex or Fortitude by a Shadow Signet — finds
// no target to hit without one. Each is given at +0, a DC of 10, as its AC.
const WALL_SAVES = { fortitude: { value: 0 }, reflex: { value: 0 }, will: { value: 0 } };

// How wide the wall's token is across, in squares: wide enough to click
// beside the line without hunting for it.
const TOKEN_THICKNESS = 0.5;

// How thick the bar of force is drawn, in squares: JB2A's own scale, 25 file
// pixels to a 200-pixel square. The token's picture is squeezed to it across,
// while the token keeps its width for clicking.
const BAR_THICKNESS = 0.125;

// With the Wall Height module, walls have a height; without it they stand at
// every elevation.
const WALL_HEIGHT = "wall-height";

let duration = null;

export function registerWallOfForce() {
  duration = registerSpellDuration({
    name: NAME,
    castFlag: "forceCast",
    documentName: "Token",
    castOf: (token) => (isWall(token) ? token.flags[MOD] : null)
  });
  registerTokenShape({ test: isWall, shape: turnedBox, fixed: true });
  handlePlacement(SLUG, {
    shape: (data) => {
      const shaped = lineTemplate(data, { color: LINE_COLOR });
      foundry.utils.setProperty(shaped, `flags.${MOD}.forcePlacement`, true);
      return shaped;
    },
    limit: (data) => (wallsOf(data.flags?.pf2e?.messageId).length ? 0 : 1),
    options: (options) => linePlacement(options, { maxLength: (MAX_FEET / canvas.grid.distance) * canvas.grid.size }),
    done: (placed, limit) => {
      if (!limit) ui.notifications.warn(`${NAME}: this cast's wall is already standing.`);
    }
  });
  Hooks.on("createRegion", onWallPlaced);
  Hooks.on("updateActor", onWallDamaged);
  return { wallsOf, endSpell: duration.endSpell };
}

function isWall(token) {
  return !!token.getFlag(MOD, "wallOfForce");
}

// The wall of one cast, on every scene.
function wallsOf(castId) {
  return duration.placed(castId);
}

function report(err) {
  console.error(`${MOD} | wall of force`, err);
  ui.notifications.error(`${NAME}: ${err.message}`);
}

/* -------------------------------------------- */
/*  Raising the wall                            */
/* -------------------------------------------- */

// The line is only a request; it is removed whatever happens.
async function onWallPlaced(region) {
  if (game.user !== game.users.activeGM) return;
  if (!region.getFlag(MOD, "forcePlacement")) return;
  const origin = region.flags?.pf2e?.origin;
  if (!(origin?.rollOptions ?? []).includes(SLUG)) return;

  const scene = region.parent;
  const castId = region.flags.pf2e.messageId ?? foundry.utils.randomID();
  try {
    if (wallsOf(castId).length) {
      ui.notifications.warn(`${NAME}: this cast's wall is already standing.`);
      return;
    }
    const { x, y, length, rotation } = region.shapes[0];
    const angle = Math.toRadians(rotation ?? 0);
    const a = { x, y };
    const b = { x: x + Math.cos(angle) * length, y: y + Math.sin(angle) * length };
    await raiseWall(scene, castId, a, b, origin);
  } catch (err) {
    report(err);
  } finally {
    await scene.deleteEmbeddedDocuments("Region", [region.id]).catch(report);
  }
}

function wallHitPoints(rank) {
  return BASE_HP + HP_PER_HEIGHTENING * Math.floor(Math.max(rank - BASE_RANK, 0) / 2);
}

async function raiseWall(scene, castId, a, b, origin) {
  const caster = origin.actor ? await fromUuid(origin.actor) : null;
  const rank = origin.castRank ?? BASE_RANK;
  const hp = wallHitPoints(rank);
  const size = scene.grid.size;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const rotation = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

  // PF2e sizes a token by its actor and scales its picture to it unless told
  // not to; the wall's keeps the size set here.
  const sizing = { pf2e: { linkToActorSize: false, autoscale: false } };

  const actor = await CONFIG.Actor.documentClass.create({
    name: NAME,
    type: "hazard",
    img: ICON,
    folder: (await spellActorFolder())?.id ?? null,
    ownership: spellActorOwnership(caster),
    system: {
      attributes: {
        ac: { value: AC },
        hardness: HARDNESS,
        hp: { value: hp, max: hp },
        immunities: IMMUNITIES
      },
      saves: WALL_SAVES
    },
    prototypeToken: { name: NAME, actorLink: true, flags: sizing },
    flags: { [MOD]: { castId, wallOfForce: true } }
  });

  // The token lies along the whole wall, centred on its middle, its picture
  // turned to the wall's angle.
  const width = length / size;
  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name: NAME,
    actorId: actor.id,
    actorLink: true,
    x: mid.x - (width * size) / 2,
    y: mid.y - (TOKEN_THICKNESS * size) / 2,
    width,
    height: TOKEN_THICKNESS,
    rotation,
    lockRotation: false,
    // The bar of force, stretched along the wall and squeezed across to its
    // own thickness inside the wider token.
    texture: {
      src: ASSETS.wallOfForce.wall,
      fit: "fill",
      scaleX: 1,
      scaleY: BAR_THICKNESS / TOKEN_THICKNESS
    },
    ring: { enabled: false },
    disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
    displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
    // Everyone at the table sees how much the wall has left when hovering it,
    // as with every wall the module raises.
    displayBars: CONST.TOKEN_DISPLAY_MODES.HOVER,
    bar1: { attribute: "attributes.hp" },
    sight: { enabled: false },
    flags: { ...sizing, [MOD]: { castId, wallOfForce: true, caster: origin.actor ?? null } }
  }]);

  // One wall along the line that stops movement only, attached to the token
  // so that it goes when the token does.
  const NONE = CONST.WALL_SENSE_TYPES.NONE;
  const height = game.modules.get(WALL_HEIGHT)?.active
    ? { [WALL_HEIGHT]: { bottom: 0, top: HEIGHT_FEET } }
    : {};
  await attach(token, {
    walls: [{
      c: [a.x, a.y, b.x, b.y],
      move: CONST.WALL_MOVEMENT_TYPES.NORMAL,
      sight: NONE,
      light: NONE,
      sound: NONE,
      flags: { ...height, [MOD]: { castId, wallOfForce: true } }
    }]
  });

  await duration.startEffect(caster, castId, {
    name: `Spell Effect: ${NAME}`,
    img: ICON,
    slug: "spell-effect-wall-of-force",
    rank
  });
}

/* -------------------------------------------- */
/*  Destroyed                                   */
/* -------------------------------------------- */

// The wall at 0 Hit Points is destroyed, and its token deleted as if by hand,
// so that the spell ends with it.
function onWallDamaged(actor, changes) {
  if (game.user !== game.users.activeGM) return;
  if (!actor.getFlag(MOD, "wallOfForce")) return;
  if (foundry.utils.getProperty(changes, "system.attributes.hp") === undefined) return;
  if ((actor.system?.attributes?.hp?.value ?? 1) > 0) return;
  duration.remove(wallsOf(actor.getFlag(MOD, "castId")), { ending: false }).catch(report);
}
