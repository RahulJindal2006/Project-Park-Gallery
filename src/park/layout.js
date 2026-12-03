// Where things stand in the park that the Blender file does not say: which project hangs in which frame, and where
// the four frames stand that were added to his three (they are copies of his frame, set along the hedge north of
// the fountain lawn, so that every project has one).
//
// x and z are the park's own units. His three frames stand where he put them.
export const FRAME_Y = 0 // the paving they stand on
export const FRAMES = [
  { id: 'optima', x: 87.9, z: 106.9, added: true },
  { id: 'property-intelligence', x: 63.9, z: 106.9, added: true },
  { id: 'spaces', x: 39.9, z: 106.9, added: true },
  { id: 'telmax-site', x: 15.9, z: 106.9, added: true },
  { id: 'weather', x: -42.729, z: 98.33 }, // his "Project 1", which was the weather app then too
  { id: 'sudoku', x: -66.777, z: 98.33 }, // his "Project 2", the Sudoku solver then too
  { id: 'connect4', x: -90.363, z: 98.33 }, // his "Project 3"
]
// the sign that read PROJECTS (TOP 3): its board is his, the lettering is set again
export const SIGN = { text: 'PROJECTS', x: -13.25, y: 7.9, z: 97.1 }
// where the walker starts, from the file's own Character object
export const START = { x: 90.727, z: 69.357 }

// The board across each frame's head, with its name on it. `height` of the board; how far above the top of the
// picture it starts (`lift`); how far it stands `proud` of the
// frame's face and reaches `back` into it; the `margin` kept clear at each end; and the size of one dot of a letter
// when the name is on `one` line and when it is on `two`.
export const BOARD = { height: 5.4, lift: 0.55, proud: 0.35, back: 0.6, margin: 1.3, one: 0.368, two: 0.28 }
