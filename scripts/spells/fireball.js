// Fireball (PF2e, rank 3).
//
// The spell's rules are untouched; this is its animation, played by the
// module rather than Automated Animations so that it can grow with the rank
// the spell is cast at. A bead of fire flies from the caster to the centre of
// the burst and explodes there.
//
// Placing the burst template only marks where. The fireball goes off when its
// damage is rolled from the spell's card, once Dice So Nice's dice have
// landed (lib/damage-burst.js), so the table sees the dice, then the blast,
// then rolls its saves. Only the active GM sets it off, and every client plays
// it for itself, on the timeline all of them share (lib/timeline.js), so that
// the fire keeps to its sound whoever lags.
//
// The fireball is drawn in eight steps, one for each rank from 3 to 10, each
// a step up from the one before: the fire runs from orange to a blinding
// white ball of plasma edged in violet, and grows in size, length, loudness,
// glow, shake and the flash of light it throws over the scene; from the
// fifth step on it leaves its mark — glowing cracks, then a shockwave, then
// the fireball blazing on, then red-hot ground. Everyone's view shakes,
// except users marked noShake.
//
// Which step is played is set by the damage rolled, not by the rank cast:
// the fireball looks like the rank whose average damage the roll is nearest.
// A lucky roll looks bigger than its rank and a poor one smaller, about as
// often each way, and whatever adds to the damage beyond the rank shows too.
//
// The fireball is drawn to the size of the burst it is placed as, so another
// spell's blast of fire can be played as one (playFireball, rankForDamage):
// Ember Doppelgänger's is.
//
// The spell itself needs no edit: PF2e already puts a template button on its
// chat card. Any Automated Animations autorec entry for Fireball has to go,
// or both animations play.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { registerDamageBurst } from "../lib/damage-burst.js";
import { cssColour, dazzle, fadingLight, lightAt, preloadSounds, shake } from "../lib/effects.js";
import { feetBetween, nearest, rangedTemplate } from "../lib/jb2a-ranged.js";
import { playTimeline, registerTimeline } from "../lib/timeline.js";

const ID = "fireball";
const SLUG = "origin:item:slug:fireball";
const BASE_RANK = 3;

// The Fireball beam and the Fire Bolt are JB2A's ranged files, laid out as
// lib/jb2a-ranged.js describes. As drawn the bolt is thin and hard to see, so
// it is drawn twice as thick.
const BEAM_THICKNESS = 2;
const BEAM_TEMPLATE = rangedTemplate(BEAM_THICKNESS);

// The bead and the bolt glow at every rank, so they read even where the
// rank's fire has no glow of its own; a rank with one lends it.
const BEAM_GLOW = { distance: 10, outerStrength: 3 };

// The bead is the start of the Fireball beam file: a ball of fire growing at
// the caster's hand for two seconds before the file's own streak, which
// crosses the whole path in a frame and is no flight to watch. The bead is
// shown, silently, for the last BEAD_SHOWN_MS before that streak — the file
// is cut at BEAD_END_MS, just ahead of it, measured frame by frame on the
// 5-foot and 90-foot files, whose first two seconds match frame for frame.
const BEAD_SHOWN_MS = 400;
const BEAD_END_MS = 2030;

// Then the bolt: JB2A's Fire Bolt, which flies the path. It is launched with
// the whoosh in the sound and played slowed so that it lands on the bang —
// the whole whoosh is its flight, and the blast blossoms where it lands. Its
// arrival in each file, measured frame by frame (30 fps): the head reaches
// the end of the path at arriveMs. The file goes on with a small blast of
// its own there, which the fireball's replaces, so it fades as it lands.
const BOLTS = [
  { feet: 5, arriveMs: 170 },
  { feet: 15, arriveMs: 320 },
  { feet: 30, arriveMs: 570 },
  { feet: 60, arriveMs: 700 },
  { feet: 90, arriveMs: 830 }
];
const BOLT_FADE_MS = 80;

// The light rides on the bolt: a small glow at the caster's hand while the
// bead grows, carried along the path with the bolt's head, glowing where it
// lands, and flaring to the full flash at the bang. The bolt starts slow and
// gathers speed; BOLT_PATH is where its head is — as a share of the path —
// at a quarter, a half and three quarters of its flight, measured on the
// files, so the light keeps pace with it. BEAD_LIGHT is the small glow's
// bright and dim radius, in feet — wide enough that the light it throws
// still reaches the bolt between one redraw of it and the next.
const BOLT_PATH = [[0.25, 0.13], [0.5, 0.37], [0.75, 0.67]];
const BEAD_LIGHT = { bright: 10, dim: 20 };

// Fire gives its own light, so the bead, the bolt, the blast and the
// shockwave are drawn above the scene's lighting: on a dark map they show
// whether or not a light falls on them. What lies on the ground — cracks,
// red-hot earth, the blazing ball left behind under the tokens — stays in
// the scene's light, which the flash supplies.

// The explosion file, measured frame by frame (24 fps, 4 s): a spark at the
// centre for two frames, then the fireball bursts out at 0.08 s and fills its
// frame by 0.2 s. It burns white to about 1 s, cools to embers by 2 s, and
// the smoke left behind is gone by 3.1 s; the rest of the file is empty.
//
// The burst-out is what has to land on the bang, so the explosion starts
// that much ahead of it — its opening spark then shows as the bead arrives.
// What the fire leaves behind comes in as it cools, before it is gone, so
// the fire never goes out and lights again.
const EXPLOSION_POP_MS = 80;
const EXPLOSION_COOLING_MS = 1500;
const EXPLOSION_GONE_MS = 3100;

// The fireball itself fills only this much of its frame across; the rest is
// glow, sparks and transparent margin. Sizes are worked out from the fire,
// not the frame, so that "covers the burst" means the flames reach its edge.
// The blazing ball left behind at the top ranks measures the same, and is
// drawn at the same size.
const EXPLOSION_DISC = 0.75;

// A blast cut short fades out over this long instead of vanishing.
const BLAST_FADE_MS = 400;

// Where a rank dazzles, the blast waits for it: the strike is a white flash,
// and the fireball comes out of it as the flash starts to clear — after its
// hold and this much of its fade, by when there is a picture to see it in.
// Under a full white-out it would be spent before anyone saw it.
const DAZZLE_REVEAL = 0.15;

// The fireball left blazing at the top ranks comes in over AFTERGLOW_IN_MS,
// then for the rest of its time spreads out to AFTERGLOW_SPREAD times its
// size while it thins away to nothing, as fire burning itself out over a
// widening patch rather than a ball switched off.
const AFTERGLOW_IN_MS = 600;
const AFTERGLOW_SPREAD = 1.6;

// The shockwave file (30 fps, 2.4 s): a bright point at the centre whose ring
// sweeps out to 95% of the frame by 0.75 s and is gone by 1.1 s. It starts
// with the bang.
const RING_REACH = 0.95;
const RING_GONE_MS = 1100;

// The ground files are loops with no start or end of their own, so they fade
// in and out: in as the fire above them starts to cool, out a while after it
// is gone. reach is how much of its frame each picture spans, measured on the
// files. They keep the colours they are drawn in: the ground burns cooler
// than the fireball, whatever colour that is.
const GROUND = {
  cracksCompact: { src: ASSETS.fireball.cracksCompact, reach: 0.6 },
  cracksWide: { src: ASSETS.fireball.cracksWide, reach: 0.76 },
  cracksDense: { src: ASSETS.fireball.cracksDense, reach: 0.9 },
  scorched: { src: ASSETS.fireball.scorched, reach: 0.97 }
};
const GROUND_FADE_IN_MS = 800;
const GROUND_FADE_OUT_MS = 1500;

// The flash is a real light, placed by the active GM and taken away again, so
// that the scene itself lights up around the blast — in a dark scene it shows
// whatever it lights, and what it shows is explored. A new light takes a trip
// to the server to appear, so it is put up a moment ahead of the strike.
//
// It lasts as long as the fire does and follows it down smoothly, each client
// easing its own copy of the light (see fadingLight): full size at the strike,
// smaller as the blast cools, and once only the ground is left burning,
// smaller again and the orange of embers, down to nothing as the last of
// the ground goes out. Its attenuation is at the top of Foundry's range, so
// bright light melts into dim instead of ending in a visible ring. Lights
// left behind by a flash that never finished — the GM gone in the middle of
// it — are swept away when the GM next loads the scene.
const FLASH_LEAD_MS = 100;
const FLASH_RISE_MS = 120;
const FLASH_ATTENUATION = 1;
const FLASH_COOLING_SCALE = 0.7;
const FLASH_EMBERS_SCALE = 0.45;
const EMBER_COLOUR = 0xff7a30;

// Each sound file holds two events: the launch, a whoosh that swells from
// launchMs, and the bang, whose attack begins at bangMs and peaks within
// 30 ms. Measured on the source; the heavy and huge versions are the source
// slowed to 0.88 and 0.78 of its speed, which moves both events later by the
// same proportion. A sound is played as one piece,
// started a few milliseconds ahead of the whoosh so its attack is not
// clipped. Cast from off the map there is nothing to launch, and it starts
// just ahead of the bang instead.
//
// lengthMs is where the rumble has died away, inside the file. A rank that
// cuts the rumble short fades it over at most SOUND_FADE_MS.
//
// All three are mastered to about the same loudness, as loud as the source
// goes without distortion, so the ranks' volumes compare across them.
const SOUNDS = {
  normal: { src: ASSETS.fireball.sound, launchMs: 120, bangMs: 1140, lengthMs: 8000 },
  heavy: { src: ASSETS.fireball.soundHeavy, launchMs: 136, bangMs: 1295, lengthMs: 8900 },
  huge: { src: ASSETS.fireball.soundHuge, launchMs: 154, bangMs: 1462, lengthMs: 10400 }
};
const SOUND_PREROLL_MS = 10;
const SOUND_FADE_MS = 1500;

// One step per rank, 3 to 10. Chosen at the table from rendered previews of
// the files.
//
// colour: the files are orange; the bead, the blast and the blazing ball are
// recoloured to the rank. tint multiplies every pixel, which is
// what colours the white-hot core at the lower ranks; hue, saturate and
// brightness then go to a ColorMatrix filter, with PIXI's meaning — hue in
// degrees, saturate from -1 (grey) through 0 (unchanged), brightness as a
// multiplier. The top ranks turn the hue around instead of tinting, which
// keeps the core blinding white and moves only the edges and the cooling
// fire, to blue and then violet. glow goes to Sequencer's Glow filter.
//
// blast: cover is how far across the burst the fire reaches, 1 being exactly
// to its edge — short of it at rank 3, past it at the top. rate is playback
// speed: the low ranks rush through the file, the top ones linger. ms cuts
// the blast short with a fade; 0 plays it out.
//
// sound: which file, how loud, and how long the bang runs on before it is
// faded out; rumbleMs 0 lets it run its course. The volumes climb evenly from
// a fifth at rank 3 to full at rank 10. The files are already as loud as they
// go without distortion, so rank 10 is made to stand out by keeping the ranks
// below it quieter rather than by playing it louder.
//
// shake: how hard and for how long, or null for none.
//
// ring: the shockwave. cover is how far across the burst it sweeps, opacity
// how strongly it shows. Its file is blue, and a tint would only darken it,
// so its colour is a hue turn of its own, matched by eye to the rank's fire.
//
// ground: which ground file glows under the fire, how far across the burst
// it reaches, and how long it lingers once the fire above it is out.
//
// afterglowMs: how long the fireball keeps blazing after the blast cools.
//
// flash: a real light at the strike, in the colour of the rank's glow, or
// its own color where the rank has no glow. feet is how far past the edge of
// the burst its bright light reaches; its dim light reaches as far again.
// luminosity and alpha (the light's colour intensity) are Foundry's own. It
// lasts as long as the fire.
//
// dazzle: every screen overexposed at the strike, rising evenly from none at
// rank 3 to the whole screen plain white at rank 10. brightness multiplies
// the whole picture; contrast lifts the darks for it, so that black, which
// no brightness can lighten, goes too — step by step, until at rank 10
// nothing is left of the picture at all. saturate washes the colour out,
// holdMs is how long it stays blinding and fadeMs how long the eyes take to
// recover.
const RANKS = [
  { // 3: orange, cut short.
    colour: { tint: 0xff7e34, hue: -3, saturate: 0.1, brightness: 1.0 },
    blast: { cover: 0.6, rate: 1.3, ms: 1700 },
    sound: { file: "normal", volume: 0.2, rumbleMs: 1500 },
    shake: null,
    ring: null,
    ground: null,
    afterglowMs: 0,
    flash: { feet: 5, color: 0xff8a3a, luminosity: 0.55, alpha: 0.45 },
    dazzle: null
  },
  { // 4: light orange; the first shake and the first dazzle.
    colour: { tint: 0xff9a42, hue: -1, saturate: 0.1, brightness: 1.03 },
    blast: { cover: 0.69, rate: 1.2, ms: 2100 },
    sound: { file: "normal", volume: 0.31, rumbleMs: 2200 },
    shake: { strength: 3, duration: 300 },
    ring: null,
    ground: null,
    afterglowMs: 0,
    flash: { feet: 8, color: 0xff9c48, luminosity: 0.58, alpha: 0.48 },
    dazzle: { brightness: 1.3, holdMs: 60, fadeMs: 400 }
  },
  { // 5: amber; a first glow, and the ground cracks.
    colour: { tint: 0xffb450, saturate: 0.1, brightness: 1.07, glow: { color: 0xffa040, distance: 8, outerStrength: 1.5 } },
    blast: { cover: 0.78, rate: 1.1, ms: 2600 },
    sound: { file: "normal", volume: 0.43, rumbleMs: 3000 },
    shake: { strength: 5, duration: 400 },
    ring: null,
    ground: { file: "cracksCompact", cover: 0.6, lingerMs: 3000 },
    afterglowMs: 0,
    flash: { feet: 10, luminosity: 0.6, alpha: 0.5 },
    dazzle: { brightness: 1.7, saturate: 0.9, holdMs: 70, fadeMs: 600 }
  },
  { // 6: gold, played out in full; a shockwave.
    colour: { tint: 0xffcc62, hue: 2, saturate: 0.05, brightness: 1.12, glow: { color: 0xffc040, distance: 10, outerStrength: 2 } },
    blast: { cover: 0.88, rate: 1.0, ms: 0 },
    sound: { file: "normal", volume: 0.54, rumbleMs: 4000 },
    shake: { strength: 7, duration: 500 },
    ring: { cover: 0.85, opacity: 0.5, colour: { hue: 183, saturate: 0.2, brightness: 1.12 } },
    ground: { file: "cracksWide", cover: 0.8, lingerMs: 3500 },
    afterglowMs: 0,
    flash: { feet: 20, luminosity: 0.65, alpha: 0.55 },
    dazzle: { brightness: 2.2, contrast: 0.95, saturate: 0.85, holdMs: 80, fadeMs: 800 }
  },
  { // 7: pale yellow, and a heavier sound; the fire and the shockwave reach
    // the edge of the burst.
    colour: { tint: 0xffe48c, hue: 4, saturate: -0.1, brightness: 1.2, glow: { color: 0xffe080, distance: 12, outerStrength: 3 } },
    blast: { cover: 0.97, rate: 0.95, ms: 0 },
    sound: { file: "heavy", volume: 0.66, rumbleMs: 5500 },
    shake: { strength: 9, duration: 700 },
    ring: { cover: 1.0, opacity: 0.7, colour: { hue: 188, saturate: -0.3, brightness: 1.2 } },
    ground: { file: "cracksDense", cover: 0.9, lingerMs: 4000 },
    afterglowMs: 0,
    flash: { feet: 30, luminosity: 0.7, alpha: 0.6 },
    dazzle: { brightness: 2.8, contrast: 0.9, saturate: 0.8, holdMs: 100, fadeMs: 1000 }
  },
  { // 8: white-hot, and still blazing after.
    colour: { saturate: -0.7, brightness: 1.3, glow: { color: 0xffffff, distance: 15, outerStrength: 4 } },
    blast: { cover: 1.06, rate: 0.9, ms: 0 },
    sound: { file: "heavy", volume: 0.77, rumbleMs: 0 },
    shake: { strength: 12, duration: 900 },
    ring: { cover: 1.1, opacity: 0.85, colour: { saturate: -0.7, brightness: 1.3 } },
    ground: { file: "cracksDense", cover: 1.0, lingerMs: 5000 },
    afterglowMs: 1500,
    flash: { feet: 45, luminosity: 0.8, alpha: 0.6 },
    dazzle: { brightness: 3.5, contrast: 0.83, saturate: 0.7, holdMs: 120, fadeMs: 1300 }
  },
  { // 9: white, edged in blue, with the deepest sound; the ground under it
    // red-hot, and the fireball blazing on over it once the dazzle clears.
    colour: { tint: 0xffe4c8, hue: 185, saturate: -0.2, brightness: 1.45, glow: { color: 0x9fd8ff, distance: 20, outerStrength: 5 } },
    blast: { cover: 1.16, rate: 0.85, ms: 0 },
    sound: { file: "huge", volume: 0.89, rumbleMs: 7000 },
    shake: { strength: 15, duration: 1200 },
    ring: { cover: 1.3, opacity: 1, colour: { hue: 5, saturate: -0.2, brightness: 1.45 } },
    ground: { file: "scorched", cover: 1.0, lingerMs: 6000 },
    afterglowMs: 2500,
    flash: { feet: 70, luminosity: 0.9, alpha: 0.65 },
    dazzle: { brightness: 4.5, contrast: 0.73, saturate: 0.6, holdMs: 160, fadeMs: 1700 }
  },
  { // 10: blinding white plasma edged in blue-violet, well past the burst,
    // whiting out the screen and lighting up most of the map.
    colour: { hue: 235, saturate: 0.3, brightness: 1.55, glow: { color: 0x8a78ff, distance: 30, outerStrength: 7 } },
    blast: { cover: 1.25, rate: 0.8, ms: 0 },
    sound: { file: "huge", volume: 1.0, rumbleMs: 0 },
    shake: { strength: 20, duration: 1600 },
    ring: { cover: 1.5, opacity: 1, colour: { hue: 30, saturate: 0.3, brightness: 1.55 } },
    ground: { file: "scorched", cover: 1.0, lingerMs: 7000 },
    afterglowMs: 4000,
    flash: { feet: 100, luminosity: 1.0, alpha: 0.7 },
    dazzle: { brightness: 6, contrast: 0, saturate: 0, holdMs: 300, fadeMs: 2500 }
  }
];

// The step to play is taken from the damage rolled; from the rank cast only
// if the roll has no total to read.
export function registerFireball() {
  registerTimeline(ID, layOut);
  registerDamageBurst(SLUG, {
    onPlaced: preloadFireball,
    fire: (shot) => fire({
      ...shot,
      rank: Number.isFinite(shot.damage) ? rankForDamage(shot.damage) : (shot.rank ?? BASE_RANK)
    })
  });
  Hooks.on("canvasReady", sweepFlashes);
  Hooks.once("ready", () => preloadSounds(Object.values(SOUNDS).map((s) => s.src)));
  return { play: playFireball };
}

function stepFor(rank) {
  const index = Math.min(Math.max(rank - BASE_RANK, 0), RANKS.length - 1);
  return RANKS[index];
}

// Fireball deals 6d6 at rank 3 and 2d6 more for every rank above, so a
// rank's average damage is 7 a rank: 21 at rank 3, 28 at 4, and so on up to
// 70 at 10. The damage rolled is matched to the rank whose average it is
// nearest — each step starts halfway between its average and the one below:
// 25, 32, 39, 46, 53, 60 and 67 bring in ranks 4 to 10. Thresholds at the
// averages themselves would put every below-average roll a step down but
// need a whole step above average to go up, and most fireballs would look
// smaller than they are.
function averageDamage(rank) {
  return 3.5 * 2 * rank;
}

export function rankForDamage(damage) {
  let rank = BASE_RANK;
  for (let r = BASE_RANK + 1; r < BASE_RANK + RANKS.length; r++) {
    if (damage >= (averageDamage(r - 1) + averageDamage(r)) / 2) rank = r;
  }
  return rank;
}

// The caster's token on the scene the fireball is on. The damage roll names
// the token it was rolled from; failing that, an unlinked caster's actor
// lives inside its token, and a linked one is found by its id. No token there
// — cast from off the map — means no bead, only the blast.
async function casterToken({ scene, actor: uuid, tokenId }) {
  const named = tokenId && scene.tokens.get(tokenId);
  if (named) return named;

  const actor = uuid ? await fromUuid(uuid) : null;
  if (!actor) return null;
  if (actor.isToken) return actor.token?.parent === scene ? actor.token : null;
  return scene.tokens.find((t) => t.actorId === actor.id) ?? null;
}

// The Fire Bolt file for the distance, with when its bolt lands.
function boltFor(feet) {
  const { src } = nearest(ASSETS.fireball.bolts, feet);
  const { arriveMs } = nearest(BOLTS, feet);
  return { src, arriveMs };
}

// When everything happens, in ms from the start of the show. The bead shows at
// the caster's hand first, in silence; at streakMs the bolt is launched, and
// the sound starts on it with the whoosh. strikeMs is the bang, as long after
// the whoosh as the sound has it, and the bolt lands on it: the screen
// flashes, the light flares and the view shakes. revealMs is when the
// fireball bursts out of the flash, with its shockwave — at the strike itself
// where the rank does not dazzle — and everything the fire leaves follows
// from there: blastMs is when its file starts for that, coolMs when the blast
// starts to cool, fireOutMs when the fire above the ground is out, and endMs
// when the ground is out too. The explosion's speed changes with the rank,
// and its burst-out with it. Cast from off the map there is no flight, and
// the strike comes as soon as the explosion can reach it.
function timesOf(step, launched) {
  const sound = SOUNDS[step.sound.file];
  const { rate, ms } = step.blast;
  const popMs = EXPLOSION_POP_MS / rate;
  const streakMs = BEAD_SHOWN_MS;
  const strikeMs = launched ? streakMs + (sound.bangMs - sound.launchMs) : popMs;
  const revealMs = strikeMs + (step.dazzle ? step.dazzle.holdMs + step.dazzle.fadeMs * DAZZLE_REVEAL : 0);
  const blastMs = revealMs - popMs;
  const blastEndMs = blastMs + (ms || EXPLOSION_GONE_MS / rate);
  const coolMs = blastMs + EXPLOSION_COOLING_MS / rate;
  const afterglowEndMs = step.afterglowMs ? coolMs + step.afterglowMs : 0;
  const fireOutMs = Math.max(blastEndMs, afterglowEndMs);
  const endMs = fireOutMs + (step.ground?.lingerMs ?? 0);
  return { streakMs, strikeMs, revealMs, blastMs, blastEndMs, coolMs, fireOutMs, endMs };
}

// The moments of the rank's light, from the bead to the last of the fire.
// from is the caster's hand, or null when cast from off the map: then there
// is no bead, and the light goes up at the strike already at full.
function lightMoments({ scene, centre, radius, from }, step, { streakMs, strikeMs, coolMs, fireOutMs, endMs }) {
  const { flash } = step;
  const bright = radius / scene.grid.size * scene.grid.distance + flash.feet;
  const dim = bright + flash.feet;
  const colour = flash.color ?? step.colour.glow?.color ?? 0xffffff;

  const bead = (ms, at) =>
    ({ atMs: ms, x: at.x, y: at.y, ...BEAD_LIGHT, color: colour, luminosity: 0.5 });
  const fire = (ms, scale, color = colour, luminosity = flash.luminosity) =>
    ({ atMs: ms, x: centre.x, y: centre.y, bright: bright * scale, dim: dim * scale, color, luminosity });
  const along = (share) =>
    ({ x: from.x + (centre.x - from.x) * share, y: from.y + (centre.y - from.y) * share });
  const flight = (part) => streakMs + (strikeMs - streakMs) * part;
  const moments = from
    ? [bead(0, from), bead(streakMs, from),
      ...BOLT_PATH.map(([part, share]) => bead(flight(part), along(share))),
      bead(strikeMs, centre), fire(strikeMs + FLASH_RISE_MS, 1)]
    : [fire(strikeMs, 1)];
  moments.push(fire(coolMs, FLASH_COOLING_SCALE));
  if (endMs > fireOutMs) {
    moments.push(fire(fireOutMs, FLASH_EMBERS_SCALE, EMBER_COLOUR, 0.5), fire(endMs, 0, EMBER_COLOUR, 0.5));
  } else {
    moments.push(fire(endMs, 0));
  }
  return moments;
}

// The light itself, put up and taken away by the active GM. It carries the id
// of the show, by which every client finds it and moves it along. A GM that
// lags puts it up late, but as it should be by then. Gives up quietly if
// someone deletes the light first.
async function flashLight(show, scene, step, moments) {
  await show.at(moments[0].atMs - FLASH_LEAD_MS);
  const { x, y, bright, dim, color, luminosity } = lightAt(moments, show.now());
  const [light] = await scene.createEmbeddedDocuments("AmbientLight", [{
    x,
    y,
    config: {
      bright,
      dim,
      color: cssColour(color),
      alpha: step.flash.alpha,
      luminosity,
      attenuation: FLASH_ATTENUATION
    },
    flags: { [MOD]: { flash: show.run } }
  }]);
  await show.at(moments.at(-1).atMs);
  if (scene.lights.has(light.id)) await light.delete();
}

// Flash lights left on the scene the active GM has just loaded.
function sweepFlashes() {
  if (game.user !== game.users.activeGM || !canvas.scene) return;
  const stray = canvas.scene.lights.filter((l) => l.getFlag(MOD, "flash")).map((l) => l.id);
  if (stray.length) canvas.scene.deleteEmbeddedDocuments("AmbientLight", stray).catch(report);
}

// Gives an effect a colour. The bead, the blast and the blazing ball all get
// the rank's, so they read as one fire. Keys left out are left out of the
// filter, and change nothing.
function paint(effect, { tint, hue, saturate, brightness, glow }) {
  if (tint !== undefined) effect.tint(tint);
  effect.filter("ColorMatrix", { hue, saturate, brightness });
  if (glow) effect.filter("Glow", glow);
  return effect;
}

// Every client begins loading the fireball's animations the moment its
// template is placed, in the seconds before the damage is rolled and the
// dice land. Sequencer otherwise fetches a file only when it is first played,
// and a bolt that flies for a second was over before its file arrived the
// first time a client saw one. Files already loaded are not fetched again.
export function preloadFireball() {
  const fb = ASSETS.fireball;
  const files = [
    fb.explosion, fb.afterglow, fb.shockwave,
    fb.cracksCompact, fb.cracksWide, fb.cracksDense, fb.scorched,
    ...fb.beams.map((b) => b.src), ...fb.bolts.map((b) => b.src)
  ];
  Promise.resolve(Sequencer.Preloader.preload(files))
    .catch((err) => console.warn(`${MOD} | fireball preload`, err));
}

function fire(shot) {
  playFireball(shot).catch(report);
}

// Plays a fireball for everyone. shot: scene, centre {x, y} and radius in
// pixels — the burst it fills —, rank — the step to play —, and where the
// bolt is launched from: the token from, or else the caster's token, found
// from actor (uuid) and tokenId.
export async function playFireball(shot) {
  const { scene, centre, radius, rank } = shot;
  const caster = shot.from ?? await casterToken(shot);
  const from = caster?.getCenterPoint() ?? null;
  const show = playTimeline(ID, scene, {
    centre: { x: centre.x, y: centre.y },
    radius,
    rank,
    from: from && { x: from.x, y: from.y },
    turns: [Math.random() * 360, Math.random() * 360]
  });
  const step = stepFor(rank);
  await flashLight(show, scene, step, lightMoments({ scene, centre, radius, from }, step, timesOf(step, !!from)));
}

// The parts of a fireball, for lib/timeline.js: what it is played with above.
// turns: which way round the blast and the ground lie, in degrees.
function layOut(shot) {
  const { scene, centre, radius, from, turns, run } = shot;
  const step = stepFor(shot.rank);
  const times = timesOf(step, !!from);
  const { streakMs, strikeMs, revealMs, blastMs, blastEndMs, coolMs, endMs } = times;
  const diameterSquares = (2 * radius) / scene.grid.size;
  const size = diameterSquares * step.blast.cover / EXPLOSION_DISC;
  const parts = [];

  // The sound, begun so that the bang in it falls on the strike: with the
  // whoosh, where there is a flight.
  const sound = SOUNDS[step.sound.file];
  const soundFrom = (from ? sound.launchMs : sound.bangMs) - SOUND_PREROLL_MS;
  const playable = sound.lengthMs - sound.bangMs;
  const rumbleMs = step.sound.rumbleMs ? Math.min(step.sound.rumbleMs, playable) : playable;
  parts.push({
    sound: sound.src,
    volume: step.sound.volume,
    atMs: strikeMs - (sound.bangMs - soundFrom),
    fromMs: soundFrom,
    lengthMs: sound.bangMs - soundFrom + rumbleMs,
    fadeOutMs: rumbleMs < playable ? Math.min(SOUND_FADE_MS, rumbleMs / 2) : 0
  });

  if (from) {
    const feet = feetBetween(scene, from, centre);
    const colour = { ...step.colour, glow: { ...BEAM_GLOW, ...step.colour.glow, color: step.colour.glow?.color ?? step.flash.color } };
    const alongPath = (effect) => paint(effect, colour)
      .atLocation(from)
      .stretchTo(centre)
      .template(BEAM_TEMPLATE)
      .aboveLighting();

    // The bead, growing at the hand until it is launched.
    parts.push({
      video: nearest(ASSETS.fireball.beams, feet).src,
      atMs: 0,
      endMs: streakMs,
      fromMs: BEAD_END_MS - streakMs,
      fadeOutMs: BOLT_FADE_MS,
      draw: alongPath
    });

    // The bolt, flying the whole whoosh and landing on the bang.
    const bolt = boltFor(feet);
    parts.push({
      video: bolt.src,
      atMs: streakMs,
      endMs: strikeMs + BOLT_FADE_MS,
      rate: bolt.arriveMs / (strikeMs - streakMs),
      fadeOutMs: BOLT_FADE_MS,
      draw: alongPath
    });
  }

  if (step.shake) {
    parts.push({ atMs: strikeMs, endMs: strikeMs + step.shake.duration, run: (late) => shake(step.shake, late) });
  }
  if (step.dazzle) {
    const { holdMs, fadeMs } = step.dazzle;
    parts.push({ atMs: strikeMs, endMs: strikeMs + holdMs + fadeMs, run: (late) => dazzle(step.dazzle, late) });
  }

  // The light the active GM has put up for this fireball (flashLight).
  const moments = lightMoments(shot, step, times);
  let light = null;
  const find = () => (light ??= scene.lights.find((l) => l.getFlag(MOD, "flash") === run));
  parts.push({ atMs: moments[0].atMs, endMs, each: fadingLight(find, moments) });

  if (step.ring) {
    parts.push({
      video: ASSETS.fireball.shockwave,
      atMs: revealMs,
      endMs: revealMs + RING_GONE_MS,
      opacity: step.ring.opacity,
      draw: (effect) => paint(effect, step.ring.colour)
        .atLocation(centre)
        .size(diameterSquares * step.ring.cover / RING_REACH, { gridUnits: true })
        .zIndex(0)
        .aboveLighting()
    });
  }

  parts.push({
    video: ASSETS.fireball.explosion,
    atMs: blastMs,
    endMs: blastEndMs,
    rate: step.blast.rate,
    fadeOutMs: step.blast.ms ? BLAST_FADE_MS : 0,
    draw: (effect) => paint(effect, step.colour)
      .atLocation(centre)
      .size(size, { gridUnits: true })
      .rotate(turns[0])
      .zIndex(1)
      .aboveLighting()
  });

  if (step.afterglowMs) {
    const spreadMs = step.afterglowMs - AFTERGLOW_IN_MS;
    parts.push({
      video: ASSETS.fireball.afterglow,
      loop: true,
      atMs: coolMs,
      endMs: coolMs + step.afterglowMs,
      fadeInMs: AFTERGLOW_IN_MS,
      fadeOutMs: spreadMs,
      scale: (ms) => {
        const left = 1 - Math.max(ms - AFTERGLOW_IN_MS, 0) / spreadMs;
        return 1 + (AFTERGLOW_SPREAD - 1) * (1 - left ** 3);
      },
      draw: (effect) => paint(effect, step.colour)
        .atLocation(centre)
        .size(size, { gridUnits: true })
        .belowTokens()
        .zIndex(1)
    });
  }

  // The ground glows from when the fire above it starts to cool until a while
  // after it is out.
  if (step.ground) {
    const ground = GROUND[step.ground.file];
    parts.push({
      video: ground.src,
      loop: true,
      atMs: coolMs,
      endMs,
      fadeInMs: GROUND_FADE_IN_MS,
      fadeOutMs: GROUND_FADE_OUT_MS,
      draw: (effect) => effect
        .atLocation(centre)
        .size(diameterSquares * step.ground.cover / ground.reach, { gridUnits: true })
        .rotate(turns[1])
        .belowTokens()
        .zIndex(0)
    });
  }
  return parts;
}

function report(err) {
  console.error(`${MOD} | fireball`, err);
  ui.notifications.error(`Fireball: ${err.message}`);
}
