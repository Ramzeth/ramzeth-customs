// JB2A's ranged files — bolts, beams, shots — and how they are laid out.
//
// Each comes drawn at a few fixed lengths, 5 to 90 feet, at 200 file pixels
// a square, with 200 pixels of run-up before the path begins and after it
// ends. A spell picks the file nearest its distance and lets Sequencer stretch
// it between the two points; nothing here refers to the scene's grid.

// Of files drawn at fixed lengths — { feet, … } each — the one whose length
// is nearest the distance by ratio rather than by difference: stretching 30
// feet to 40 and squeezing 60 to 40 are judged by how far each is pulled out
// of shape, not by the raw number of feet.
export function nearest(files, feet) {
  const off = (f) => Math.abs(Math.log(f.feet / Math.max(feet, 1)));
  return files.reduce((best, f) => (off(f) < off(best) ? f : best));
}

// Sequencer's template for such a file. gridSize is how many file pixels make
// one square: Sequencer divides the scene's square by it to scale the file
// across, while stretchTo fits it lengthwise between the two points — so
// telling it fewer pixels than the file's own makes the bolt thicker without
// making it any longer; thickness 2 draws it twice as thick as drawn.
// startPoint and endPoint are the run-up; without them the whole file,
// padding included, would be stretched between the two points and the bolt
// would start short of the one and land short of the other.
export function rangedTemplate(thickness = 1) {
  return { gridSize: 200 / thickness, startPoint: 200, endPoint: 200 };
}

// The distance between two points on a scene, in its units — feet.
export function feetBetween(scene, a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y) / scene.grid.size * scene.grid.distance;
}
