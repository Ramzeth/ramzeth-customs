// A shader over the whole picture of the map — the map itself, its tiles and
// its tokens — for a moment: bending it, tinting it. It is drawn on this
// client alone, by whatever keeps the time: lib/emanation-shader.js,
// lib/lens-waves.js.
//
// A shader is a small program the graphics card runs for every pixel. This one
// is a filter on the canvas group that draws the map, as in
// lib/region-shader.js, and covers the whole screen: it should hand on the
// pixels it leaves alone at once, and be taken off as soon as it is done.
//
// It works in grid squares from a place on the map, however the view is
// panned, zoomed or turned. It is given
//
//   mat3 toPlace   from a pixel's position on the screen to that place
//   mat3 toScreen  and back
//
// where vTextureCoord * inputSize.xy + outputFrame.xy is a pixel's position on
// the screen, as in any PIXI filter.
//
// The group is not covered by a public API: should a version of Foundry draw
// it differently, the shader may stop showing, and nothing else is affected.

// Puts a shader on the map. x and y: the place it works from, in the scene's
// pixels; square: the size of a grid square there. fragment: its source.
// uniforms: its settings, to be changed through what comes back:
//
//   uniforms   its settings as they are now
//   place()    to be called every frame, for the view may have moved
//   remove()   takes it off
export function bendMap({ x, y, square, fragment, uniforms = {} }) {
  const filter = new PIXI.Filter(undefined, fragment,
    { ...uniforms, toPlace: new Float32Array(9), toScreen: new Float32Array(9) });
  const group = canvas.primary;

  const place = () => {
    const toScreen = canvas.stage.worldTransform.clone().append(new PIXI.Matrix(square, 0, 0, square, x, y));
    filter.uniforms.toScreen = toScreen.toArray(true, new Float32Array(9));
    filter.uniforms.toPlace = toScreen.invert().toArray(true, new Float32Array(9));
  };
  const remove = () => {
    group.filters = (group.filters ?? []).filter((f) => f !== filter);
  };

  place();
  group.filters = [...(group.filters ?? []), filter];
  return { uniforms: filter.uniforms, place, remove };
}
