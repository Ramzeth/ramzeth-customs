// Wall of Stone (PF2e, rank 5).
//
// The player places 5-foot sections from the @Template link in the spell's
// description; each one becomes a thin line region. When the wall is shaped
// to satisfaction the GM presses a button on the same chat card and the
// sections are turned into real walls.
//
// Materialisation is deliberately deferred rather than done on createRegion:
// while the wall is being laid out the player moves, removes and re-places
// sections, and building walls along the way would break sight on the table
// halfway through and force a rebuild on every nudge.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { gmCastButtons } from "../lib/cast-card.js";
import { playSound } from "../lib/effects.js";
import { lineEndpoints } from "../lib/region-geometry.js";
import { handlePlacement } from "../lib/region-placement.js";
import { spellActorFolder } from "../lib/spell-actors.js";
import { wallHeight } from "../lib/wall-height.js";

const SLUG = "origin:item:slug:wall-of-stone";
const STONE_COLOR = "#6b6b6b";

// One grid square of straight stone wall. The art runs along the image's long
// axis, so a tile rotated to match its wall lines up.
const TILE_TEXTURE = ASSETS.wallOfStone.wallTile;

// Stone tiles are stretched slightly along the wall so that neighbours
// overlap at the joins. Without it a corner leaves a hairline of background
// showing where two squares meet.
const TILE_OVERLAP = 1.1;

// How thick the stone is drawn in the tile's picture, as a share of one
// square — the tile itself is a whole square deep, the wall in it is not.
// Each section is shut in a rectangle of walls this thick, its axis on the
// grid edge, so the walls follow the stone the table sees rather than the
// edge. It falls well short of a square, so the rectangle stays clear of the
// centres of the squares either side and tokens can still step up to the
// wall. Measured on the image: the stone is a solid band 64 pixels deep,
// centred, in the 200-pixel picture.
const STONE_THICKNESS = 0.32;

// Left behind when a section is destroyed. Covers the two squares either side
// of where the wall stood, so it is laid across the wall rather than along it.
const RUBBLE_TEXTURE = ASSETS.wallOfStone.rubble;

// Played once for everyone when a section collapses. An empty value means
// silence, so the feature can be switched off without touching anything else.
//
// This covers destruction only. The spell being cast is an ordinary PF2e
// action, so its animation and sound belong in an Automated Animations
// autorec entry, with no code at all.
const COLLAPSE_SOUND = ASSETS.wallOfStone.collapse;
const COLLAPSE_VOLUME = 0.8;

// Difficult terrain, copied field for field from one built through the region
// configuration UI. Walking and overland travel cost double; flying, swimming
// and burrowing are untouched, so elevation needs no guard of its own.
const RUBBLE_BEHAVIOURS = [{
  name: "Difficult Terrain",
  type: "modifyMovementCost",
  system: {
    difficulties: { walk: 2, fly: 1, swim: 1, burrow: 1, deploy: 1, travel: 2 }
  }
}];

// Wall of Stone is up to 120 feet long. The length of one section is set by
// the @Template link in the description, so the number of sections is derived
// from it rather than hardcoded.
const MAX_WALL_FEET = 120;

// The wall is 20 feet high, from the ground up: with the Wall Height module,
// what flies above it passes and sees over it.
const HEIGHT_FEET = 20;

// Each section has AC 10, Hardness 14 and 50 Hit Points, and is immune to
// critical hits and to precision damage. Heightening by two ranks adds 15 Hit
// Points, so only whole steps of two count.
const SECTION_AC = 10;
const SECTION_HARDNESS = 14;
const BASE_HP = 50;
const HP_PER_HEIGHTENING = 15;
const SECTION_IMMUNITIES = [
  { type: "critical-hits", exceptions: [] },
  { type: "precision", exceptions: [] }
];

// A wall has no saving throws in the rules, but a spell attack turned against
// a DC other than AC — against Reflex or Fortitude by a Shadow Signet — finds
// no target to hit without one. Each is given at +0, a DC of 10, as its AC.
const SECTION_SAVES = { fortitude: { value: 0 }, reflex: { value: 0 }, will: { value: 0 } };

export function registerWallOfStone() {
  document.addEventListener("click", onWallButtonClick);
  gmCastButtons("wall-of-stone", {
    className: "rc-wall",
    buttons: { build: "Build Walls", demolish: "Demolish Walls" }
  });
  handlePlacement(SLUG, {
    shape: styleSection,
    limit: (data) => sectionBudget(data.shapes[0]),
    done: (placed, limit) => {
      if (placed) ui.notifications.info(`Wall of Stone: ${placed}/${limit} sections placed.`);
    }
  });
  Hooks.on("deleteToken", onSectionTokenDeleted);
  Hooks.on("updateActor", onSectionDamaged);
  return {
    collectRegions, collectSections, castRank, sectionHitPoints,
    build, demolish, destroySegment,
    deleteWalls, deleteTiles, deleteTokens, deleteSections, deleteSectionActor
  };
}

/* -------------------------------------------- */
/*  Template placement                          */
/* -------------------------------------------- */

// The placement run itself lives in lib/region-placement.js; this spell only
// says how one section looks and how many fit in 120 feet.
//
// A section is only as thin as we make it: PF2e loses the enricher's width on
// the way to the region and sets shapes[0].width equal to length, so every
// line arrives as a square.
function styleSection(data) {
  const styled = foundry.utils.deepClone(data);
  styled.shapes[0].width = Math.max(2, Math.round(canvas.grid.size / 16));
  styled.color = STONE_COLOR;
  return styled;
}

// How many sections fit in 120 feet. The length of one is set by the @Template
// link in the description, so it is measured rather than assumed.
function sectionBudget(shape) {
  const pxPerFoot = canvas.grid.size / canvas.scene.grid.distance;
  return Math.max(1, Math.floor(MAX_WALL_FEET / (shape.length / pxPerFoot)));
}

/* -------------------------------------------- */
/*  Sections and walls                          */
/* -------------------------------------------- */

// Every section placed from one chat card carries that card's id, which PF2e
// writes into flags.pf2e.messageId. One card is one cast, so this is what
// separates two walls raised by the same spell. The slug is checked as well:
// a single card can produce regions for more than one effect.
//
// Sorted by creation time, because the 120-foot limit has to drop the
// sections placed last rather than an arbitrary subset. Collection order
// would probably agree, but that is an implementation detail;
// _stats.createdTime is the actual moment of placement.
//
// Current scene only, by design.
function collectRegions(messageId) {
  return canvas.scene.regions
    .filter((r) =>
      r.flags?.pf2e?.messageId === messageId &&
      (r.flags?.pf2e?.origin?.rollOptions ?? []).includes(SLUG))
    .sort((x, y) =>
      (x._stats?.createdTime ?? 0) - (y._stats?.createdTime ?? 0) ||
      x.id.localeCompare(y.id));
}

function collectSections(messageId) {
  const shapes = [];
  for (const region of collectRegions(messageId)) {
    for (const shape of region.shapes) {
      if (shape.type === "line") shapes.push(shape);
    }
  }
  return shapes;
}

// Walls only. This is the first half of a rebuild, so it must leave the
// sections alone — they are what the walls are about to be rebuilt from.
async function deleteWalls(messageId) {
  const ids = canvas.scene.walls
    .filter((w) => w.getFlag(MOD, "castId") === messageId)
    .map((w) => w.id);
  if (ids.length) await canvas.scene.deleteEmbeddedDocuments("Wall", ids);
  return ids.length;
}

async function deleteTiles(messageId) {
  const ids = canvas.scene.tiles
    .filter((t) => t.getFlag(MOD, "castId") === messageId)
    .map((t) => t.id);
  if (ids.length) await canvas.scene.deleteEmbeddedDocuments("Tile", ids);
  return ids.length;
}

// The option tells the deleteToken handler to stand down: a wholesale
// demolition removes the walls and tiles itself, and per-section cascades on
// top of it would be deleting documents that are already gone.
async function deleteTokens(messageId) {
  const ids = canvas.scene.tokens
    .filter((t) => t.getFlag(MOD, "castId") === messageId)
    .map((t) => t.id);
  if (ids.length) {
    await canvas.scene.deleteEmbeddedDocuments("Token", ids, { [`${MOD}Demolish`]: true });
  }
  return ids.length;
}

async function deleteSections(messageId) {
  const ids = collectRegions(messageId).map((r) => r.id);
  if (ids.length) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
  return ids.length;
}

// Rubble regions are ours, not PF2e's, so they are found by our own flag.
// Kept apart from deleteSections deliberately: committing a draft clears the
// draft, and must not sweep away rubble from sections destroyed earlier.
async function deleteRubbleRegions(messageId) {
  const ids = canvas.scene.regions
    .filter((r) => r.getFlag(MOD, "rubble") && r.getFlag(MOD, "castId") === messageId)
    .map((r) => r.id);
  if (ids.length) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
  return ids.length;
}

// Not part of demolishing: the actor goes by itself with its last token. Kept
// for the API, to clear an actor by hand.
async function deleteSectionActor(messageId) {
  const actor = game.actors.find((a) => a.getFlag(MOD, "castId") === messageId);
  if (!actor) return 0;
  await actor.delete();
  return 1;
}

// The spell is over: the stone, what it blocked and the draft all go away;
// the throwaway actor follows its last token (lib/spell-actors.js).
//
// Walls go first, so a failure halfway through cannot leave invisible walls
// standing with nothing on the map to explain them.
async function demolish(messageId) {
  const walls = await deleteWalls(messageId);
  const tiles = await deleteTiles(messageId);
  const tokens = await deleteTokens(messageId);
  await deleteRubbleRegions(messageId);
  const sections = await deleteSections(messageId);
  return { walls, tiles, tokens, sections };
}

/* -------------------------------------------- */
/*  Destroying one section                      */
/* -------------------------------------------- */

// A section is one wall, one tile and one token sharing a segmentId. This
// removes all three by that id, whichever of them triggered the destruction.
//
// Deliberately not a cascade. Relying on "delete the token and let its own
// hook clean up the rest" makes the outcome depend on hook ordering and on
// the delete actually going through; doing the whole job in one place means
// a section cannot end up half destroyed.
//
// Everything is looked up rather than passed in, so calling it twice on the
// same section is harmless — the second call simply finds nothing.
async function destroySegment(scene, segmentId, { includeToken = true } = {}) {
  const match = (d) => d.getFlag(MOD, "segmentId") === segmentId;

  const walls = scene.walls.filter(match);
  const tiles = scene.tiles.filter(match);
  const tokens = includeToken ? scene.tokens.filter(match) : [];

  // Where the wall stood has to be read before it is deleted — that is what
  // the rubble is laid along. Nothing found means the section is already
  // gone, and no rubble is added a second time.
  const wall = walls[0];
  const castId = wall?.getFlag(MOD, "castId") ?? tiles[0]?.getFlag(MOD, "castId");
  const axis = wall ? axisOf(wall) : null;
  const line = axis
    ? { a: { x: axis[0], y: axis[1] }, b: { x: axis[2], y: axis[3] } }
    : null;

  if (walls.length) await scene.deleteEmbeddedDocuments("Wall", walls.map((d) => d.id));
  if (tiles.length) await scene.deleteEmbeddedDocuments("Tile", tiles.map((d) => d.id));
  if (tokens.length) {
    await scene.deleteEmbeddedDocuments("Token", tokens.map((d) => d.id),
      { [`${MOD}Demolish`]: true });
  }

  if (line) {
    playSound(COLLAPSE_SOUND, { volume: COLLAPSE_VOLUME });
    await createRubble(scene, line.a, line.b, castId);
  }
}

// The two squares that shared the wall as an edge, as an explicit polygon.
// Given as points rather than a rectangle shape so that there is no question
// of whether x/y means a corner or a centre, and so that a wall at any angle
// works without a special case.
function rubbleFootprint(a, b) {
  const size = canvas.grid.size;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;

  // One square's worth of the wall's normal, pointing into each square.
  const nx = (-dy / length) * size;
  const ny = (dx / length) * size;

  return [
    a.x + nx, a.y + ny,
    b.x + nx, b.y + ny,
    b.x - nx, b.y - ny,
    a.x - nx, a.y - ny
  ];
}

// A destroyed section leaves a pile of rubble across both squares and makes
// them difficult terrain. Two documents, both tagged as rubble so that
// demolishing the spell can find them and rebuilding the draft cannot.
async function createRubble(scene, a, b, castId) {
  const flags = { [MOD]: { castId, rubble: true } };
  const size = canvas.grid.size;
  const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const along = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;

  await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: RUBBLE_TEXTURE },
    width: size * 2,
    height: size,
    x: centre.x,
    y: centre.y,
    // Turned across the wall, so the long side spans both squares.
    rotation: along + 90,
    locked: true,
    flags
  }]);

  await scene.createEmbeddedDocuments("Region", [{
    name: "Rubble",
    shapes: [{ type: "polygon", points: rubbleFootprint(a, b), hole: false }],
    behaviors: RUBBLE_BEHAVIOURS,
    color: "#8a7f6a",
    visibility: 0,
    flags
  }]);
}

// Deleting the token by hand is a legitimate way to knock a hole in the wall,
// so it cascades exactly like being reduced to zero hit points.
//
// Guarded to one client: the hook fires everywhere, and every GM present
// would otherwise try to delete the same documents.
function onSectionTokenDeleted(token, options) {
  if (options?.[`${MOD}Demolish`]) return;
  if (game.user !== game.users.activeGM) return;

  const segmentId = token.getFlag(MOD, "segmentId");
  if (!segmentId) return;

  // The token is already gone; only its wall and tile are left to clear.
  destroySegment(token.parent, segmentId, { includeToken: false })
    .catch((err) => ui.notifications.error(`Wall of Stone: ${err.message}`));
}

// A section reduced to zero hit points is destroyed: the token goes, and the
// handler above then takes its wall and tile down with it.
//
// Hit points of an unlinked token live in its own delta, so damage arrives
// here as an update to the synthetic actor rather than to the one in the
// sidebar — hence the isToken check.
function onSectionDamaged(actor, changes) {
  if (game.user !== game.users.activeGM) return;
  if (!actor.isToken) return;

  const token = actor.token;
  const segmentId = token?.getFlag(MOD, "segmentId");
  if (!segmentId) return;

  if (foundry.utils.getProperty(changes, "system.attributes.hp") === undefined) return;
  if ((actor.system?.attributes?.hp?.value ?? 1) > 0) return;

  destroySegment(token.parent, segmentId)
    .catch((err) => ui.notifications.error(`Wall of Stone: ${err.message}`));
}

/* -------------------------------------------- */
/*  The throwaway actor                         */
/* -------------------------------------------- */

function castRank(messageId) {
  return collectRegions(messageId)[0]?.flags?.pf2e?.origin?.castRank ?? 5;
}

function sectionHitPoints(rank) {
  return BASE_HP + HP_PER_HEIGHTENING * Math.floor((rank - 5) / 2);
}

// One actor per cast, with every section's token unlinked to it: each section
// then takes damage on its own while they all share one stat block.
//
// Type "hazard" because PF2e already gives it exactly the fields a wall needs
// — armour class, hardness and hit points — with nothing to invent.
//
// Reused across rebuilds rather than recreated. The tokens are replaced
// anyway, so their damage resets, but the actor keeps its identity and the
// sidebar does not churn.
async function ensureSectionActor(messageId) {
  const existing = game.actors.find((a) => a.getFlag(MOD, "castId") === messageId);
  if (existing) return existing;

  const rank = castRank(messageId);
  const hp = sectionHitPoints(rank);

  return CONFIG.Actor.documentClass.create({
    name: `Wall of Stone (rank ${rank})`,
    type: "hazard",
    img: TILE_TEXTURE,
    folder: (await spellActorFolder())?.id ?? null,
    system: {
      attributes: {
        ac: { value: SECTION_AC },
        hardness: SECTION_HARDNESS,
        hp: { value: hp, max: hp },
        immunities: SECTION_IMMUNITIES
      },
      saves: SECTION_SAVES
    },
    prototypeToken: { actorLink: false },
    flags: { [MOD]: { castId: messageId } }
  });
}

// Two endpoints in a fixed order, so the same edge yields the same key
// whichever way round it was drawn.
function edgeKey(a, b) {
  return (a.x < b.x || (a.x === b.x && a.y <= b.y))
    ? `${a.x},${a.y},${b.x},${b.y}`
    : `${b.x},${b.y},${a.x},${a.y}`;
}

// The grid edge a section's walls stand on, as [ax, ay, bx, by]. Kept in the
// walls' flags, since none of the four walls lies on the edge itself. A wall
// built before the rectangles came in is a single wall on the edge, and its
// own coordinates are the axis.
function axisOf(wall) {
  return wall.getFlag(MOD, "axis") ?? wall.c;
}

// The four walls shutting a section in: a rectangle STONE_THICKNESS of a
// square thick, centred on the edge from a to b. Worked from the edge's own
// direction, so a wall at any angle is boxed the same way.
function stoneOutline(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const half = canvas.grid.size * STONE_THICKNESS / 2;
  const nx = -(b.y - a.y) / length * half;
  const ny = (b.x - a.x) / length * half;
  const corners = [
    [a.x + nx, a.y + ny], [b.x + nx, b.y + ny],
    [b.x - nx, b.y - ny], [a.x - nx, a.y - ny]
  ].map(([x, y]) => [Math.round(x), Math.round(y)]);
  return corners.map((p, i) => [...p, ...corners[(i + 1) % 4]]);
}

// Terrain walls: limited for sight, light and sound, normal for movement. A
// limited wall stops only what has already passed through another one. From
// outside, a line of sight into the stone crosses one wall, so the inside is
// in view — the section's token can be seen and targeted — while one to the
// far side crosses two and is stopped. Nothing walks through any of them.
function stoneWall(c, flags) {
  const { LIMITED } = CONST.WALL_SENSE_TYPES;
  return {
    c,
    sight: LIMITED, light: LIMITED, sound: LIMITED,
    move: CONST.WALL_MOVEMENT_TYPES.NORMAL,
    flags: { ...flags, ...wallHeight(0, HEIGHT_FEET) }
  };
}

// Commits the draft: every section standing right now becomes a rectangle of
// walls, a tile and a token, and the draft is then cleared.
//
// It adds rather than rebuilds. The draft does not survive the commit — the
// grey lines would sit on top of the finished stone — so there is nothing to
// rebuild from on a second press. Leaving the standing walls alone is what
// makes the button safe to press again after the player has added a few more
// sections: the new ones join the wall instead of replacing it.
//
// Sections already up therefore seed both the duplicate check and the
// budget, or a second pass would stack a second wall on an edge that already
// has one and walk straight past 120 feet. A section is four walls, so they
// are counted by section, not by wall.
//
// Walls, tile and token are built in the same pass so that the geometry, the
// deduplication and the budget are applied to all of them exactly once.
async function build(messageId) {
  const sections = collectSections(messageId);
  if (!sections.length) return { created: 0, overflow: 0, standing: 0 };

  const actor = await ensureSectionActor(messageId);

  const standing = new Map();
  for (const w of canvas.scene.walls) {
    if (w.getFlag(MOD, "castId") === messageId) standing.set(w.getFlag(MOD, "segmentId"), axisOf(w));
  }
  const seen = new Set([...standing.values()].map(([ax, ay, bx, by]) =>
    edgeKey({ x: ax, y: ay }, { x: bx, y: by })));

  const walls = [];
  const tiles = [];
  const tokens = [];
  let added = 0;
  let overflow = 0;
  let limit = Infinity;

  for (const shape of sections) {
    const { a, b } = lineEndpoints(shape);

    // A section with no length: nothing to build.
    if (a.x === b.x && a.y === b.y) continue;

    // Two sections on the same edge — whether both in this draft or one of
    // them already built — would stack two identical walls, impossible to
    // tell apart afterwards. Deduplication happens before the limit is
    // applied: a section placed on top of another is a slip of the mouse, not
    // five feet of the spell's budget.
    const key = edgeKey(a, b);
    if (seen.has(key)) continue;
    seen.add(key);

    // Section length is only knowable from a section, so the limit is worked
    // out from the first real one. The placement run already stops at this
    // number; this is the backstop for sections committed across several
    // passes, which is why what is already standing counts towards it.
    if (limit === Infinity) limit = sectionBudget(shape);

    if (standing.size + added >= limit) {
      overflow++;
      continue;
    }
    added++;

    // The walls, the tile and the token of one section share an id, which is
    // what lets the section be destroyed as a unit later; the edge it stands
    // on goes with them.
    const flags = {
      [MOD]: { castId: messageId, segmentId: foundry.utils.randomID(), axis: [a.x, a.y, b.x, b.y] }
    };

    walls.push(...stoneOutline(a, b).map((c) => stoneWall(c, flags)));

    // The art is a 1×1 asset and is never stretched: it always covers exactly
    // one grid square, whatever the section length is.
    //
    // A tile's x/y is its anchor, and the anchor sits in the middle by
    // default, so the wall's midpoint goes in directly. Subtracting half a
    // square — as one would for a top-left corner — puts the stone half a
    // square up and to the left of its wall.
    const size = canvas.grid.size;

    const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

    tiles.push({
      texture: { src: TILE_TEXTURE },
      width: size * TILE_OVERLAP,
      height: size,
      x: centre.x,
      y: centre.y,
      rotation: shape.rotation ?? 0,
      locked: true,
      flags
    });

    // One square, centred on the wall like its tile. Unlinked, so this token's
    // hit points are its own. The bar is never drawn: how worn a section is
    // shows on its actor sheet, not as a strip floating over the stone.
    //
    // The picture is the tile's job. A token always references some texture,
    // so rather than leaving the field empty and getting a placeholder, the
    // sprite is turned off with alpha. The token stays clickable either way —
    // its hit area comes from its bounds, not from what is drawn — so a click
    // on the stone still selects and targets the section underneath.
    tokens.push({
      name: actor.name,
      actorId: actor.id,
      actorLink: false,
      texture: { src: TILE_TEXTURE },
      alpha: 0,
      width: 1,
      height: 1,
      x: centre.x - size / 2,
      y: centre.y - size / 2,
      rotation: shape.rotation ?? 0,
      lockRotation: false,
      // Everyone at the table sees how much a section has left when hovering
      // it, as with every wall the module raises.
      displayBars: CONST.TOKEN_DISPLAY_MODES.HOVER,
      bar1: { attribute: "attributes.hp" },
      displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
      disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
      flags
    });
  }

  if (walls.length) await canvas.scene.createEmbeddedDocuments("Wall", walls);
  if (tiles.length) await canvas.scene.createEmbeddedDocuments("Tile", tiles);
  if (tokens.length) await canvas.scene.createEmbeddedDocuments("Token", tokens);

  // The draft has served its purpose and would otherwise sit as grey lines on
  // top of the finished stone.
  await deleteSections(messageId);

  return { created: added, overflow, standing: standing.size };
}

/* -------------------------------------------- */
/*  Chat card buttons                           */
/* -------------------------------------------- */

// Delegated on the document rather than hooked on chat message rendering,
// because the name of that hook changed in v13 and is not worth depending on.
// Plain bubbling phase: nothing competes for this click.
function onWallButtonClick(event) {
  const button = event.target?.closest?.("a.rc-wall");
  if (!button) return;
  event.preventDefault();

  // Only the GM is given the buttons (lib/cast-card.js), but the markup can
  // still be made by hand, so the check is made here too.
  if (!game.user.isGM) {
    ui.notifications.warn("Стены Wall of Stone строит GM.");
    return;
  }

  // The button learns its cast from the card it is drawn in. A spell copied
  // from the compendium while the buttons were in its description shows them
  // on its sheet too, where there is no card and nothing to do.
  const messageId = button.closest("[data-message-id]")?.dataset.messageId;
  if (!messageId) {
    ui.notifications.warn("Кнопка вне чат-карточки — каст не определить.");
    return;
  }

  const job = button.dataset.action === "demolish"
    ? demolish(messageId).then(({ walls, tiles, tokens, sections }) =>
        `Снесено: стен ${walls}, тайлов ${tiles}, токенов ${tokens}, секций ${sections}.`)
    : build(messageId).then(({ created, overflow, standing }) => {
        if (!created && !overflow) return "Черновик пуст — строить нечего.";
        const parts = [`Построено секций: ${created}`];
        if (standing) parts.push(`уже стояло ${standing}`);
        if (overflow) parts.push(`сверх бюджета отброшено: ${overflow}`);
        return `${parts.join("; ")}.`;
      });

  job
    .then((text) => ui.notifications.info(text))
    .catch((err) => ui.notifications.error(`Wall of Stone: ${err.message}`));
}
