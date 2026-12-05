// Stagnate Time (PF2e, rank 5).
//
// A 20-foot burst where time runs thick for a minute. Any creature that
// begins its turn in it attempts a Will save against the caster's spell DC:
// on a failure it is slowed 1 this turn, on a critical failure slowed 2.
//
// The spell is the system's own; it needs no edit. Its chat card keeps only
// PF2e's template button (lib/cast-card.js): no one saves as it is cast, so
// the card's Will save would only be rolled too early. The burst becomes a
// zone, as every such spell's does (lib/spell-zone.js): cast, tied to the
// caster's effect for its minute, and hearing creatures begin their turn in
// it. Of its own:
//
// - The map in it visibly bends (FIELD_SHADER below, drawn by
//   lib/region-shader.js).
// - In an encounter, a creature starting its turn in the field gets a chat
//   message, seen only by its owners and the GM, with a button that rolls its
//   Will save against the DC. A failure or critical failure slows it, as an
//   effect that runs out at the end of its turn — removed by PF2e then, and
//   never by the module: both would delete it at the turn change, and the
//   second deletion fails with an error.
//
// All of it runs on the active GM's client, except the save itself, rolled
// by whoever presses the button for the creature they own.

import { MOD } from "../const.js";
import { areaOnlyCastCard } from "../lib/cast-card.js";
import { registerRegionShader } from "../lib/region-shader.js";
import { registerSpellZone } from "../lib/spell-zone.js";

const ICON = "systems/pf2e/icons/spells/stagnate-time.webp";
const SLOWED = "Compendium.pf2e.conditionitems.Item.xYTAsEpcJE1Ccni3";
const FIELD_NAME = "Stagnate Time";
const FIELD_COLOR = "#8fb8ff";

// What the field looks like: the map inside it rocks in a slow swirl, faint
// rings creep out from the centre, its colour drains to a cold grey, and the
// edge refracts like the rim of a glass dome, splitting colours and blurring
// a little. Every pixel reads the map from a nearby point instead of its own,
// and that displacement is the whole effect.
const FIELD_SHADER = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 inputClamp;
uniform vec2 center;
uniform float radius;
uniform float time;
uniform float fade;
uniform float strength, speed;
uniform float desat; uniform vec3 tint;
uniform float waveAmp, waveCount, waveSpeed;
uniform float rimWidth, rimSharp, rimSoft, rimBlur, rimAmp, rimSplit, rimSpeed, rimGlow;

vec4 at(vec2 px) {
  vec2 uv = (px - outputFrame.xy) * inputSize.zw;
  return texture2D(uSampler, clamp(uv, inputClamp.xy, inputClamp.zw));
}
vec3 rgbAt(vec2 o, vec2 split) {
  return vec3(at(o + split).r, at(o).g, at(o - split).b);
}

void main() {
  vec2 px = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 d = px - center;
  float r = length(d);
  if (r >= radius || fade <= 0.0) { gl_FragColor = texture2D(uSampler, vTextureCoord); return; }
  float q = r / radius;
  float k = 1.0 - q;
  vec2 dir = r > 0.0 ? d / r : vec2(0.0);

  // the swirl, rocking one way and back
  float a = fade * strength * sin(time * speed) * k * k;
  float s = sin(a), c = cos(a);
  vec2 p = vec2(c * d.x - s * d.y, s * d.x + c * d.y);

  // slow rings creeping out from the centre
  float wave = sin((q * waveCount - time * waveSpeed) * 6.2831853);
  p += dir * wave * waveAmp * radius * k * fade;

  // the rim: rising towards the edge and easing to nothing just short of it
  float e = clamp((q - (1.0 - rimWidth)) / rimWidth, 0.0, 1.0);
  float outer = rimSoft > 0.0 ? 1.0 - smoothstep(1.0 - rimSoft, 1.0, q) : 1.0;
  float band = pow(e, rimSharp) * outer * fade;
  float shimmer = 0.85 + 0.15 * sin(time * rimSpeed + atan(d.y, d.x) * 7.0);
  vec2 bend = -dir * rimAmp * radius * band * shimmer;
  vec2 split = dir * rimSplit * radius * band;
  vec2 o = center + p + bend;

  // blurred across the rim, as through frosted glass
  vec2 b = dir * rimBlur * radius * band;
  vec3 rgb = (rgbAt(o - 2.0 * b, split) + rgbAt(o - b, split) + rgbAt(o, split)
            + rgbAt(o + b, split) + rgbAt(o + 2.0 * b, split)) / 5.0;
  vec4 col = vec4(rgb, at(o).a);

  // colour drained to a cold grey, easing off towards the edge
  float grey = dot(col.rgb, vec3(0.299, 0.587, 0.114));
  col.rgb = mix(col.rgb, grey * tint, desat * smoothstep(1.0, 0.6, q) * fade);
  col.rgb += rimGlow * band * tint * col.a;

  gl_FragColor = col;
}`;

// Chosen at the table by turning each one live. Lengths are shares of the
// radius, so the look holds at any zoom. strength and speed: how far the swirl
// rocks, in radians, and how fast. desat and tint: how much colour is drained,
// and to what. waveAmp, waveCount, waveSpeed: the rings' depth, how many
// across the radius, and how fast they creep out. rim…: the band at the edge —
// its width, how sharply it rises, how softly it ends, its blur, how far it
// bends the picture, how far it splits the colours, how fast it shimmers, and
// how bright its edge glows.
const FIELD_LOOK = {
  strength: 0.6, speed: 1,
  desat: 0.7, tint: [0.8, 0.9, 1.0],
  waveAmp: 0.1, waveCount: 4, waveSpeed: 0.15,
  rimWidth: 0.12, rimSharp: 3, rimSoft: 0.04, rimBlur: 0.01,
  rimAmp: 0.06, rimSplit: 0.02, rimSpeed: 0.6, rimGlow: 0.15
};

let fields = null;

export function registerStagnateTime() {
  fields = registerSpellZone({
    slug: "stagnate-time",
    flag: "stagnateTime",
    castFlag: "stagnateCast",
    name: FIELD_NAME,
    color: FIELD_COLOR,
    icon: ICON,
    effectSlug: "spell-effect-stagnate-time",
    on: { tokenTurnStart: onTurnStart }
  });
  registerRegionShader({ test: isField, fragment: FIELD_SHADER, uniforms: FIELD_LOOK });
  areaOnlyCastCard("stagnate-time");
  document.addEventListener("click", onSaveButton);
  return { fields: fields.zones, endSpell: fields.endSpell };
}

function isField(region) {
  return !!fields.zoneOf(region);
}

function report(err) {
  console.error(`${MOD} | stagnate time`, err);
  ui.notifications.error(`Stagnate Time: ${err.message}`);
}

/* -------------------------------------------- */
/*  Turns: the save and the slow                */
/* -------------------------------------------- */

// A creature beginning its turn in a field. Inside more than one, the
// hardest save is the one that counts: only that field asks.
async function onTurnStart({ region, zone, token }) {
  const hardest = [...(token.regions ?? [])]
    .filter(isField)
    .sort((a, b) => (fields.zoneOf(b).dc ?? 0) - (fields.zoneOf(a).dc ?? 0) || a.id.localeCompare(b.id))[0];
  if (hardest && hardest !== region) return;
  await askSave(token, zone);
}

// A message to the creature's owners and the GM, with the button that rolls
// its save.
async function askSave(token, { dc, spell }) {
  const actor = token.actor;
  const whisper = game.users
    .filter((u) => u.isGM || actor.testUserPermission(u, "OWNER"))
    .map((u) => u.id);
  const name = Handlebars.escapeExpression(token.name);
  const against = dc ? ` (DC ${dc})` : "";
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token }),
    whisper,
    content:
      `<p><strong>${name}</strong> begins its turn in ${FIELD_NAME}.</p>` +
      `<p><a class="rc-stagnate">Will save${against}</a></p>` +
      "<p><strong>Failure</strong> Slowed 1 for 1 round. " +
      "<strong>Critical Failure</strong> Slowed 2 for 1 round.</p>",
    flags: { [MOD]: { stagnateSave: { token: token.uuid, dc, spell } } }
  });
}

function onSaveButton(event) {
  const button = event.target?.closest?.("a.rc-stagnate");
  if (!button) return;
  event.preventDefault();
  const messageId = button.closest("[data-message-id]")?.dataset.messageId;
  const save = game.messages.get(messageId)?.getFlag(MOD, "stagnateSave");
  if (!save) return;
  const actor = fromUuidSync(save.token)?.actor;
  if (!actor?.isOwner) {
    ui.notifications.warn("Stagnate Time: only the creature's owner can roll its save.");
    return;
  }
  rollSave(actor, save).catch(report);
}

// The Will save, rolled for this creature whoever has a token selected, with
// the spell as its source so that bonuses against spells apply. A failure or
// critical failure slows it, through an effect that grants the condition, so
// that a slow it already has from elsewhere is left alone.
async function rollSave(actor, { dc, spell }) {
  const item = spell ? await fromUuid(spell) : null;
  const roll = await actor.saves?.will?.roll({
    ...(dc ? { dc: { value: dc } } : {}),
    ...(item ? { item } : {})
  });
  const degree = roll?.degreeOfSuccess;
  if (degree !== 0 && degree !== 1) return;
  const value = degree === 0 ? 2 : 1;
  await actor.createEmbeddedDocuments("Item", [{
    type: "effect",
    name: `${FIELD_NAME}: Slowed ${value}`,
    img: ICON,
    system: {
      duration: { value: 0, unit: "rounds", expiry: "turn-end", sustained: false },
      rules: [{
        key: "GrantItem",
        uuid: SLOWED,
        inMemoryOnly: true,
        alterations: [{ mode: "override", property: "badge-value", value }]
      }],
      tokenIcon: { show: false }
    },
    flags: { [MOD]: { stagnateSlowed: true } }
  }]);
}
