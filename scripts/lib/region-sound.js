// A sound looping for as long as a region stands: a spell's own noise — a
// cloud's howl — while it lasts.
//
// Each client plays it itself for every region a registered test accepts, on
// the scene it is viewing, as lib/region-picture.js draws its picture: it
// fades in when the region appears, and on loading a scene with the region
// already there, and fades out when the region is deleted. Several regions of
// a kind — a spell that leaves two pools — sound as one: the same loop played
// twice over itself is only louder. Nothing is saved: the region is the whole
// of it.
//
// It is played in Foundry's ambient channel, under the players' own ambient
// volume, and not placed on the map: the table is a TV, where a sound placed
// on the scene is heard only near a selected token, so everyone hears it
// alike.

import { MOD } from "../const.js";

const FADE_MS = 1500;

// Kinds of region with a sound, and the sounds playing for the scene being
// viewed, by kind: { sound, regions } — the ids of the regions it plays for.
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
  if (!kind) return;
  const already = playing.get(kind);
  if (already) {
    already.regions.add(region.id);
    return;
  }
  const entry = { sound: null, regions: new Set([region.id]) };
  playing.set(kind, entry);
  play(kind, entry).catch((err) => console.error(`${MOD} | region sound`, err));
}

async function play(kind, entry) {
  const sound = game.audio.create({ src: kind.src, context: game.audio.environment, singleton: false });
  await sound.load();
  if (playing.get(kind) !== entry) return;
  entry.sound = sound;
  await sound.play({ loop: true, volume: kind.volume, fade: FADE_MS });
}

function end(id) {
  for (const [kind, entry] of playing) {
    if (entry.regions.delete(id) && !entry.regions.size) stop(kind, entry);
  }
}

function stop(kind, entry) {
  playing.delete(kind);
  entry.sound?.stop({ fade: FADE_MS }).catch(() => {});
}

function clear() {
  for (const [kind, entry] of [...playing]) stop(kind, entry);
}
