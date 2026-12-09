# Project Park Gallery

A small park that you walk through in your browser. My projects hang in frames along its hedges.

**Live site:** https://project-park-gallery.vercel.app

![The first screen: the title and the list of seven projects on the left, and the whole park on the right, standing on a table with a numbered tag over each frame](docs/first-screen.jpg)

- **The park is mine, made in Blender.** The paving, hedges, trees, flowers, fountain, signs, frames and the small figure that walks about.
- **Walk it or skip it.** Walk the figure round with the keys or a click, or open any project straight from the list.
- **Each frame is a project.** Opening one swings the camera to its frame and shows the project beside the park, with links to the live site and the code.

Built with three.js and Vite, in plain JavaScript.

## A look at it

**A project, opened.** The camera swings to its frame, and the project is beside the park.

![Optima opened: its name, one line, links to its live site and source code, and a picture of it on the left; on the right, the park close up with the figure in front of the Optima frame](docs/project-open.jpg)

**Walking.** The figure stays on the lawn and finds its own way round the hedges to a spot you click.

![Walking mode: the park close up, the figure by the fountain, the frames along the back hedge, and a hint to use W A S D or click a spot](docs/walking.jpg)

**On a phone,** the park sits above the list, and you tap where you want to go.

![Two phone screens: the whole park above the title and the list, and walking mode with the hint "Tap where you want to go"](docs/phone.jpg)

## What it is

I modelled the park in Blender: the paving and lawns, the hedges, 20 trees, 72 flowers, the fountain, the rocks,
the signs, the picture frame and the small figure that walks about. It is 41,694 triangles and is kept here as I
exported it, in `model/Portfolio_Showcaser.glb`.

The site shows that park as a model standing on a table. You can look at the whole of it, walk the figure round it,
and open any project from its frame or from the list beside the park.

## Getting about

| | |
|---|---|
| Walk | `W` `A` `S` `D` or the arrow keys, or click a spot on the lawn. On a phone, tap where you want to go |
| Open a project | Click its frame, press `Enter` while standing at it, or pick it from the list |
| Back to the start | `R` |
| Leave | `Escape`, or "All projects" |

Every project has an address of its own (`#optima`, `#sudoku` and so on) and `#walk` opens the page walking.

## What is in the Blender file, and what the site adds

Everything you see standing in the park is in the Blender file. The site adds, in code and in the same blocks:

- the plinth the park stands on, and the shadow it throws on the page
- four more frames, copied from the one I modelled (the file has three), so there is one for each project
- the picture in each frame and the board with its name
- the water's surface and the fountain's jet
- the wind in the trees, the butterflies over the flower bed, a leaf now and then, the dust at the figure's feet
- the light: one sun with soft shadows, and shade worked out once for every corner of the model
- the sound, which is made in the browser as it plays (there is no sound file) and is off until you ask for it

The colours are set in `src/park/palette.js`. The file's own (a pure yellow, a neon green) are still in it.

## How it works

- **One model, prepared once.** `npm run park` reads the Blender export and writes what the page loads:
  `park.glb` (the same shapes, joined by kind and packed, 0.4 MB where the export is 2.4 MB), `ground.webp` (how
  much sky each spot of ground sees), `walk.png` (how far each spot of lawn is from the nearest thing in the way)
  and `park.json` (where things are).
- **Walking.** The figure stays on the lawn by reading `walk.png`: it can stand wherever there is room for it, and
  slides along whatever it meets. A click finds the shortest way round the hedges (`src/park/ground.js`).
- **The camera** has no perspective, which is what makes the park read as a model. It follows the figure, and
  swings to a frame when its project is opened.
- **Speed.** Nothing is drawn while nothing changes except the park's own slow life, which is drawn at half pace.
  A machine that cannot keep up is given a plainer picture by steps.
- **Without 3D.** The page opens with a still picture of the park and keeps it wherever the park cannot be drawn.
  The list and every project still work. With "reduce motion" set, nothing moves by itself.

The page is plain JavaScript, with [three.js](https://threejs.org/) for the drawing and Vite for the build.

## Running it

```
npm install
npm run dev        the site, at http://localhost:5173
npm run build      the site, built into dist/
npm test           the checks of the ground, the walking and the frames
npm run park       prepare the park again from model/Portfolio_Showcaser.glb
```

`tools/poster.mjs` retakes the still picture and the picture shown when the address is shared. It says at its
top how to run it.

## Changing what hangs in the frames

- `src/content.data.js` holds each project's name, words, figures and links.
- `public/pictures/` holds the picture for each frame (960 by 600).
- `src/park/layout.js` says where each frame stands. After changing it, run `npm run park`.

## History

The first version went up in September 2025 after about two weeks of work: the same park, three projects, and a figure
that could walk off the edge and was then put back at the start. This version, from December 2026, is a new site
around the same model.

## Thanks

- [three.js](https://github.com/mrdoob/three.js) (MIT), which draws the park
- [meshoptimizer](https://github.com/zeux/meshoptimizer) (MIT), which packs the model, and
  [glTF-Transform](https://github.com/donmccurdy/glTF-Transform) (MIT), which reads and writes it
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (MIT), used while preparing the park
- [Fraunces](https://github.com/undercasetype/Fraunces) (SIL Open Font License), the typeface

The licences that ask to be passed on with the site are in `licences/`.

## Author

**Rahul Jindal**, Computer Science and Business Administration at Wilfrid Laurier University. More of my work is at [rahul-jindal.vercel.app](https://rahul-jindal.vercel.app).
