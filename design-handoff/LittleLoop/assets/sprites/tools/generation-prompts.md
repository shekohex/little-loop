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

## LittleLoop Classic

The nine new mascot sheets used the built-in image generator with transparent background enabled. Reference names below are PNGs from `apps/client/assets/illustrations/`. The four reused spike sheets keep their original prompts above.

### Shared Classic prompt

> Use case: illustration-story. Production transparent sprite sheet for LittleLoop (a preschool video app). The attached PNGs are character identity and color references, not compositions. Draw EXACTLY 8 successive animation cels, 4 columns x 2 rows, row-major, on a wide 2:1 PNG. Equal square cells on an EXACT evenly spaced grid. Each silhouette fully inside its own cell and separated from adjacent frames by generous genuinely transparent gutters. Shared invisible baseline near 83% of every square, identical camera and sprite scale, duplicate the same parts in place between frames. Preserve rounded flat house art, mint #A5F3D3 elephant, butter #FFE58A chick, plum #47203F facial lines, orange feet/beak/wing on chick, cream eye highlight. No gradients, texture, outlines around the overall silhouette, floor, shadows, panel borders, labels, captions, or checkerboard. Gentle expressions.

### elephant-oops

Identity references are `mascot-elephant-happy`.

> Action and frame order: Elephant stays seated with its two feet fixed. The head gives one very small side-to-side oops shake. Across the 8 poses: neutral with a tiny sheepish smile, head tips left, reaches left, crosses center, tips right, reaches right, comes back near center, settles with the same sheepish smile. The ear and trunk lean with the head very slightly. Keep the spine, feet, and size identical. Warm and reassuring. No frown, tears, shame, cheeks, or symbols.

### elephant-ear-flap

Identity references are `mascot-elephant-happy`.

> Action and frame order: One happy elephant ear flap with planted feet and unchanged curled trunk. Eight poses: ear at rest, scalloped near ear tilts outward, opens wider, comes forward, opens outward once more, comes forward, eases back, settles in the original soft smile. Draw all the motion in the broad left ear silhouette, let the tiny plum eye stay happy. No confetti or props.

### chick-wing-flap

Identity references are `mascot-chick-happy` and `mascot-chick-excited`.

> Action and frame order: Butter-yellow chick gently flaps its one visible attached orange wing with excitement. Eight poses: standing, wing lifts out slightly, wing up and clearly spread, wing sweeps back and down, wing clearly spreads up again, wing swoops down, wing folds, standing again. The wing connects to the same shoulder. Tiny delighted smile. Keep orange feet planted and same beak size. No sparks or marks.

The second pass used the first-pass sheet as the edit target and `mascot-chick-excited` as the identity reference. It produced the committed sheet.

> Keep the first image's original chick body, feet, face and layout. Animate its visible orange wing so it visibly flaps. Frame 1 folded wing. Frame 2 rotate wing up at shoulder. Frame 3 strongly raised with tip pointing diagonally up-left, the rounded wing tip extending a little past the yellow body silhouette, like a chick cheer. Frame 4 flaps down, wing angled down-left. Frame 5 raised again with the orange tip visibly outside the silhouette. Frame 6 flap down. Frame 7 mostly folded. Frame 8 folded. Keep one wing in every frame, attached to same shoulder. The second image is a chick identity reference. Preserve exact 4×2 contact sheet, 1774:887 aspect, square cel spacing, feet, body, palette, transparent RGBA canvas, and all other composition. Leave space within the cel for the raised wing.

### elephant-look-around

Identity references are `mascot-elephant-curious` and `mascot-elephant-happy`.

> Action and frame order: Seated mint elephant takes a curious look around. Pose 1 looks straight ahead, pose 2 pupils slide right, pose 3 gaze goes right and high, pose 4 looks up, pose 5 glances back left, pose 6 blinks, pose 7 gaze floats to center, pose 8 original face. Movements are localized to pupil, eyelid and brow and a little tilting of its curled trunk. Body silhouette, ear and feet stay steady. No objects.

### chick-bob

Identity references are `mascot-chick-happy`.

> Action and frame order: Loading icon readable at 96 px. The same butter-yellow chick does a tiny rhythmic bob without lifting its orange feet. Poses 1 tall, 2 slightly lowers, 3 lowers and gently tips forward, 4 bottom of bob roughly 12% lower, 5 starts to rise, 6 midway up, 7 tall, 8 tall and settled. Large clear shape, eye and beak, absolutely no shadow or other elements. Identical scale and framing. Draw the chick generously as much as 78% of each cell.

### elephant-cloud

Identity references are `mascot-elephant-curious` and `offline`.

> Action and frame order: A calm offline gesture. Show the entire two-footed seated mint elephant from the first reference with the small lavender cloud from the second reference just above and to the left of its ear, while it looks gently up at the cloud. The cloud is the ONLY prop, separate in the negative space, and stays in exactly the same place and scale, hovering a tiny amount. No plug, text, sound symbols, weather effects, or other shapes. Eight poses: gaze up, cloud gently drifts, upward glance follows cloud, relaxed blink, gaze back up, cloud eases back, return, settle. Preserve characteristic mint loop trunk and eye.

### elephant-shrug

Identity references are `mascot-elephant-gently-sad` and `mascot-elephant-happy`.

> Action and frame order: A reassuring gently sad seated elephant makes one small shrug. Feet stay fixed. Poses: neutral kind face, eyebrow lifts and ear lifts, ear and shoulders rise, trunk curl gives a small upward tilt, shoulders come back down, ear settles, small gently sad concerned face softens, hold settled face. Keep the expression mild and reassuring, no tears or symbols. Retain the silhouette, eye, plum scallop ear detail, raised curled trunk.

The second pass used the first-pass sheet as the edit target and `mascot-elephant-gently-sad` as the identity reference. It produced the committed sheet.

> Keep the original elephant and shrug poses. Change only the eight mouth expressions from smile to concern. In poses 1 and 2 use a short, nearly level, closed plum mouth. In the remaining six poses draw a small soft convex-down-looking frown, specifically an inverted U arc whose center is HIGHER than its two ends, as in the second attached image, no teeth and no tears. The final two frames should clearly read gently sad and sympathetic with this mouth and a lifted inner eyebrow. Preserve exact 4×2 contact sheet, 1774:887 aspect, square cel spacing, feet, shoulder movement, mint body, plum features, transparent RGBA canvas, and all other composition.

### chick-listening

Identity references are `mascot-chick-curious` and `mascot-chick-happy`.

> Action and frame order: One small butter-yellow chick tilts its head to listen. It plants the same orange feet. Poses: neutral, small tilt forward, a little more tilt, holds and looks attentively, soft blink, tilts gently toward center, near upright, original still pose. Keep the shoulder and wing and hip in place, minimal variation in size. Calm curious face. No sound marks, props or other characters.

### mascots-nuzzle

Identity references are `mascot-elephant-happy` and `mascot-chick-happy`.

> Action and frame order: Two mascots together in EVERY cell, facing one another: sitting mint elephant on the left, small butter-yellow chick on the right facing left, chick height exactly half of elephant in every frame. The elephant and chick give each other one gentle celebratory nuzzle. Across the eight cells: looking at each other with a small gap, chick leans toward elephant, elephant gently lowers its distinctive curled trunk to meet the chick, the trunk tip and small chick brow touch lightly, pause with both eyes softly closed, release contact, gentle mutual smile, reset. Keep elephant and chick feet grounded, body scale and placement consistent, pair completely inside each cell. No props, sprinkles, hearts, or text.

### Confetti burst

The builder draws the burst directly from UI-token colours. Six pairs of soft dots, rounded stars, and leaves spread from the centre and fade back to transparency across eight frames. Each pair shares a radial distance and opposite angles to keep the burst centred.
