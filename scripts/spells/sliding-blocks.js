// Sliding Blocks (PF2e, rank 4, Rage of Elements).
//
// The player places up to six one-square blocks from the @Template link in
// the spell's description, and each placed square becomes a block straight
// away: a token that carries the picture and the block's Hit Points, with
// eight walls attached to it that follow wherever the token is dragged.
// Moving blocks as the spell is sustained is simply dragging them. A block
// reduced to 0 Hit Points, or whose token is deleted, is gone together with
// its walls.
//
// The first block of a cast gives the caster the spell's effect for its ten
// minutes, which the blocks last exactly as long as (lib/spell-duration.js):
// when the effect ends — run out, removed by hand, or let lapse in PF2e Auto
// Action Tracker — the cast's blocks go, silently; when its last block is
// destroyed, the effect goes with it. The GM's button on the card ends the
// spell the same way.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { attach } from "../lib/attach.js";
import { gmCastButtons } from "../lib/cast-card.js";
import { playSound } from "../lib/effects.js";
import { handlePlacement, placedCell, squarePlacement, squareTemplate } from "../lib/region-placement.js";
import { spellActorFolder, spellActorOwnership } from "../lib/spell-actors.js";
import { registerSpellDuration, SPELL_ENDING } from "../lib/spell-duration.js";

const SLUG = "origin:item:slug:sliding-blocks";
const NAME = "Sliding Blocks";
const ICON = "systems/pf2e/icons/spells/hologram-cube.webp";
const BLOCK_COLOR = "#8a7a5c";
const DURATION_MINUTES = 10;

// Levitation needs walls with a height, which core v14 does not have. With
// the Wall Height module the block's walls span exactly the block's own
// height and rise with its token; without it they stand at every elevation,
// and a raised block still stops everything beneath it.
const WALL_HEIGHT = "wall-height";

function wallHeightActive() {
  return game.modules.get(WALL_HEIGHT)?.active ?? false;
}

// Up to six 5-foot cubes per casting. Each has AC 10, Hardness 10 and 40 Hit
// Points; heightening by two ranks adds 10, so only whole steps of two count.
const MAX_BLOCKS = 6;
const BASE_RANK = 4;
const BLOCK_AC = 10;
const BLOCK_HARDNESS = 10;
const BASE_HP = 40;
const HP_PER_HEIGHTENING = 10;

// A block has no saving throws in the rules, but a spell attack turned
// against a DC other than AC — against Reflex or Fortitude by a Shadow
// Signet — finds no target to hit without one. Each is given at +0, a DC of
// 10, as its AC.
const BLOCK_SAVES = { fortitude: { value: 0 }, reflex: { value: 0 }, will: { value: 0 } };

let duration = null;

export function registerSlidingBlocks() {
  duration = registerSpellDuration({
    name: NAME,
    castFlag: "blocksCast",
    documentName: "Token",
    castOf: (token) => (token.getFlag(MOD, "slidingBlock") ? token.flags[MOD] : null)
  });
  document.addEventListener("click", onButtonClick);
  gmCastButtons("sliding-blocks", { className: "rc-blocks", buttons: { clear: "Remove Blocks" } });
  handlePlacement(SLUG, {
    shape: (data) => squareTemplate(data, { color: BLOCK_COLOR }),
    limit: (data) => Math.max(0,
      MAX_BLOCKS - collectBlocks(canvas.scene, data.flags?.pf2e?.messageId).length),
    options: squarePlacement
  });
  Hooks.on("createRegion", onBlockPlaced);
  Hooks.on("updateActor", onBlockDamaged);
  Hooks.on("deleteToken", onBlockDeleted);
  return { collectBlocks, clear };
}

/* -------------------------------------------- */
/*  Placement                                   */
/* -------------------------------------------- */

// A player cannot create tokens or walls, so the template they placed is only
// a request. The GM's client receives every region creation anyway and does
// the building, which is why only the active GM acts here.
//
// The template is removed whatever happens: it was a marker, and leaving it
// would put a coloured square under a block that is already there.
//
// Blocks are built one at a time. The player places squares in a run, faster
// than a block is built, and two built at once would each make the cast's
// actor and the caster's effect, and both count the blocks before either is
// there.
let building = Promise.resolve();

function onBlockPlaced(region) {
  if (game.user !== game.users.activeGM) return;
  if (!(region.flags?.pf2e?.origin?.rollOptions ?? []).includes(SLUG)) return;
  building = building.then(() => buildBlock(region));
}

async function buildBlock(region) {
  const origin = region.flags.pf2e.origin;
  const scene = region.parent;
  const messageId = region.flags.pf2e.messageId;

  try {
    if (!messageId) {
      ui.notifications.warn("Sliding Blocks: ставьте блоки из карточки каста в чате.");
      return;
    }
    if (collectBlocks(scene, messageId).length >= MAX_BLOCKS) {
      ui.notifications.warn(`Sliding Blocks: больше ${MAX_BLOCKS} блоков за каст нельзя.`);
      return;
    }
    await createBlock(scene, messageId, placedCell(region), origin);
  } catch (err) {
    report(err);
  } finally {
    await scene.deleteEmbeddedDocuments("Region", [region.id]).catch(report);
  }
}

/* -------------------------------------------- */
/*  The block                                   */
/* -------------------------------------------- */

// The eight walls of a solid block, with the directions confirmed on the
// table. Two sets of four, each walking the square's edges clockwise on
// screen, so the interior lies on the same side of every wall:
//
//   movement  blocks entering only. Nothing walks into the block, while the
//             block itself leaves its own walls freely when it is moved.
//   senses    sight, light and sound, blocked on the way out only. The block
//             is seen from outside; nothing is seen or heard through it.
//
// The dungeon's own walls are two-way and stop the block like anything else.
//
// range, when given, is the block's vertical extent in scene distance units.
// lib/attach.js reads it from the walls and keeps it relative to the token's
// elevation from then on.
function cubeWalls({ x, y, width: w, height: h }, range = null) {
  const edges = [
    [x, y, x + w, y],
    [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h],
    [x, y + h, x, y]
  ];
  const NONE = CONST.WALL_SENSE_TYPES.NONE;
  const NORMAL = CONST.WALL_SENSE_TYPES.NORMAL;
  const height = () => (range ? { flags: { [WALL_HEIGHT]: { ...range } } } : {});

  return edges.flatMap((c) => [
    {
      c,
      move: CONST.WALL_MOVEMENT_TYPES.NORMAL,
      sight: NONE, light: NONE, sound: NONE,
      dir: CONST.WALL_DIRECTIONS.LEFT,
      ...height()
    },
    {
      c,
      move: CONST.WALL_MOVEMENT_TYPES.NONE,
      sight: NORMAL, light: NORMAL, sound: NORMAL,
      dir: CONST.WALL_DIRECTIONS.RIGHT,
      ...height()
    }
  ]);
}

// The token carries the picture itself rather than leaving it to a tile: a
// token's art travels with the drag preview, while anything attached only
// catches up after the drop.
async function createBlock(scene, messageId, centre, origin) {
  const caster = origin?.actor ? await fromUuid(origin.actor) : null;
  const actor = await ensureBlockActor(messageId, origin, caster);
  const size = scene.grid.size;
  const levitates = wallHeightActive();

  // A block is one square tall. Wall Height reads a token's own height from
  // this flag; without it the block would count as a creature of default
  // height when lines of sight are traced against it.
  const heightFlags = levitates
    ? { [WALL_HEIGHT]: { tokenHeight: scene.grid.distance } }
    : {};

  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name: actor.name,
    actorId: actor.id,
    actorLink: false,
    texture: { src: ASSETS.slidingBlocks.cube },
    width: 1,
    height: 1,
    x: centre.x - size / 2,
    y: centre.y - size / 2,
    // Everyone at the table sees how much a block has left when hovering it,
    // as with every wall the module raises.
    displayBars: CONST.TOKEN_DISPLAY_MODES.HOVER,
    bar1: { attribute: "attributes.hp" },
    displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
    disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
    flags: { [MOD]: { castId: messageId, slidingBlock: true, caster: origin?.actor ?? null }, ...heightFlags }
  }]);

  // The walls are laid around where the token actually landed, read back
  // from the document, so they hug it even if its x/y were taken to mean
  // something other than the corner. Vertically they run from the token's
  // elevation to one square above it.
  const c = token.getCenterPoint();
  const range = levitates
    ? { bottom: c.elevation, top: c.elevation + scene.grid.distance }
    : null;
  await attach(token, {
    walls: cubeWalls({ x: c.x - size / 2, y: c.y - size / 2, width: size, height: size }, range)
  });

  // The spell's origin on the effect is what PF2e Auto Action Tracker looks
  // for when the spell is let lapse: it deletes the effect, and the blocks go
  // with it.
  await duration.startEffect(caster, messageId, {
    name: `Spell Effect: ${NAME}`,
    img: ICON,
    slug: "spell-effect-sliding-blocks",
    rank: origin?.castRank ?? BASE_RANK,
    duration: { value: DURATION_MINUTES, unit: "minutes" },
    origin: origin?.uuid ?? null
  });
}

function blockHitPoints(rank) {
  return BASE_HP + HP_PER_HEIGHTENING * Math.floor((rank - BASE_RANK) / 2);
}

// One actor per casting; every block's token is unlinked to it, so each block
// takes damage on its own while all six share one stat block.
//
// Owned by whoever owns the caster. Unlinked tokens take their ownership from
// the actor, and without it the player could not drag the blocks they
// conjured.
async function ensureBlockActor(messageId, origin, caster) {
  const existing = game.actors.find((a) =>
    a.getFlag(MOD, "castId") === messageId && a.getFlag(MOD, "slidingBlocks"));
  if (existing) return existing;

  const rank = origin?.castRank ?? BASE_RANK;
  const hp = blockHitPoints(rank);

  return CONFIG.Actor.documentClass.create({
    name: `Sliding Block (rank ${rank})`,
    type: "hazard",
    img: ASSETS.slidingBlocks.cube,
    folder: (await spellActorFolder())?.id ?? null,
    ownership: spellActorOwnership(caster),
    system: {
      attributes: {
        ac: { value: BLOCK_AC },
        hardness: BLOCK_HARDNESS,
        hp: { value: hp, max: hp }
      },
      saves: BLOCK_SAVES
    },
    prototypeToken: { actorLink: false },
    flags: { [MOD]: { castId: messageId, slidingBlocks: true } }
  });
}

function collectBlocks(scene, messageId) {
  if (!scene || !messageId) return [];
  return scene.tokens.filter((t) =>
    t.getFlag(MOD, "slidingBlock") && t.getFlag(MOD, "castId") === messageId);
}

/* -------------------------------------------- */
/*  Destruction and clean-up                    */
/* -------------------------------------------- */

// A block at 0 Hit Points is destroyed. Only its token is deleted here: the
// walls are attached to it, and lib/attach.js takes them away when it goes.
//
// Hit points of an unlinked token live in its own delta, so damage arrives as
// an update to the synthetic actor rather than the one in the sidebar.
function onBlockDamaged(actor, changes) {
  if (game.user !== game.users.activeGM) return;
  if (!actor.isToken) return;

  const token = actor.token;
  if (!token?.getFlag(MOD, "slidingBlock")) return;
  if (foundry.utils.getProperty(changes, "system.attributes.hp") === undefined) return;
  if ((actor.system?.attributes?.hp?.value ?? 1) > 0) return;

  token.parent.deleteEmbeddedDocuments("Token", [token.id]).catch(report);
}

// A block whose token goes is a block destroyed, whether it was worn down to
// 0 Hit Points or deleted by hand, so the sound is tied to the deletion
// rather than to the damage. The blocks the spell takes away as it ends go
// silently. The walls are not this handler's business: lib/attach.js takes
// them away on the same event.
//
// The document keeps its data after deletion, so its flags can still be
// read here.
function onBlockDeleted(token, options) {
  if (options?.[SPELL_ENDING]) return;
  if (game.user !== game.users.activeGM) return;
  if (!token.getFlag(MOD, "slidingBlock")) return;
  playSound(ASSETS.slidingBlocks.destroy);
}

// The spell is over: every block of the casting, the caster's effect, and any
// template still lying about. Walls go with their tokens through
// lib/attach.js, and the throwaway actor follows its last token through
// lib/spell-actors.js.
async function clear(scene, messageId) {
  const count = duration.placed(messageId).length;
  await duration.endSpell(messageId);

  const drafts = scene.regions
    .filter((r) => r.flags?.pf2e?.messageId === messageId &&
      (r.flags?.pf2e?.origin?.rollOptions ?? []).includes(SLUG))
    .map((r) => r.id);
  if (drafts.length) await scene.deleteEmbeddedDocuments("Region", drafts);

  return count;
}

/* -------------------------------------------- */
/*  Chat card button                            */
/* -------------------------------------------- */

function onButtonClick(event) {
  const button = event.target?.closest?.("a.rc-blocks");
  if (!button) return;
  event.preventDefault();

  if (!game.user.isGM) {
    ui.notifications.warn("Блоки Sliding Blocks убирает GM.");
    return;
  }

  // The button learns its casting from the card it is drawn in. A spell
  // copied from the compendium while the button was in its description shows
  // it on its sheet too, where there is no card and nothing to do.
  const messageId = button.closest("[data-message-id]")?.dataset.messageId;
  if (!messageId) {
    ui.notifications.warn("Кнопка вне чат-карточки — каст не определить.");
    return;
  }

  if (button.dataset.action !== "clear") return;
  clear(canvas.scene, messageId)
    .then((count) => ui.notifications.info(`Убрано блоков: ${count}.`))
    .catch(report);
}

function report(err) {
  console.error(`${MOD} | sliding-blocks`, err);
  ui.notifications.error(`Sliding Blocks: ${err.message}`);
}
