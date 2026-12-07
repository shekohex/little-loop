# LittleLoop · design and product handoff

Start with [PRD.md](PRD.md), then [SCREEN-INDEX.md](design/SCREEN-INDEX.md). The PRD is authoritative for behavior; the screenshots are visual references, not a running app or exact text contract.

| Path | What's inside |
| --- | --- |
| [manifest.json](manifest.json) | Screen IDs and flows, exact source crops, named assets, provenance, dimensions and SHA-256 hashes |
| [tokens.json](tokens.json) | Colors, typography, direction, spacing, corners, touch targets and accessibility defaults |
| [design/screens/](design/screens/) | Original 01–20 approved-direction mockups cropped without redraw; 21–30 new continuation screens |
| [design/boards/](design/boards/) | Untouched source boards, including new settings and library extensions |
| [design/reference/](design/reference/) | Both icon explorations and the Arabic typography specimen |
| [assets/brand/](assets/brand/) | The selected reference plus an editable traced SVG, launcher/adaptive PNGs and PWA exports |
| [assets/illustrations/](assets/illustrations/) | Individual reusable artwork, plus its complete original atlas under design/boards |
| [assets/icons/](assets/icons/) | Named, editable Lucide SVG UI icons and license |
| [assets/fonts/](assets/fonts/) | Real Nunito, Rubik and Baloo Bhaijaan 2 font binaries and OFL license files |

## What is exact, and what is editable

Screens 01–20 are pixel crops of the five reviewed boards, not regenerated mockups. Screens 21–30 fill in the approved style's missing states. The isolated mascot/illustrations and the full-bleed launcher master are new exports in the same direction, not bit-identical redraws of every illustration inside the screenshots. Use the approved option-4 crop as the authority when comparing the new launcher master. The logo trace and UI icons are genuine SVG paths; painted artwork and screen mockups are PNG, not rasters wrapped in SVG. The English text and sample counters in boards are placeholders; the app defaults to Egyptian Arabic.

## Build order

1. Lock the core screen flow and tokens, then build onboarding and the one-video player against local fixtures.
2. Prove Google allowlisted sign-in, Expo return flow, persistent SQLite Durable Objects and private media range streaming on pinned self-hosted workerd and the real tunnel.
3. Add household albums, local downloads and the local parent gate; keep app access controls separate from the PIN.
4. Add publish/draft, import diagnostics and the admin dashboard. Validate one rights-cleared URL per provider separately; ship graceful failures and iPhone paste fallback.

This archive is a starting package for implementation, not evidence that the runtime, OAuth or importer is deployed.
