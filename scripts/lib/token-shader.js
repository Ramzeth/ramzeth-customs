// A shader drawn on a token's own picture: what a spell makes of a token's
// look while it stands.
//
// The shader is set as a filter on the token's sprite, so it works from the
// picture the token already has — its form stays, only what it is drawn as
// changes — and moves with it. The spell brings the shader and its settings;
// this file only puts it on the tokens and keeps it in step.
//
// Each client does this itself for every token a registered test accepts, as
// the token is drawn, and takes it away when the token goes; nothing is
// saved, and every client sees the same because the test reads the token's
// own data.
//
// The shader is given, besides its own settings, every frame:
//   float time       seconds, for animation
//   vec2  center     the token's centre, in screen pixels
//   vec2  tokenSize  the token's size on screen, in pixels
// in the coordinates PIXI filters use: vTextureCoord * inputSize.xy +
// outputFrame.xy is a pixel's position on screen, so (that - center) /
// tokenSize.x measures it in token widths from the centre, whatever the zoom
// and wherever the token is. The filter's frame is the token's, enlarged by
// padding — a share of the token's width added on every side — for a shader
// that draws beyond the token's edge, a haze about it say.
//
// The filter sits on Foundry's own token sprite, which no public API covers:
// should a version of Foundry draw tokens differently, the shader may stop
// showing, and the token is still there as it was.

const kinds = [];
const shaded = new Map();
let hooked = false;

// test(tokenDocument): whether a token is shaded. fragment: the shader's
// source. uniforms: its settings. uniformsFor(tokenDocument): settings of
// one token's own, read from its data — a colour chosen for it, say — and
// read again whenever the token is redrawn or refreshed. padding: how far it
// may draw beyond the token, as a share of the token's width.
export function registerTokenShader({ test, fragment, uniforms = {}, uniformsFor = null, padding = 0 }) {
  kinds.push({ test, fragment, uniforms, uniformsFor, padding });
  if (hooked) return;
  hooked = true;
  Hooks.on("drawToken", dress);
  Hooks.on("refreshToken", dress);
  Hooks.on("destroyToken", (token) => strip(token.id));
  Hooks.on("canvasTearDown", () => { for (const id of [...shaded.keys()]) strip(id); });
}

function dress(token) {
  const kind = kinds.find((k) => k.test(token.document));
  const mesh = token.mesh;
  if (!kind || !mesh) return;
  let s = shaded.get(token.id);
  if (!s) {
    const filter = new PIXI.Filter(undefined, kind.fragment,
      { ...kind.uniforms, time: 0, center: [0, 0], tokenSize: [1, 1] });
    s = { filter, token, mesh, padding: kind.padding };
    shaded.set(token.id, s);
    if (shaded.size === 1) canvas.app.ticker.add(frame);
  }
  // A redrawn token may come with a new sprite, which needs the filter again.
  s.token = token;
  s.mesh = mesh;
  if (kind.uniformsFor) Object.assign(s.filter.uniforms, kind.uniformsFor(token.document));
  if (!(mesh.filters ?? []).includes(s.filter)) mesh.filters = [...(mesh.filters ?? []), s.filter];
}

function strip(id) {
  const s = shaded.get(id);
  if (!s) return;
  if (s.mesh?.filters) s.mesh.filters = s.mesh.filters.filter((f) => f !== s.filter);
  shaded.delete(id);
  if (!shaded.size) canvas.app.ticker.remove(frame);
}

function frame() {
  const time = performance.now() / 1000;
  for (const s of shaded.values()) {
    s.filter.uniforms.time = time;
    place(s.filter, s.token, s.mesh, s.padding);
  }
}

// The sprite sits at the token's centre, and moves with it as it walks.
function place(filter, token, mesh, padding) {
  const scale = canvas.stage.scale.x;
  const width = token.w * scale;
  const c = canvas.stage.worldTransform.apply(mesh.position);
  filter.uniforms.center = [c.x, c.y];
  filter.uniforms.tokenSize = [width, token.h * scale];
  filter.padding = Math.ceil(width * padding);
}

/* -------------------------------------------- */
/*  For a while                                 */
/* -------------------------------------------- */

// A shader on one token's picture for a while only: a part of a show, for
// lib/timeline.js. It goes over any the token wears already, and nothing is
// left of it afterwards.
//
// tokenId: the token, on the show's scene. atMs, endMs: when. at(ms): the
// shader's settings so many ms after it began. fragment, uniforms and padding
// as above; of the three it is given every frame, not the time.
export function tokenShaderPart({ tokenId, atMs, endMs, at, fragment, uniforms = {}, padding = 0 }) {
  let filter = null;
  let mesh = null;
  const takeOff = () => {
    if (mesh?.filters) mesh.filters = mesh.filters.filter((f) => f !== filter);
    mesh = null;
  };
  return {
    atMs,
    endMs,
    each(ms) {
      const token = canvas.tokens.get(tokenId);
      // Redrawn meanwhile, it has a new sprite.
      if (mesh !== token?.mesh) takeOff();
      if (!token?.mesh) return;
      filter ??= new PIXI.Filter(undefined, fragment, { ...uniforms, center: [0, 0], tokenSize: [1, 1] });
      Object.assign(filter.uniforms, at(ms - atMs));
      place(filter, token, token.mesh, padding);
      if (mesh) return;
      mesh = token.mesh;
      mesh.filters = [...(mesh.filters ?? []), filter];
    },
    done: takeOff
  };
}
