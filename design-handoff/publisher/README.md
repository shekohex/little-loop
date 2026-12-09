# Shady Khalifa · Google Play developer profile

The publisher art takes its charcoal and light gray from [Shady Khalifa’s personal site](https://shadykhalifa.me/). The banner uses three softly lit tiles to suggest an app collection. The mockup shows the publisher above the LittleLoop listing using the app’s existing Play Store icon.

## Palette

| Color | Hex | Use |
| --- | --- | --- |
| Charcoal | `#363C46` | Primary icon background, light variant lettering, and dark banner tile |
| Light gray | `#DFDFE0` | Light variant background and banner field |
| Off-white | `#F7F5F0` | Monogram on charcoal |
| Muted amber | `#BE9569` | Accent under the monogram and small banner tile |
| Black | `#000000` | Neutral from the site palette |
| White | `#FFFFFF` | Light storefront mockup |

Muted amber adds warmth to the cool grays. Its low saturation and small area give colorful app icons room to stand out.

## Icon variants

- **Charcoal** uses off-white lettering and has the strongest contrast of the three.
- **Light gray** reverses the light and dark values for an option closer to the site’s light theme.
- **Amber detail** keeps the primary icon’s high-contrast lettering and adds a small accent beneath the `k`.

## Regeneration

- Set lowercase `sk` in [Nunito](https://fonts.google.com/specimen/Nunito) at weight 820 and size 320 px on a square 512 px artboard. Tighten the pair by 9 px and center the drawn glyphs, which occupy about 309 × 232 px. For the amber variant, center the glyphs at (251, 247) and add a 49 × 21 px pill at (354, 384). Render at 4× and downsample. Leave the export’s corners square so the storefront can apply its own mask.
- Build the banner on a 4096 × 2304 sRGB artboard. Use a diagonal gray gradient from `#EEEDEF` through `#DFDFE0` to `#CBCCD1`. Start with the pale landscape tile at (1800, 612), 776 × 632 px, the amber square at (1994, 1314), 316 × 316 px, and the charcoal portrait tile at (2410, 717), 774 × 901 px. Round the tile corners to 136, 82, and 142 px respectively. Put shallow inset panels on the two larger tiles and cast the shadows down and right. Scale the group to 94% around (2492, 1121), then move it 20 px down. Keep the lower left open for the profile overlay.
- Export the primary PNG as 8-bit RGBA with alpha at 255 throughout. Export the alternate PNGs as opaque RGB and the fallback as JPEG at approximately 95% quality. Export the banner as an RGB JPEG at approximately 92% quality. Keep each upload image under 1 MB. Google lists the developer icon as a 32-bit PNG in its [profile asset requirements](https://support.google.com/googleplay/android-developer/answer/9873827).
- Rebuild the preview with centered header crops at 3.49:1 and 1.65:1. Use [Inter](https://fonts.google.com/specimen/Inter) for the storefront labels, the [LittleLoop store icon](../../fastlane/metadata/android/en-US/images/icon.png) for the app listing, and literal 48 × 48 px swatches for the three publisher icons. The preview is a mockup of the two crops.
