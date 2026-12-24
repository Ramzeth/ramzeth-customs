// Detect Magic (PF2e, cantrip).
//
// The system's own spell, used as it is. As it is cast the whole table sees
// and hears a sonar pulse: a ring of light leaves the caster with a ping,
// crosses the 30-foot emanation, bending the map as it passes, and lights up
// the emanation's edge; a fainter ring comes back, and the echo sounds as it
// reaches the caster. Cast from off the map, only the sound is heard.
//
// A faint glowing field with a bright edge stays over the emanation for a
// while after, so that the GM can see what lies in it and say what the spell
// finds. It stays where the spell was cast, and fades by itself.
//
// The pulse looks the same whether or not there is magic about: what the
// spell finds is the GM's to say.

import { ASSETS } from "../assets.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { playEmanation, registerEmanationShader } from "../lib/emanation-shader.js";
import { onSpellCast } from "../lib/spell-cast.js";

const SLUG = "detect-magic";
const FEET = 30;
const VOLUME = 0.35;

// The sound is made to these moments: the ping at the start, a glint as the
// ring reaches the edge, and the echo as the returning ring reaches the
// caster. Seconds.
const EDGE_AT = 1.2;
const ECHO_AT = 2.2;

// When the field left behind is gone, counted from the cast. Seconds.
const FIELD_UNTIL = 18;

// Lengths are in grid squares, times in seconds (lib/emanation-shader.js).
const PULSE = `
const float EDGE_AT = ${EDGE_AT.toFixed(2)};
const float ECHO_AT = ${ECHO_AT.toFixed(2)};
const float FIELD_UNTIL = ${FIELD_UNTIL.toFixed(2)};
const vec3 CYAN = vec3(0.45, 0.95, 1.0);
const vec3 BLUE = vec3(0.16, 0.42, 1.0);
const vec3 VIOLET = vec3(0.50, 0.24, 1.0);

float bell(float x, float width) { x /= width; return exp(-x * x); }

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Where the ring is at a moment: off quickly, slowing as it nears the edge.
float ringAt(float t) {
  float x = clamp(t / EDGE_AT, 0.0, 1.0);
  return radius * (1.0 - pow(1.0 - x, 1.7));
}
// The returning ring, gathering speed on its way back.
float returnAt(float t) {
  float x = clamp((t - EDGE_AT) / (ECHO_AT - EDGE_AT), 0.0, 1.0);
  return radius * (1.0 - x * x * (1.5 - 0.5 * x));
}

vec3 light(vec2 p, float d) {
  vec3 c = vec3(0.0);
  if (d > radius + 0.7) return c;
  float inside = 1.0 - smoothstep(radius - 0.02, radius + 0.04, d);
  float ring = ringAt(time);
  float going = 1.0 - smoothstep(EDGE_AT, EDGE_AT + 0.35, time);

  // the field: filled in behind the ring and left standing, brighter towards
  // its edge, slow waves drifting out through it
  float standing = step(d, ring) * inside * (1.0 - smoothstep(FIELD_UNTIL - 2.0, FIELD_UNTIL, time));
  float haze = 0.7 + 0.3 * noise(p * 1.4 + vec2(-time * 0.25, time * 0.2));
  float drift = 0.85 + 0.15 * sin(d * 3.1416 - time * 2.0);
  float rim = exp(-(radius - d) / 1.1);
  c += mix(VIOLET, BLUE, 0.55) * (0.13 + 0.2 * rim) * haze * drift * standing;
  float outline = smoothstep(EDGE_AT, EDGE_AT + 0.8, time) * (1.0 - smoothstep(FIELD_UNTIL - 2.0, FIELD_UNTIL, time));
  c += CYAN * (bell(d - radius, 0.045) * 0.7 + bell(d - radius, 0.2) * 0.15) * (0.85 + 0.15 * sin(time * 2.5)) * outline;

  // the ring: a thin bright line in a soft glow, thinning as it spreads
  float spent = mix(1.0, 0.6, ring / radius);
  float line = bell(d - ring, 0.055) * 1.5 + bell(d - ring, 0.24) * 0.45;
  c += CYAN * line * spent * going;

  // a second, weaker ring close behind it
  float late = ringAt(time - 0.2);
  c += BLUE * bell(d - late, 0.08) * 0.8 * spent * going * step(0.2, time);

  // the wake: light the ring leaves behind, in fine ripples and wisps
  float behind = ring - d;
  if (behind > 0.0) {
    float wisps = 0.55 + 0.45 * noise(p * 2.3 + vec2(time * 0.6, -time * 0.4));
    float ripples = 0.75 + 0.25 * sin(behind * 12.566);
    float wake = exp(-behind / 1.5) * going;
    c += mix(VIOLET, BLUE, exp(-behind / 0.7)) * wake * wisps * ripples * 0.55;
  }

  // the space it leaves: a flash with the ping, and again with the echo
  float leaving = exp(-time / 0.22);
  float back = step(ECHO_AT, time) * exp(-(time - ECHO_AT) / 0.25);
  c += CYAN * exp(-d / 0.35) * (leaving * 0.75 + back * 0.3);

  // the edge of the emanation, lit as the ring reaches it
  float lit = smoothstep(EDGE_AT - 0.35, EDGE_AT, time) * exp(-max(time - EDGE_AT, 0.0) / 0.5);
  float edge = bell(d - radius, 0.05) * 1.1 + bell(d - radius, 0.3) * 0.35;
  c += mix(BLUE, CYAN, 0.6) * edge * lit;
  c += VIOLET * exp(-(radius - d) / 0.9) * inside * lit * 0.2;

  // the echo: a fainter ring coming back to the caster
  float homing = smoothstep(EDGE_AT, EDGE_AT + 0.15, time) * (1.0 - smoothstep(ECHO_AT - 0.05, ECHO_AT + 0.1, time));
  float home = returnAt(time);
  c += mix(VIOLET, CYAN, 0.45) * (bell(d - home, 0.07) * 0.5 + bell(d - home, 0.3) * 0.15) * homing;

  return c * mix(inside, 1.0, 0.75);
}

// The map swells under the ring as it passes, less as it spreads, and barely
// under the returning one.
float push(vec2 p, float d) {
  float going = smoothstep(0.0, 0.1, time) * (1.0 - smoothstep(EDGE_AT - 0.25, EDGE_AT, time));
  float ring = ringAt(time);
  float shift = 0.2 * mix(1.0, 0.55, ring / radius) * bell(d - ring + 0.1, 0.32) * going;
  float homing = smoothstep(EDGE_AT, EDGE_AT + 0.2, time) * (1.0 - smoothstep(ECHO_AT - 0.2, ECHO_AT, time));
  shift -= 0.05 * bell(d - returnAt(time), 0.3) * homing;
  return abs(shift) < 0.002 ? 0.0 : shift;
}
`;

export function registerDetectMagic() {
  registerEmanationShader(SLUG, {
    durationMs: FIELD_UNTIL * 1000,
    pushMs: ECHO_AT * 1000,
    source: PULSE
  });
  onSpellCast(SLUG, pulse);
  Hooks.once("ready", () => preloadSounds([ASSETS.detectMagic.sound]));
}

function pulse({ caster }) {
  // A caster hidden from the players is not given away.
  if (caster?.hidden) return;
  playSound(ASSETS.detectMagic.sound, { volume: VOLUME });
  if (caster) playEmanation(SLUG, caster, FEET);
}
