// The colours the park is shown in.
//
// The Blender file carries its own (a pure yellow, a neon green). They are kept in the file as they came. Here each
// kind of thing is given a calmer colour of the same sort: the paving stays sandy, the lawns stay green, the
// flowers stay red and blue.
export const PAPER = '#E9EAE3' // the page, and the table the park stands on

export const COLOURS = {
  sand: '#F2DFAE',
  lawn: '#A9D47E',
  canopy: '#55A862',
  bough: '#8C5E3F',
  twig: '#7B5638',
  hedge: '#74BD6B',
  hedgeDark: '#4B9A57',
  flowerHeart: '#FFF2CF',
  petalRed: '#E4553A',
  petalBlue: '#4583DE',
  stem: '#69B869',
  rock: '#565C63',
  tuft: '#73BA63',
  signWood: '#A06C43',
  lettering: '#2B2723',
  statue: '#D9D8D0',
  basin: '#A4AAAD',
  frame: '#94623E',
  plinth: '#D6D0C3',
  board: '#F0E7D2', // the name board on each frame
  boardLetters: '#2A2622',
  // the walker keeps the colours he was given in Blender, a touch warmer
  'walker-skin': '#EBA78F',
  'walker-shirt': '#4FA06A',
  'walker-shirtTrim': '#58A9A3',
  'walker-belt': '#3A4A3C',
  'walker-shoes': '#2F4A36',
  'walker-hair': '#4A3026',
  'walker-eye': '#1B1917',
}

// how much one bush, leaf block or flower may differ from the next (0: all alike)
export const VARIETY = { canopy: 0.3, hedge: 0.24, hedgeDark: 0.18, petalRed: 0.14, petalBlue: 0.14, stem: 0.12, tuft: 0.2, rock: 0.12, bough: 0.08, twig: 0.08 }

// what moves in the wind: how far its top leans (units), the height at which it leans that far, and the height
// below which it does not move at all
const tree = { reach: 0.55, top: 24, foot: 2 }
const bush = { reach: 0.12, top: 10, foot: 1 }
const flower = { reach: 0.3, top: 5, foot: 0 }
export const SWAY = { canopy: tree, bough: tree, hedge: bush, hedgeDark: bush, twig: bush, petalRed: flower, petalBlue: flower, stem: flower, flowerHeart: flower, tuft: { reach: 0.06, top: 2, foot: 0 } }

export const LIGHT = {
  sun: '#FFE9C9',
  sunStrength: 2.9,
  // where the sun stands, as a direction from the park: to the left of the camera, so shadows fall to the right
  sunFrom: [0.62, 0.74, -0.1],
  sky: '#F4F7FF',
  bounce: '#C9C2A4',
  skyStrength: 1.42,
  shade: '#5A6688', // what a shut-in corner is tinted toward
  shadeStrength: 0.68,
}
