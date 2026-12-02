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
//   and fixed where it stands. It is drawn as a faint, slowly shimmering band
//   of force along the line (FORCE_SHADER below, on the token by
//   lib/token-shader.js): the wall is invisible, but the table needs to see
//   what it can target.
// - One Foundry wall along the line, attached to the token (lib/attach.js),
//   that stops movement and nothing else — light, sight and sound pass. With
//   the Wall Height module it reaches 20 feet up.
// - The spell's effect on the caster for its minute. When the effect ends —
//   run out, or removed by hand — the wall goes; when the wall is destroyed
//   or its token deleted, the effect goes with it.
//
// The caster's effect runs on a PF2e timer and is removed by PF2e when it
// runs out, never by the module: both would delete it, and the second
// deletion fails.
//
// All of it runs on the active GM's client: a player can place a template,
// but cannot create actors, tokens or walls.

import { MOD } from "../const.js";
import { attach } from "../lib/attach.js";
import { handlePlacement, linePlacement, lineTemplate } from "../lib/region-placement.js";
import { spellActorFolder, spellActorOwnership } from "../lib/spell-actors.js";
import { registerTokenShader } from "../lib/token-shader.js";
import { registerTokenShape, turnedBox } from "../lib/token-shape.js";

const SLUG = "origin:item:slug:wall-of-force";
const NAME = "Wall of Force";
const ICON = "systems/pf2e/icons/spells/wall-of-force.webp";
const LINE_COLOR = "#9fd3ff";

// Deleting the wall or the caster's effect because the other has gone; the
// hooks that tie the two together leave such deletions alone.
const ENDING = `${MOD}ForceEnding`;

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

// A wall has no saving throws in the rules, but a spell attack made against
// a DC other than AC — Telekinetic Projectile's, against Reflex — finds no
// target to hit without one. Each is given at +0, a DC of 10, as its AC.
const WALL_SAVES = { fortitude: { value: 0 }, reflex: { value: 0 }, will: { value: 0 } };

// How wide the wall's token is across, in squares: wide enough to click
// beside the line without hunting for it.
const TOKEN_THICKNESS = 0.5;

// With the Wall Height module, walls have a height; without it they stand at
// every elevation.
const WALL_HEIGHT = "wall-height";

// What the wall looks like: hardly anything. A faint band of pale force along
// the line, brightest on the line itself and fading to nothing across the
// token's width and at the wall's ends, its light rippling slowly along it.
// Drawn whole by the shader, in the token's own turned frame: the token's
// picture, the spell's icon, only shows should the shader not.
const FORCE_SHADER = `
precision highp float;
varying vec2 vTextureCoord;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform float time;
uniform vec2 center;
uniform vec2 tokenSize;
uniform float angle;
uniform vec3 color;
uniform float strength, coreStrength, coreWidth, rippleScale, rippleSpeed, shimmer;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec2 px = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 d = px - center;

  // into the wall's own frame: along it, and across it
  float a = radians(-angle);
  vec2 l = vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y);
  vec2 halfSize = tokenSize * 0.5;
  float along = l.x / halfSize.x;
  float across = l.y / halfSize.y;
  if (abs(along) > 1.0 || abs(across) > 1.0) { gl_FragColor = vec4(0.0); return; }

  float ends = 1.0 - smoothstep(0.94, 1.0, abs(along));
  float band = 1.0 - smoothstep(0.0, 1.0, abs(across));
  float core = 1.0 - smoothstep(0.0, coreWidth, abs(across));
  vec2 q = vec2(l.x / tokenSize.y * rippleScale - time * rippleSpeed, across * 1.5 + time * 0.3);
  float glint = 1.0 + shimmer * (noise(q) - 0.5) * 2.0;
  float alpha = clamp((strength * band + coreStrength * core) * glint * ends, 0.0, 1.0);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

// strength: the band's opacity at the line. coreStrength and coreWidth: the
// line itself, and its width as a share of the band's half-width. ripple…:
// how fine the ripples along the wall, how fast they run. shimmer: how much
// they brighten and dim it. color: pale blue-white.
const FORCE_LOOK = {
  strength: 0.16, coreStrength: 0.3, coreWidth: 0.12,
  rippleScale: 2.5, rippleSpeed: 0.6, shimmer: 0.5,
  color: [0.72, 0.86, 1.0]
};

export function registerWallOfForce() {
  registerTokenShape({ test: isWall, shape: turnedBox, fixed: true });
  registerTokenShader({
    test: isWall,
    fragment: FORCE_SHADER,
    uniforms: { ...FORCE_LOOK, angle: 0 },
    uniformsFor: (token) => ({ angle: token.rotation ?? 0 })
  });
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
  Hooks.on("deleteToken", onWallDeleted);
  Hooks.on("deleteItem", onSpellEffectDeleted);
  return { wallsOf, endSpell };
}

function isWall(token) {
  return !!token.getFlag(MOD, "wallOfForce");
}

// The wall of one cast, on every scene.
function wallsOf(castId) {
  if (!castId) return [];
  return game.scenes.contents.flatMap((s) =>
    s.tokens.filter((t) => isWall(t) && t.getFlag(MOD, "castId") === castId));
}

function spellEffect(actor, castId) {
  return actor?.items.find((i) => i.getFlag(MOD, "forceCast") === castId) ?? null;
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
    texture: { src: ICON },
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

  if (caster && !spellEffect(caster, castId)) {
    await caster.createEmbeddedDocuments("Item", [{
      type: "effect",
      name: `Spell Effect: ${NAME}`,
      img: ICON,
      system: {
        slug: "spell-effect-wall-of-force",
        level: { value: rank },
        duration: { value: 1, unit: "minutes", expiry: "turn-start", sustained: false },
        tokenIcon: { show: true }
      },
      flags: { [MOD]: { forceCast: castId } }
    }]);
  }
}

/* -------------------------------------------- */
/*  The wall's end                              */
/* -------------------------------------------- */

// The wall and the effect of one cast, whichever is left.
async function endSpell(castId) {
  const tokens = wallsOf(castId);
  const casterUuid = tokens[0]?.getFlag(MOD, "caster");
  await removeWalls(tokens);
  const effect = spellEffect(casterUuid ? fromUuidSync(casterUuid) : null, castId);
  if (effect) await effect.delete({ [ENDING]: true });
}

async function removeWalls(tokens, options = { [ENDING]: true }) {
  for (const [scene, list] of Map.groupBy(tokens, (t) => t.parent)) {
    await scene.deleteEmbeddedDocuments("Token", list.map((t) => t.id), options);
  }
}

// The wall at 0 Hit Points is destroyed, and its token deleted as if by hand,
// so that the spell ends with it.
function onWallDamaged(actor, changes) {
  if (game.user !== game.users.activeGM) return;
  if (!actor.getFlag(MOD, "wallOfForce")) return;
  if (foundry.utils.getProperty(changes, "system.attributes.hp") === undefined) return;
  if ((actor.system?.attributes?.hp?.value ?? 1) > 0) return;
  removeWalls(wallsOf(actor.getFlag(MOD, "castId")), {}).catch(report);
}

// The wall is gone — destroyed, or deleted by hand: the spell is over.
function onWallDeleted(token, options) {
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  if (!isWall(token)) return;
  const caster = token.getFlag(MOD, "caster");
  spellEffect(caster ? fromUuidSync(caster) : null, token.getFlag(MOD, "castId"))
    ?.delete({ [ENDING]: true }).catch(report);
}

// The caster's effect is gone — run out, or deleted by hand: the wall goes.
function onSpellEffectDeleted(item, options) {
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  const castId = item.getFlag(MOD, "forceCast");
  if (castId) removeWalls(wallsOf(castId)).catch(report);
}
