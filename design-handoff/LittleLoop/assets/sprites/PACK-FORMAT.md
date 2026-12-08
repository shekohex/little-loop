# LittleLoop sprite pack format

A sprite pack is a ZIP named `<id>-v<version>.zip`. Put the UTF-8 `pack.json` and each referenced static WebP atlas at the ZIP root. Use plain filenames without directories. Each file belongs in the ZIP exactly once.

```json
{
  "format": "littleloop.spritepack/1",
  "id": "littleloop-classic",
  "version": 1,
  "name": { "ar-EG": "ليتل لوب كلاسيك", "en": "LittleLoop Classic" },
  "author": "LittleLoop",
  "animations": {
    "elephant-yawn-sleep": {
      "atlas": "elephant-yawn-sleep.webp",
      "cell": { "w": 512, "h": 512 },
      "columns": 4,
      "frames": 12,
      "fps": 8,
      "playback": "once-hold",
      "anchor": { "x": 0.5, "y": 1 },
      "still": 11
    }
  },
  "slots": { "timesup.sleep": "elephant-yawn-sleep" }
}
```

- Give each pack a lowercase kebab-case ID and a positive integer version. Increment the version when publishing changed content under the same ID. Supply an Egyptian Arabic name, an English name, and an author.
- Each key in `animations` points to one atlas and its grid. Put the frames left to right, then top to bottom. Frame `i` starts at `(i % columns) * cell.w`, `floor(i / columns) * cell.h`. The canvas size is exactly `columns * cell.w` by `ceil(frames / columns) * cell.h`. Leave unused cells transparent.
- Set `fps` to a positive integer. Each frame takes `1 / fps` seconds. Repeat cells to hold a pose longer. `loop` wraps to the first frame, `once` completes after one pass, and `once-hold` continues displaying the last frame after one pass.
- `anchor` is a normalized point in the cell. For LittleLoop Classic, `{ "x": 0.5, "y": 1 }` places it at the bottom centre. The art has a consistent transparent inset around its planted feet. `still` is a zero-based frame index selected when motion is off and must be less than `frames`.
- The `slots` object maps app slot names to keys declared in `animations`. A pack can supply a subset; LittleLoop Classic supplies all 14 slots listed below.

| Limit | Maximum |
| --- | ---: |
| ZIP size | 20 MiB (20,971,520 bytes) |
| Animations | 32 |
| Atlas dimensions | 4096 × 4096 px |
| Frames per animation | 64 |
| Cell dimensions | 1024 × 1024 px |
| Frame rate | 60 fps |

## Classic slots

| Slot | Animation |
| --- | --- |
| `mascot.idle` | Elephant breathing and blinking |
| `mascot.wave` | Elephant waving its trunk |
| `timesup.sleep` | Elephant yawning and falling asleep |
| `celebrate.hop` | Chick hopping |
| `pin.wrong` | Elephant giving a sheepish head shake |
| `pin.success` | Elephant flapping its ear |
| `album.open` | Chick flapping its wing |
| `empty.state` | Elephant looking around |
| `loading` | Chick bobbing |
| `offline` | Elephant watching a small cloud |
| `error.generic` | Elephant giving a gentle shrug |
| `pairing.waiting` | Chick tilting its head to listen |
| `parent.done` | Elephant and chick nuzzling |
| `confetti.burst` | Soft dots, stars, and leaves |
