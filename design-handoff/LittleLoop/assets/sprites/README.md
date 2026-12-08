# LittleLoop sprite animations

## LittleLoop Classic

The default pack ships 14 slots. Use the [pack directory](packs/littleloop-classic/pack.json) for the bundled fallback and the [ZIP](packs/littleloop-classic-v1.zip) for upload. The [pack format](PACK-FORMAT.md) describes the archive and playback.

From the repository root, rebuild the pack using the workspace's Sharp dependency and the `zip` command.

```sh
node design-handoff/LittleLoop/assets/sprites/tools/build-sprites.mjs
```

Open the [animated WebPs](preview/littleloop-classic/) individually or serve the review page from the repository root.

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory design-handoff/LittleLoop/assets/sprites
```

Visit `http://127.0.0.1:8765/preview/review.html`. The page plays the actual atlas cells and lets you replay each action or select its motion-off frame. The loading chick displays at 96 px. See the [browser screenshot](preview/review.png) for the full gallery.

The build reports horizontal and vertical registration error against the intended position in 512 px cells. The hop's airtime is intentional. The nuzzle registers the elephant's mint feet, and the confetti measures both axes of its centre because it has no baseline.

## Animation spike

**Use spritesheets for short, fixed mascot actions. Use a rig or reusable puppet to produce a series of stories.** The blink and yawn came closest to app-ready. The 24-frame story reads as a three-beat animatic, with visible changes in the chick’s scale and the elephant’s stride.

## Watch

Open the animated WebPs directly in a browser. Reload a one-shot preview to replay it.

| Animation | Playback | Atlas |
| --- | --- | ---: |
| [Elephant idle blink](preview/elephant-idle-blink.webp) | 8 frames · 8 fps · loop | 136.7 KB |
| [Elephant wave](preview/elephant-wave.webp) | 8 frames · 8 fps · loop | 129.0 KB |
| [Elephant yawn to sleep](preview/elephant-yawn-sleep.webp) | 12 frames · 8 fps · once, then hold | 232.0 KB |
| [Chick hop](preview/chick-hop-celebrate.webp) | 8 frames · 10 fps · loop | 97.8 KB |
| [Elephant finds chick](preview/story-elephant-finds-chick.webp) | 24 frames · 8 fps · once, then hold | 399.2 KB |
| [Full-body elephant walk](preview/elephant-full-body-walk.webp) | 8 frames · 9 fps · loop | 139.2 KB |
| [Paper-cut fox tail swish](preview/fox-paper-cut-tail-swish.webp) | 8 frames · 8 fps · loop | 172.7 KB |
| [Gouache rabbit ear perk](preview/rabbit-gouache-ear-perk.webp) | 8 frames · 8 fps · once, then hold | 188.6 KB |
| [Pixel-art turtle shell peek](preview/turtle-pixel-shell-peek.webp) | 8 frames · 8 fps · loop | 107.5 KB |

## Build and use the atlases

Run from the repo root after installing the workspace dependencies. The Node script uses the existing Sharp dependency in the media processor.

```sh
node design-handoff/LittleLoop/assets/sprites/tools/build-sprites.mjs --spike
node design-handoff/LittleLoop/assets/sprites/tools/build-sprites.mjs elephant-idle-blink
```

`raw/` holds the original generated PNGs at model resolution. The builder corrects fractional cell widths for the whole sheet before slicing. It filters alpha debris and registers the silhouettes, then writes a transparent WebP with **512 × 512** cells and a same-name JSON under `atlas/`. The script also writes 320 × 320 animated WebPs under `preview/`.

Read the frames left to right, then top to bottom. Frame `i` starts at `(i % columns) * cellWidth`, `floor(i / columns) * cellHeight`. The JSON gives the timing of every frame in `frameDurationsMs`, including pauses at rest and at beat boundaries. A player advances once and keeps displaying the last cell when `holdLastFrame` is true. The story’s `beats` use zero-based frame indices for walk-in, discovery and hug. The 399 KB story atlas decodes to about 24 MiB of RGBA, so multiple simultaneous stories could be expensive on a small device.

The script reports the max-minus-min spans of the cleaned source alpha box and registration point, in equivalent 512 px cells. The registration point uses the feet for elephants with a moving trunk and the elephant’s mint feet for the story. The chick follows a set 66 px hop arc. Story frames keep their scene positions and get a small horizontal walk-in offset. The JSON records each frame’s translation and error against its intended position.

## Registration measurements

All values are pixels in a 512 × 512 cell. Source spans include posed movement. For example, the wave’s 53 px width span is mostly the trunk, and the hop’s 78 px source baseline span includes its airtime. The last column gives the largest error against the intended ground or air position.

| Sheet | Source box centre / bottom span | Source width / height span | Source anchor centre / baseline span | Aligned centre / baseline error |
| --- | ---: | ---: | ---: | ---: |
| Idle blink | 2 / 0 | 1 / 7 | 0 / 0 | 1 / 0 |
| Wave | 25 / 1 | 53 / 12 | 0 / 1 | 1 / 1 |
| Yawn to sleep | 1 / 0 | 1 / 8 | 1 / 0 | 1 / 1 |
| Chick hop | 2 / 78 | 5 / 21 | 2 / 78 | 1 / 1 |
| Story | 63 / 12 | 90 / 38 | 43 / 2 | — / 2 |
| Full-body elephant walk | 2 / 3 | 2 / 3 | 2 / 3 | 2 / 1 |
| Paper-cut fox | 21 / 1 | 42 / 17 | 1 / 1 | 1 / 1 |
| Gouache rabbit | 25 / 1 | 77 / 122 | 1 / 1 | 1 / 0 |
| Pixel-art turtle | 31 / 0 | 59 / 0 | 2 / 0 | 0 / 1 |

## What the motion shows

- **Idle blink.** The eye closes once and the feet stay put. Breathing reads as a slight pulse because the head and curl alternate between two heights.
- **Wave.** The gesture reads at 8 fps and the face stays steady. The trunk narrows and opens a little abruptly at the outside stroke.
- **Yawn to sleep.** The mouth opens, eases shut, and leaves a quiet held expression. The lidded eye switches shape quickly and the final settle is mostly a small change to the upper silhouette.
- **Chick hop.** The height curve makes a clear lift and landing at 10 fps. The toes redraw and the squash is a little sharper than in the elephant motion.
- **Story.** The three beats read in order. The walk is a small glide with changing feet. The first glimpse of the chick has a clipped edge, the chick grows as it comes close, and the contact lands as a snuggle with little visible trunk wrap. Those pose changes remain visible after alignment.
- **Full-body elephant.** The bigger body keeps the recognizable ear and curl and shows four legs during the stride. The near front leg does most of the visible movement, and the loop has a small hitch as the feet swap.
- **Paper-cut fox.** The rump and paws stay steady while the wide tail swishes. The first generation filled the background with paper. A second pass recovered transparency and retained the cut-paper surface.
- **Gouache rabbit.** The body is steady and the ear rotation reads from the silhouette. The expression opens a little abruptly and there is a small change in painted detail along the cheeks.
- **Pixel-art turtle.** The shell and paws stay steady while the head slides in and out. The opening and eyelids shift shape across poses. Nearest-neighbor resizing preserves the stepped outlines.

The built-in image generator followed the palette and pose briefs well enough to recover short loops, with small hue and line-weight changes between sheets. The story edit improved the ending expressions and reduced its source box width span from 134 px to 90 px. It still changed the chick’s size. The [generation prompts](tools/generation-prompts.md) record the inputs so the look can be approximated again. The committed PNGs make the build repeatable. Extending an existing sheet with tightly matched frames would need hand edits or a stable rig that can recreate the original poses.

## Production trade-offs

| Method | Where it fits LittleLoop | Cost |
| --- | --- | --- |
| Raster spritesheets | Small one-shots and fixed loops with textured or hand-drawn poses. A reviewed atlas preserves the exact drawings and timing. | Every new pose needs new pixels. Frame-to-frame shape changes survive registration, and decoded memory scales with frame count and cell area. |
| Rive | A reusable vector mascot can blink, breathe, wave and sleep from a single rig, with bones or meshes, keyed animation and state-machine transitions. Useful when the app needs to interrupt or blend between states. [Rive character animation](https://rive.app/use-cases/character-animation) | Build the rig and expressions up front, then integrate the Rive runtime for each target. |
| Layered puppet in code | The existing flat art suits fixed body layers plus separate eyes, feet, wing and trunk. A few keyed transforms and face swaps would cover simple mascot states while preserving identity. | Hand-author joints, attachment order and transitions. The trunk curl and an overlapping two-character hug need custom drawings or deformation. |

For in-app mascot use, start with the blink and the yawn if the actions stay fixed. A layered puppet is a small next step when a few poses need to share exact artwork. Rive is a stronger fit when screen state drives blended motion. For stories, keep generated sheets for animatics and occasional effects. Build a reusable character rig and use approved stills or authored frames for close contact and expressive poses.

## Verification

Built the spike sheets from the source PNGs, decoded every animated WebP in Sharp, and opened the previews in headless WebKit with no page errors. Reviewed consecutive poses and the one-shot holds on cream.
