# SilidSense design notes

## Logo

**Story.** *Silid* is Tagalog for "room" (*silid-aralan*, classroom); *sense* is what the device does.
The mark is a classroom door on its threshold, with a thermometer cut into it reading high:
**the room itself tells you how hot it is.** Three parts, one sentence:

| Part | Shape | Says |
|---|---|---|
| The silid | white arched door | the classroom |
| The sense | thermometer cut into the door, yellow reading | it measures the heat |
| The base | white threshold step | a real place you walk into |

The arch with its step also reads a little like an alert bell, which suits a heat-alert app.

**Colours** (the same as the app, `app/src/components/theme.ts` and `app/src/lib/heatIndex.ts`):

| Role | Hex | Where else |
|---|---|---|
| Tile, cut-outs | `#C2410C` burnt orange | `colors.primary` |
| Door, threshold | `#FFFFFF` | |
| Reading | `#FACC15` caution yellow | the "Caution" heat level |
| Wordmark ink | `#1C1917` | `colors.ink` |
| Paper (email header) | `#FFF7ED` | `colors.bg` |

**Files.** `app/assets/brand/silidsense-logo.svg` is the only source. After changing it, run
`cd app && node assets/brand/render.mjs` (needs Playwright with Chromium) to make every size:

| Output | Size | Use |
|---|---|---|
| `assets/icon.png` | 1024, full square | Expo icon, store listing (launchers apply their own mask) |
| `assets/android-icon-foreground.png` | 1024, transparent | adaptive icon; mark inside the 66% safe circle |
| `assets/android-icon-background.png` | 1024 | adaptive icon, solid tile colour |
| `assets/android-icon-monochrome.png` | 1024, transparent | Android themed icons |
| `assets/splash-icon.png` | 1024, transparent | splash, shown at 200 dp on the tile colour |
| `assets/favicon.png` | 48 | web preview only |
| `assets/brand/silidsense-mono.svg` | vector | one-colour mark for print, stickers |
| `assets/brand/silidsense-lockup.svg` / `.png` | 1200 × 320 | mark + wordmark for documents and slides |
| `assets/brand/email-header.png` | 1200 × 240 (shown at 600 × 120) | email header; also served from the Storage bucket `brand` for the emails |

`assets/brand/concepts/` keeps the rejected concepts (A house, B first door, C window) for the record.

**Wordmark.** "Silid" in ink, "Sense" in burnt orange, one word, Inter Display Bold (falls back to Roboto).
Placed to the right of the mark; the gap is 28% of the mark's height, and the text is vertically centred on it.

**Clear space and size.** Keep clear space around the tile of at least a quarter of its width.
Smallest use: 24 px on screen, 8 mm in print. Do not recolour the parts, add outlines, shadows or
gradients, put letters inside the tile, or rotate it. On a photo or a dark background use the tile
version as is, or the one-colour mark in white.

**Changing the app icon or splash needs a new app build** (they are native resources); an over-the-air
update does not change them.

## Emails

`supabase/templates/make.mjs` builds the Auth emails from one layout: paper background `#FFF7ED`,
the email header, a white card (16 px radius) with a 22 px bold title, 16 px body text `#44403C`,
one burnt-orange button or a dashed-border code box, and a small grey footer with the RA 10173 note.
If the header image changes, re-upload it to `brand/email-header.png` (Storage) as well.
