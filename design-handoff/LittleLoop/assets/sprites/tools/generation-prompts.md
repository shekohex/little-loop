# Sprite generation prompts

These sheets were generated with the built-in image generation tool with transparent background enabled. The inputs were the corresponding `mascot-elephant-happy.png`, `mascot-elephant-sleepy.png`, `mascot-chick-happy.png`, and `mascot-chick-excited.png` files under `apps/client/assets/illustrations/`.

## Shared first-pass prompt

> Create a genuinely transparent RGBA spritesheet, with flat solid fills and rounded antialiased edges. The attached images are LittleLoop mascot model sheets, for identity and palette. Use mint #A5F3D3 for elephant, butter #FFE58A and orange for chick, plum #47203F details. Preserve their exact simple silhouettes and distinctive face geometry, single visible eye, plain shapes, and gentle expressions. Every frame has a safe transparent gutter on all sides. Draw no grid lines, ground, shadows, sparkles, letters, numerals, captions, watermarks, or props. Organize cells at mathematically evenly spaced grid coordinates, in frame order left to right, then top to bottom. Place feet at exactly the same y coordinate in each square unless airborne. Make it resemble carefully registered production cel animation using duplicated artwork with localized edits.

## Elephant idle blink

Reference image is the happy elephant.

> Wide 2:1 canvas, exactly four columns and two rows of square cells, eight frames. The same sitting right-facing happy elephant with loop trunk and two stub feet, each centered with identical size and bottom registration. Tiny breathing (subtle torso lift with planted feet). Eye sequence across the eight cells is open, open, half-lidded, completely closed for one blink, half-lidded, open, open, open. Preserve ear, shoulder, smile, legs and trunk shape, especially from first to last.

## Elephant wave

Reference image is the happy elephant.

> Wide 2:1 canvas, exactly four columns and two rows of square cells, eight frames. Same sitting right-facing elephant with feet perfectly planted and unchanged floppy ear, smile and face. Only animate trunk with a soft hello wave. Beginning and closing return to the original raised round loop. The continuous trunk tip flexes in small steps from curl at rest, bending left, farther left, back to center, to right, farther right, back left toward center, then curl at rest. Keep the loop visible and the trunk rooted to the face. Use intermediate poses for smoothness.

## Elephant yawn to sleep

Reference images are the happy and sleepy elephant.

> Landscape 4:3 canvas with exactly four columns and three rows of same-sized square cells, twelve frames. The first reference defines the silhouette in every panel and the second shows the gentle sleepy face. A very small natural yawn while sitting, then sleep. Row 1: relaxed eye and mouth, drooping lid, mouth opens into small o, softly opens wider. Row 2: widest gentle oval yawn with closed eye, slightly smaller oval, tiny oval, soft resting closed mouth. Row 3: closed eye and resting mouth, head eases down a little without moving the feet or changing the pose, then holds a serene sleeping face for two near-identical frames. Sitting elephant stays rooted in precisely the same place. Keep outline and curled trunk consistent, no teeth, no accessories.

## Chick hop

Reference images are the happy and excited chick.

> Wide 2:1 canvas, exactly four columns and two rows of square cells, eight frames. Repeat exactly the same happy right-facing butter-yellow chick with orange beak, feet, single attached orange wing, plum eye. Maintain fixed horizontal center. One small joyful vertical hop, with evenly spaced in-between poses. Frame order: standing at rest; little crouch at floor; push off; midair rising; at apex 15 percent cell height above floor with both feet tucked; falling wings still at sides; gentle crouch at floor; recover standing at original height. Leave plenty of room for air above, maintain size, matching foot design and one attached wing.

## Elephant finds chick

Reference images for the first pass were the happy elephant and happy chick.

> Wide 8:3 canvas with EXACTLY eight columns and three rows of equal square transparent cells, twenty-four frames total. All three rows fill the sheet evenly. In each cell show a miniature right-facing mint elephant and (when revealed) a half-height left-facing yellow chick with consistent relative size. Fixed stage in each square with room for both. Every row is one eight-frame action, positions measured relative to each individual cell, no overlaps into adjacent cells. Row 1 is the walk-in: elephant alone walks very gently from left (fully visible at all times) towards center-left over eight consecutive walking poses, chick absent. Row 2 is discovery: elephant stays on left; chick peeks in from right, steps closer, elephant smiles and lowers loop trunk a little as they make eye contact. Row 3 is hug: from same positions, they close their small gap, elephant curls trunk loosely behind chick at upper back like an arm, chick nestles by the elephant, both close their eyes and hold the hug in the last two cells. Keep exactly the same shapes and sizing throughout, small movements between frames, visually clear silhouettes, cozy and calm.

The edit prompt below produced the shipped story source. The input images were the first-pass sheet and the happy elephant and chick references.

> Edit the first image, the transparent LittleLoop story animation contact sheet. The next two images are exact character identity references. Retain the first image's EXACT 8 columns x 3 rows, 24 equally spaced square cells, same wide 8:3 canvas, no grid or text, truly transparent background. Make two improvements. First, the characters' relative spacing and eyes should tell the story naturally. In row one the elephant gradually takes two steps from the left edge to left-center in the cell, the elephant filling at most 57 percent of a cell's width throughout, all paws fitting with at least five percent margin. Use a small alternating step through the 8 frames, and leave the right side empty. Row two begins on the same pose and clearly shows a whole small yellow chick taking small steps in on the right, every bit of it at least five percent inside the cell even when first seen. Elephant looks at it softly. In row three the chick snuggles up under the elephant's gently curled trunk with both characters' eyes closed in the last three frames (one clean plum curve each). Second, strongly enforce a consistent character height and body proportions in all three rows. Keep gentle flat mint elephant and butter yellow chick colors, one plum eye each, no shadows, texture, or background color. Use the SAME horizontal ground baseline in every cell, and keep ending stances of each row close to opening stances of the next. All frames legible as silhouettes.

## Shared full-body prompt

> Create a transparent RGBA sprite sheet for a preschool animation study. EXACTLY 4 columns by 2 rows of square cells in a 2:1 image, exactly eight distinct successive poses in row-major order, same scale and camera. Show the ENTIRE animal in every square, with rear, head, belly, eyes, ears, legs and tail appropriate to the species visible as part of a clearly readable silhouette. Use generous gutters, central framing, and no clipping. Same registration across the eight squares, identity stays on model like frame by frame 2D animation. Use flat invisible floor line at 80% cell height; draw no floor, platform, shadow, backdrop, texture outside character, text, grids, marks, or framing. Transparent canvas and clean silhouettes. No sound, no accessories or props. Gentle expressions for young children.

### Elephant walk

Reference image is the happy elephant.

> The input is an identity reference for LittleLoop's mint elephant: very large soft scallop ear, right-facing profile, eye with a plum oval and pin-point cream glint, warm tiny smile, elegant tall curled mint trunk. Extend the original silhouette into a FULL-BODY quadruped with an oval torso forming its rump behind the famous ear, small hanging tail, and a clearly visible total of four rounded legs with the far-side legs slightly deeper mint. Flat mint #A5F3D3 and details plum #47203F, same polished minimal LittleLoop style as reference. Cheerful slow in-place walk loop. The camera follows so the root doesn't move laterally. At 1 left forefoot forward and right hind foot forward; 2 down and transferring weight; 3 opposite feet pass; 4 lifting the front right foot; 5 make contact front right foot forward with other hind foot forward; 6 down over opposite legs; 7 passing with opposite sides; 8 front left foot about to contact again. Keep the head and body profile identical, shifting the silhouette by only a tiny vertical bounce, with trunk relaxed.

### Paper-cut fox

> Full-body small rust orange fox facing right, standing gently on four short legs. Craft style: layered matte cut-paper shapes, sturdy rounding, cut interior shapes for the cream chest and cream tip of an enormous bushy tail, faint fibrous texture printed inside the shapes, deep berry eyes and nose. Fox's camera and paws are fixed in every square. Animate one continuous graceful swish of its fluffy tail behind it, from low left to visibly high left then back down. Tail always attached to the same rump and roughly same overall length. Keep fox and tail fully visible, body calm and smile steady. No layers casting shadows outside the fox. Simple silhouette with recognizable nose and pointed ears softened at tips.

The first pass had a nearly opaque background. The saved sheet came from a second pass using the first pass as its reference.

> Precise background extraction only. Keep every fox and the tail motion exactly as in the reference. Preserve the wide 2:1 canvas, all eight sprites, positions, sprite dimensions and equal 4 columns by 2 rows. Completely remove the neutral white paper across every gutter and outside every fox silhouette and render that as genuine zero-alpha RGBA transparency. Preserve the orange and pale cream paper texture only inside the animal silhouettes. Keep every fox pixel in place, including the tips of all tails and ears and the bottom of every foot. No shadows or background cream fill, no text, no grid lines. It is software-ready pixel transparency.

### Gouache rabbit

> Full-body soft gray-lilac rabbit, seated in side three-quarter view, two haunches, tucked forepaws, tiny rounded puff tail, matte hand-painted gouache with opaque shapes and finely stippled brush texture INSIDE the edge, pale blush inside its long ears, sleepy gentle plum face. Eight-frame single ear-perk reaction. Two relaxed floppy ears and near-closed eyes at first, near ear lifts as they notice something, then both ears perk straight up with rounded tips and the rabbit opens its eyes and smiles in the last two frames. Start to end only, end at attentive pose. Face, body, feet and tail stay at the same positions and scale. No new marks, external paint flecks or floor.

### Pixel-art turtle

> Full-body tiny friendly turtle facing right, clear lightly curved domed teal shell with dusty lilac patches, mint-green skin, four stub feet, little tail, tiny simple warm face. Style is authentic pixel-art sprite: purposeful square block pixels, consistent pixel pitch, approximately 48 by 48 logical pixels per cell enlarged cleanly, no gradients or antialiasing, limited eight-color palette. One gentle hide-and-peek loop with shell planted in the same place and size: head all the way out, dips, pulls halfway into shell, eyes just inside shell opening, peeks out nose first, half-extends, fully extends and smiles, and rests. The shell is a stable shape and the little feet stay grounded; the action is mainly the head. Body and tail fit inside every frame and maintain the same sprite scale.
