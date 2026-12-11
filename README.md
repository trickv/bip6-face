# bip6-face — "GLX Gears"

An old-school-Linux Zepp OS watchface for the Amazfit Bip 6 (390×450 AMOLED),
in the classic X11 `misc-fixed` 10x20 bitmap font. Three layouts, picked by
day of week:

- **Monday: v9n consulting** — a light, minimal face in the
  [v9n.us](https://v9n.us) design system: navy menu-bar ribbon with the
  wordmark, sans type, and rounded-chip steps/battery.
- **Tue–Fri: glxgears** — the green gear is the second hand (one revolution
  per minute, white marker tooth at 12 o'clock on the minute), with seconds
  in its hub, plus date, steps, battery %, and moon phase.
- **Saturday: xeyes** — the left pupil orbits with the seconds and carries
  the seconds number inside it; the right pupil is a minute hand in
  disguise. (A gravity-driven googly eye is impossible in a watchface:
  the 1.x watchface API has no sensor access, and apiVersion 2.0+ removes
  the hm* globals — verified on-device, see branch `probe-api2`. The real
  googly eyes live in the `xeyes-app/` Mini Program instead.)
- **Sunday: cowsay** — the cow says the time, seconds included.
- **Battery log**: on each wake, at most every 10 minutes, the face appends
  `unix_seconds,percent` to `battery.csv` in its /data (64 KB cap, then it
  starts over). The Battery Log app reads that file by relative path and
  uploads it with its own background readings; the two complement each
  other, because the app's background service can only write while the
  screen is off. For now the face shows a temporary debug line with the
  result of each write.
- **Night (19:00–07:00)**: Saturday and Monday switch to darker versions,
  picked when the face wakes. xeyes gets black eyes with dim grey pupils
  and dimmed digits; Monday becomes "v9n after hours", a dark navy page
  with a starfield and crescent in the ribbon and steel-blue digits.

## Layout

- `app.json` — Zepp OS project manifest (appType `watchface`, Bip 6 deviceSources 9765120 / 9765121 / 10158337)
- `app.js` — required app entry stub
- `watchface/index.js` — the face: background IMG, `IMG_TIME` for the clock, `TEXT_IMG` widgets bound to `data_type.STEP` and `data_type.BATTERY` (the OS updates them automatically)
- `gen_assets.py` — regenerates everything in `assets/bip6/` (gears background, digit sprites, labels, icon, preview) with Pillow
- `assets/bip6/` — generated PNGs
- `xeyes-app/` — bonus Mini Program: true xeyes, both pupils roll toward gravity via the accelerometer (apps get the `@zos` API that watchfaces can't have)
- `v9n-card-app/` — bonus Mini Program: v9n consulting business card — logo screen, then swipe right through QR codes (v9n.us, blog, vCard with cell number)
- `launch-clock-app/` — bonus Mini Program: launch countdown clock (see below)
- `battery-log-app/` — Mini Program: a background service, woken by a
  repeating alarm about every 15 minutes, appends the battery level to a
  file on the watch; the page uploads new readings and manual samples
  through the phone to watch-battery on yellow
  (https://watch-battery.yellow.v9n.us) when opened. The phone side only
  answers while the Zepp app is open on the iPhone. Zepp OS lets a service
  write files only while the screen is off or in always-on mode (official
  App Service guide), which is why the first probes, all run with the
  screen on, saw every write fail. It also uploads the watch face's own log,
  read by relative path (`../../../js_watchfaces/data/<face appId, 8 hex
  digits>/`). A Diag page shows the logger's state. Needs `app-side/config.js` (gitignored; copy
  `config.example.js`, password in
  `~/.config/watch-battery/ingest-password` on yellow).

## Build

```sh
npm i -g @zeppos/zeus-cli   # official Zepp OS CLI (needs Node)
python3 gen_assets.py       # only if you changed the art
python3 gen_version.py      # tiny on-face build stamp (git commit)
zeus build                  # produces dist/*.zab
```

## Install on the watch

1. In the Zepp phone app: Profile → Settings → About → tap the Zepp logo ~7 times to unlock **Developer Mode** (it appears under Settings).
2. `zeus login` (same Zepp account as the phone app), then `zeus preview` — prints a QR code.
3. Zepp app → Profile → your Bip 6 → Developer Mode → scan the QR. The face installs over Bluetooth; pick it in the watch's watchface list (long-press the face or Settings → Watchface).

No second device needed: `qr2png.py <terminal-capture> <out.png>` turns the
terminal QR into a PNG annotated with the app name, timestamp, and git
revision — save it to the phone's photo album and use the album picker inside
the Developer Mode scanner. Commit first so the revision stamp is clean.

Any commit that changes the watchface or an app should also bump that app's
version (`python3 bump_version.py <dir>`, or `all`), so the version zeus
prints — and qr2png.py bakes into the album PNG — identifies the build.

## Mini apps

The two bonus apps build the same way, each from its own directory:

```sh
cd xeyes-app && zeus build        # or: zeus preview for an install QR
cd v9n-card-app && python3 gen_cards.py && zeus build
cd launch-clock-app && npm install && zeus build   # needs @zeppos/zml
```

## Launch Clock

A T-minus / T-plus clock for watching a launch in person. Top to bottom:
wall clock (watch local time), mission, rocket · pad, the big countdown
board, NET and status, then four rows of the milestone timeline: the last
one passed (dim), the next one with its own countdown ("MECO in 1:05",
amber), and the two after that.

- **The board** is drawn after the KSC press-site countdown clock
  (1969-2014), from NASA photos: italic seven-segment digits of round
  bulbs (8 per segment, open corners, ~9.5° lean), a 9-bulb sign window
  (`-` lights its 5-bulb bar while counting down, `+` all 9 after T-0; no
  "T"), two-bulb colons near the top and bottom, and a window per digit. The
  real clock's blue cap and HOUR / MINUTE / SECOND band are left out as
  too busy on a 1-inch-tall screen. Hours are zero-padded and run to 99;
  further out a days group is added in front at a smaller size. With no
  launch selected it shows the real clock's idle face (digits dark, minus
  lit); while loading, one bar walks across a dark board. The board is
  always amber, as the bulbs were; a failed launch turns the NET line red.
  The real readout is ~117 bulbs wide, so the gaps between digits are cut
  to ~30% (keeping their rhythm) to fit 4.5 px bulbs on the 390 px screen.
  The sprites come from `gen_board.py`, which also writes the layout
  metrics to `utils/board.js`; rerun it after changing any look parameter.

- **Data**: the phone-side service (`app-side/`) pulls the public
  [Next Spaceflight](https://nextspaceflight.com) API: `/api/launches/` for
  the schedule, `/api/configs/` and `/api/pads/` to name the rocket (`r`)
  and pad (`p`). Only launches with a firm time are offered (NSF writes
  "sometime in December" as `23:59:59.0000xxZ`). NSF keeps its launch
  timelines behind sign-in, so the milestones come from
  [Launch Library 2](https://thespacedevs.com) instead: the LL2 launch
  with the closest NET within 6 h, same rocket preferred. LL2 allows about
  15 anonymous calls an hour, so timelines are cached 30 min. LL2 has
  timelines for SpaceX launches; most others show "no milestones".
- **Startup**: the refresh fetches only the schedule (rocket and pad
  names are saved on the phone for a week); milestones follow in a
  separate request, so the countdown never waits on Launch Library 2.
  Every phone download gives up after 20 s, and while loading the NET line
  names the current step.
- **Picking**: tap the mission name. "Auto" follows the next launch and
  holds it for an hour after T-0; a manual pick sticks until that launch is
  6 h gone. Space Coast launches have an amber line in the picker.
- **Accuracy**: the display flips on whole seconds. Each refresh pings the
  phone and, if the watch clock is more than 1 s off the phone's, corrects
  for it (shown as `Δ+1.4s` in the status line). The schedule refreshes
  every minute within 10 min of T-0 (picks up holds, recycles, and the
  actual liftoff time NSF swaps in), every 2 min within the hour, and
  less often further out. The phone remembers your pick and the last good
  launch list + timeline (Zepp app settingsStorage) and serves that copy
  when a fetch fails, so the clock keeps going with no cell signal at the
  Cape as long as the watch can still reach the phone over Bluetooth.
- **Screen**: stays on from T-15 min to T+15 min; tap the big clock to pin
  it on any time. If it does go dark, waking the watch reopens the app.
  Tap the status line to refresh now.

Bip 6 gotcha: importing `@zos/storage` in a page blanks that page (the
module fails to load, status bar stays up, no error anywhere). Found with
probe pages on 2026-12-03; `@zos/display`, `@zos/fs`, `@zos/router` and ZML
all load fine. Hence no watch-side storage; see `utils/device.js`.

Test without a watch: `node --no-warnings test/smoke.mjs` (formatter checks
plus a live API pull) and `TZ=America/New_York node --no-warnings
test/sim.mjs [nsf-id]` (runs the real pages and side service against
mocked `@zos` APIs and prints the screen at moments around T-0). Add
`SIM_FRAMES=<dir>` to save each frame, then `python3 test/render_frames.py
<dir>` draws them as 390x450 PNGs with the real sprites.

## Tweak

Edit colors/layout in `gen_assets.py` + coordinates in `watchface/index.js`, rerun the two build steps.
