// A sound looping for as long as a region stands: a spell's own noise — a
// cloud's howl — while it lasts.
//
// Each client plays it itself for every region a registered test accepts, on
// the scene it is viewing, as lib/region-video.js draws its video: it fades
// in when the region appears, and on loading a scene with the region already
// there, and fades out when the region is deleted. Nothing is saved: the
// region is the whole of it.
//
// It is played in Foundry's ambient channel, under the players' own ambient
// volume, and not placed on the map: the table is a TV, where a sound placed
// on the scene is heard only near a selected token, so everyone hears it
// alike.

import { MOD } from "../const.js";

const FADE_MS = 1500;

// Kinds of region with a sound, and sounds playing for the scene being
// viewed, by region id.
const kinds = [];
const playing = new Map();

let hooked = false;

// test(region): whether a region has the sound. src: the sound file. volume:
// how loud, 0 to 1.
export function registerRegionSound({ test, src, volume = 0.5 }) {
  kinds.push({ test, src, volume });
  if (hooked) return;
  hooked = true;
  Hooks.on("canvasReady", rebuild);
  Hooks.on("canvasTearDown", clear);
  Hooks.on("createRegion", (region) => { if (region.parent === canvas.scene) start(region); });
  Hooks.on("deleteRegion", (region) => end(region.id));
}

function rebuild() {
  clear();
  for (const region of canvas.scene?.regions ?? []) start(region);
}

function start(region) {
  const kind = kinds.find((k) => k.test(region));
  if (!kind || playing.has(region.id)) return;
  const entry = { sound: null };
  playing.set(region.id, entry);
  play(region.id, entry, kind).catch((err) => console.error(`${MOD} | region sound`, err));
}

async function play(id, entry, kind) {
  const sound = game.audio.create({ src: kind.src, context: game.audio.environment, singleton: false });
  await sound.load();
  if (playing.get(id) !== entry) return;
  entry.sound = sound;
  await sound.play({ loop: true, volume: kind.volume, fade: FADE_MS });
}

function end(id) {
  const entry = playing.get(id);
  if (!entry) return;
  playing.delete(id);
  entry.sound?.stop({ fade: FADE_MS }).catch(() => {});
}

function clear() {
  for (const id of [...playing.keys()]) end(id);
}
