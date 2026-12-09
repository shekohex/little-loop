# LittleLoop Play Store art

Open the [Egyptian Arabic contact sheet](out/ar/contact-sheet.png) or the
[English contact sheet](out/en/contact-sheet.png) to review the eight phone
frames and the feature graphic. The gallery starts with the child’s library,
player and offline playback. It then shows how parents add, approve and
arrange clips, set a viewing limit and protect grown-up settings.

## Art direction

Frame 1 was rendered three ways in both languages. **Storybook** uses a plum
cover, a centered phone and a loop that echoes the elephant’s trunk.
**Paper** uses a cream cover and a tilted mint field. **Ribbon** uses a butter
cover, an angled lavender band and a headline aligned to the reading edge.
Storybook carried the clearest hierarchy at gallery thumbnail size. Its
contrast draws the eye to the album tiles and the simple arch adapts to the
lighter colors used in the following frames. The elephant and chick sit at
the edges, with Arabic ornament placement mirrored.

The template uses the app’s plum, cream, mint, butter and lavender, its
existing mascot artwork and the OFL-licensed Nunito and Baloo Bhaijaan 2 fonts
from `apps/client/assets`. Chromium shapes and positions the headlines as
HTML text with an explicit language and reading direction.

## Render

Run the following from this directory with Node 22 or later.

```sh
npm ci
npx playwright install chromium --only-shell
./render
```

Edit [copy/ar.json](copy/ar.json) or [copy/en.json](copy/en.json) to change the
headlines, their line breaks or their capture paths. Capture paths are
relative to the repository root. The optional `trim` pair is the number of
pixels to remove from the top and bottom of the original. The artwork and color
assignment for each story beat are in [render](render). The layout lives in
[templates/store.css](templates/store.css).

Render the frame 1 style comparisons into a scratch directory.

```sh
./render --directions /tmp/littleloop-art-directions
```

## Fastlane handoff

Run the following from the repository root after regenerating the listing text
and icon. The final step copies the feature graphics over the defaults created
by the listing lane. Use a clean phone screenshot destination or remove any
superseded captures there before copying, so each listing has exactly eight.

```sh
art=design-handoff/LittleLoop/store-art/out
metadata=fastlane/metadata/android

for store_locale in ar en-US; do
  art_locale=${store_locale%%-*}
  images="$metadata/$store_locale/images"
  mkdir -p "$images/phoneScreenshots"
  cp "$art/$art_locale/phone/"*.png "$images/phoneScreenshots/"
  cp "$art/$art_locale/feature-graphic.png" "$images/featureGraphic.png"
done
```

Keep each contact sheet out of the upload. The release pipeline uses
`ar` for Egyptian Arabic and `en-US` for English.
[Play listing languages](https://support.google.com/googleplay/android-developer/answer/9844778?hl=en)

## Store dimensions

- **Play phone** has eight 1080 × 1920 portrait RGB PNGs per locale. Google
  accepts two to eight phone images, with each side between 320 and 3840 px
  and a maximum 2.3:1 side ratio. The 9:16 canvas meets the 1080 px portrait
  recommendation guidance. The thin phone outline is generic and surrounds
  a real, undistorted app capture. Google recommends minimizing device imagery.
  [Play preview assets](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)
- **Play feature graphic** has a 1024 × 500 RGB PNG per locale. The slogan
  and the mascot composition are set in from the edges for Play’s crop zones.
  [Play feature graphic](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en#feature_graphic)
- **Play tablets** need real large-screen captures for the 7-inch and 10-inch
  galleries. The supplied store-flow captures are phone-sized, so tablet
  assets are deferred until the true layouts can be captured.
  [Play large-screen screenshot guidance](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)
- **App Store later** accepts large Dynamic Island / 6.9-inch class portrait
  sizes of 1320 × 2868, 1290 × 2796 or 1260 × 2736. The large Face ID /
  6.5-inch class accepts 1242 × 2688 or 1284 × 2778. Use fresh iOS captures
  when the app is built and check Apple’s required display classes at submission.
  [App Store Connect screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)

## Capture and review

The [capture inputs](captures) come from the Android store APK 0.1.0 (3) in
Local mode on an Android 16 Pixel 8 emulator.
The demos use two short, original animations made with LittleLoop’s elephant
and chick artwork. The animations were imported through the app and played on
the child side. The publishing and album arrangement frames show those same
clips as real drafts and published items. The setup used an unnamed demo
profile, and the parent gate was captured before entering any digits.

Frame 03 retains the Android status bar so airplane mode is visible. The
other frames crop the status bar from the top. All frames preserve the
captured layout and aspect ratio.

Playback continued after `settings get global airplane_mode_on` returned
`1` in each locale. Android logged Media3 player initialization and
`Creating an asynchronous MediaCodec adapter for track type video`.

For the submission build, give the Egyptian Arabic copy a native-speaker
read and check the two contact sheets against the current screens. If a
screen changes, recapture that frame in both locales and point the copy files
at the replacements.
