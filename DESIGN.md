# SilidSense design notes

## App direction (approved by the owner 2026-12-31)

**Who.** Teachers in a hot classroom and the school admin, on Android phones, often in bright light, not
technical. Students read the classroom screen.

**The two questions.** Teacher: "How hot is my room?" and "What do I do?" Admin: "Which room needs me?"
and "Are all devices working?"

**Idea and signature.** The classroom thermometer and the school's own words *Hayo, Hinay, Hinga, Hinto*.
Each room is a thermometer on its side, with a notch where alerts begin, then one sentence with the
classroom screen's tip and the distance to the alert. A "door sign" (a big level-coloured block) was the
other candidate; it shows the level but not how close the room is to alerting.

**Colour.** Warm colours belong to the heat scale only. The old shade blue sat inside that scale, so
every button looked like a warning; everything you tap is now a cool "shade" blue.

| Token | Hex | From | Job | Contrast on wall / white |
|---|---|---|---|---|
| `bg` | `#F3F7F8` | whitewashed wall | page | |
| `ink` | `#132A33` | blackboard slate | text | 13.8 / 14.9 |
| `muted` | `#4D636D` | chalk dust | secondary text | 5.9 / 6.3 |
| `primary` | `#0B5C75` | shade | buttons, links, tabs | 7.0 / 7.5 (white on it 7.5) |
| `ok` | `#126B3A` | | all fine | 6.1 / 6.6 |
| `danger` | `#B42318` | | heat alert, remove | 6.1 / 6.6 |
| `lineStrong` | `#7A8F99` | | control borders | 3.1 / 3.4 |

Heat colours stay as on the classroom screen; text on green is now dark (5.2:1, white was 3.3:1).

**Type.** The phone's own Roboto; readings heavy and tabular.

**Layout.** One column. Lists are rows with lines and page parts are
sections divided by lines; a card only for the room you are in and for things that need action.

```
Room 204                        43.0 °C
Hinto · Danger
(●█████████████████|██░░░░░░░)
                  Alert at 42°
Water break, cool down. 1.0 °C over the alert.
```

**Rules.** No warm colour on a button. No decorative motion. No state shown by colour alone.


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

**Colours** (the app's, `app/src/components/theme.ts`; the reading's yellow is the Caution level):

| Role | Hex | Where else |
|---|---|---|
| Tile, cut-outs | `#0B5C75` shade blue | `colors.primary` |
| Door, threshold | `#FFFFFF` | |
| Reading | `#FACC15` caution yellow | the "Caution" heat level |
| Wordmark ink | `#132A33` | `colors.ink` |
| Paper (email header) | `#F3F7F8` | `colors.bg` |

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
| `assets/brand/email-header.png` | 1200 × 240 (shown at 600 × 120) | email header; served to the emails from the Storage bucket `brand` as `email-header-blue.png` |

`assets/brand/concepts/` keeps the rejected concepts (A house, B first door, C window) for the record.

**Wordmark.** "Silid" in ink, "Sense" in shade blue, one word, Inter Display Bold (falls back to Roboto).
Placed to the right of the mark; the gap is 28% of the mark's height, and the text is vertically centred on it.

**Clear space and size.** Keep clear space around the tile of at least a quarter of its width.
Smallest use: 24 px on screen, 8 mm in print. Do not recolour the parts, add outlines, shadows or
gradients, put letters inside the tile, or rotate it. On a photo or a dark background use the tile
version as is, or the one-colour mark in white.

**Changing the app icon or splash needs a new app build** (they are native resources); an over-the-air
update does not change them.

## Emails

`supabase/templates/make.mjs` builds the Auth emails from one layout: paper background `#F3F7F8`,
the email header, a white card (16 px radius) with a 22 px bold title, 16 px body text `#2F4650`,
one blue button or a dashed-border code box, and a small grey footer with the RA 10173 note.
If the header image changes, upload it to the `brand` bucket under a new name and update `HEADER` in `make.mjs`, so cached copies are not shown.
