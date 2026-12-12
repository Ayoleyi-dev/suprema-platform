# Suprema · Genetics • Livestock • Sports: Interactive Platform

A web platform and local backend for **Suprema Livestock & Genetics** and its sister arm **Suprema Sports & Arena** (Lagos, Nigeria), with three experiences in one app:

| Mode | Who it's for | What it does |
|---|---|---|
| **Customer Storefront** | Buyers, diaspora owners, breeders, fight teams | Showroom with Buy now or **Reserve & Hold (up to 50 days)** (2×2 compact grid and a bottom tab bar on phones), **doorstep delivery by Lagos LGA** (address auto-detects the LGA; the fee appears only in the order summary), Share-a-Ram for **2–10 households** (search and category filters, a live split summary, 2-step wizard on phones, optional account, remarks, and a **shareable split page** listing everyone in the split with a **demo Pay my share** flow: card, transfer or USSD, no money moves), **Buy & Raise** subscriptions (6–24 months), Agro-Store with Retail / Wholesale / Bulk pricing and pro equipment, Genetics & AI, **Ram Fighting & Sports** (fight slots with an optional **fight-week package**: hospitality suite, feeding, vet checks, treadmill gym and handler room; challenges, visiting-team hospitality, gym + live cam), About & social |
| **Reception Kiosk** | Walk-in customers at the front desk | Oversized tablet catalogue, Buy now or Reserve & Hold with a 1–50 day deadline slider, Buy & Raise intake, cashier code + QR, auto-reset |
| **Suprema Command** | Owner, managers, staff | One-click **View as** Owner / Manager / Supervisor / Receptionist / Geneticist / Farm Worker, each with its own panels and KPIs; live feed with status toggles; staff reports routed up the chain with Mark Reviewed; **CRM & Loyalty** (VIP Gold / Loyal Silver tiers, seasonal gift campaigns) |

Prices switch live between **NGN (₦)**, **GBP (£ = ₦2,050)** and **USD ($ = ₦1,620)**.

---

## Launch (one command)

```powershell
.\start.ps1
```

or double-click **`start.cmd`**. The launcher:

1. creates `backend\.venv` and installs FastAPI + uvicorn (first run only),
2. seeds `backend\suprema.db` if it does not exist,
3. starts the API and web app on **http://localhost:8000**, waits for `/api/health`, then opens the browser.

| Option | Use it when |
|---|---|
| `.\start.ps1 -Reset` | You want a clean slate (restores the seeded demo data) |
| `.\start.ps1 -Lan` | You want to use a phone or tablet on the same Wi-Fi as the kiosk (prints its URLs). The laptop browser opens on the network address too, so every QR code it shows opens the laptop and phone orders appear live in Command. It prefers the laptop's own Mobile Hotspot (192.168.137.1). Phones on mobile data can't reach it: for QR codes anyone can scan, open `http://localhost:8000` instead, which points the codes at the public site |
| `.\start.ps1 -Lan -LanIp 10.0.0.5` | The laptop has several networks and you want the browser on a particular one |
| `.\start.ps1 -Port 8080` | Port 8000 is taken |
| `.\start.ps1 -NoBrowser` | You'll open the browser yourself |

Requirements: Windows with Python 3.10+ (`py`, `python` or `python3` on PATH). Press **Ctrl+C** to stop.

**Tablets.** The layout is tuned for large touch tablets such as a Galaxy Tab Ultra or iPad Pro, in both portrait and landscape:

- All six storefront tabs fit across the screen.
- The animal pop-up keeps **Confirm Order** in reach.
- The kiosk's buttons and reserve sheet fit their boxes.
- Controls are finger-sized, and a tap doesn't leave cards lifted.
- Command's live feed shows each order's full details.

These rules sit at the end of `public/styles.css`. They only apply to touch screens and tablet widths, so phones and laptops keep their layouts.

Direct links: `/#/storefront/showroom`, `/#/kiosk`, `/#/command`, API docs at `/docs`.

---

## Dual-mode: live API or static demo

On load, `public/app.js` pings `/api/health`:

- **Live API Connected** (green dot in the footer): every order, group-buy split, AI booking, wholesale request, maternity stage change and stock adjustment is written to SQLite (`suprema.db`). Suprema Command auto-syncs every 5 seconds, so a reservation made on a tablet kiosk appears on the laptop dashboard.
- **Online Static Demo Mode** (gold dot): with no backend (GitHub Pages, `file://`), the same operations run against `seed_data.js` plus `localStorage`, using the same validation rules and data shapes. Changes survive reloads in that browser.
- If the server stops mid-demo, the app switches to static mode automatically, carrying over the last synced data, and shows a notice.
- Add `?static=1` to any URL to force static mode, for example to show the GitHub Pages behaviour locally.

`public/seed_data.js` is the **single source of truth**: `backend/seed.py` loads the same file into SQLite, so both modes always start identical.

**Assets:** the page always loads pinned copies of Tailwind, Lucide, Chart.js, the QR generator and the fonts from `public/vendor/`, wherever it is served (localhost, LAN IP, `file://` or GitHub Pages). It never waits on a third-party CDN, so a phone network that blocks or stalls one can't leave the page blank.

---

## Suggested 8-minute demo run-of-show

1. **Showroom:** read the plain-English hero and *The Suprema Difference* table. Open **SUP-014**, flip *Full Profile → Face & Horns → Scale Proof*, then **360° View** (real footage preview). Choose **Reserve & Hold**, tap *Christmas eve*, **Demo autofill**, and confirm: the receipt shows the 20% lock and the balance due on the day.
2. **Share-a-Ram** on a phone: Step 1 search or filter, pick an animal, choose any share count from 2 to 10, add the organiser (**Demo autofill organiser** ticks *Save my details*), **Next**, Step 2 shows the animal's photo; **Fill sample Lagos group** (with remarks) and **Create Shareable WhatsApp Split**.
3. **Buy & Raise:** pick *Young Exotic Goat*, *18 months*, *Champion Care*; the ready date and projected weight update live. **Demo autofill** and start the plan.
4. **Agro-Store:** watch the ₦40,000 bar get slashed and ₦10,000 lock in with *SAVE ₦30,000 (75% CHEAPER)*. Switch **Retail → Wholesale → Bulk**, drag the **Buy More, Save More** slider, and show the four pro equipment items. Switch to **GBP**: every price converts and totals still add up.
5. **Ram Fighting & Sports** (sister arm): check heavyweight slots (1 left), enter a ram, then try again to show *class full*; **Issue a Challenge** to *Dahomey Thunder*; book a Ghana/Togo team's stabling; **Gym & Live Cam** → **Book Gym & Fitness Session**.
6. **Reception Kiosk:** tap an animal → **Reserve & Hold**, drag the slider to 30 days → cashier code. Tap **Buy & Raise** for a front-desk intake.
7. **Suprema Command:** everything above is in the Owner feed. Click through **View as** roles: Receptionist (lookup "Dantata"), Farm Worker (tick *Pen A* salt lick: stock drops; **Draft from today's activity** → **Submit Report**), Supervisor (the report is in the inbox → **Mark Reviewed**).
8. **CRM & Loyalty** (Owner/Manager): top spenders, tier filters, **Send Seasonal Gift / Promo Offer** by WhatsApp or Email.
9. Before handing over: **Reset Demo Data** (click twice) restores the baseline.

---

## Architecture

```
backend/
  main.py          FastAPI app: REST API under /api/* + serves ../public on the same origin
  rules.py         pure business rules (volume pricing, holds, Buy & Raise, sports, CRM), mirrored by Rules in app.js
  database.py      sqlite3 access layer (schema, migrations, transactions, JSON detail columns)
  seed.py          builds suprema.db from public/seed_data.js  (python seed.py [--if-empty])
  tests/test_api.py  end-to-end API tests on a throwaway database
  requirements.txt fastapi, uvicorn
public/
  index.html       app shell (header, mode switcher, all sections, overlays)
  styles.css       brand components, motion, camera simulation, print styles
  app.js           data layer (live API ⇄ localStorage engine) + all views
  lightbox.js      full-screen photo viewer for every customer-facing photo
  seed_data.js     canonical dataset (animals, agro SKUs, studs, maternity, staff, history)
  assets/img/      breed photography (see credits below)
  vendor/          pinned Tailwind, Lucide, Chart.js, qrcode-generator, fonts
start.ps1 / start.cmd   one-command launcher
.github/workflows/pages.yml   deploys public/ to GitHub Pages (static demo mode)
```

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness + record counts (used for dual-mode detection) |
| GET | `/api/bootstrap` | Meta, animals, agro products, studs, maternity, staff roles, metrics |
| GET | `/api/dashboard` | Everything Command needs (orders, splits, bookings, wholesale, stock log, metrics) |
| GET / POST | `/api/orders` | List / create orders (animal or agro). Server computes all prices and reserves the animal or deducts stock |
| PATCH | `/api/orders/{id}` | `Pending → Dispatched → Completed` (Completed marks the animal Sold) |
| GET / POST | `/api/group-buys` | List / create Share-a-Ram splits (reserves the animal, returns a share link that opens the split, `…/#/split/SUP-XXXX`) |
| PATCH | `/api/group-buys/{id}` | Split status |
| POST | `/api/group-buys/{code}/pay` | Demo payment for one share `{ "share": 3, "method": "card" \| "transfer" \| "ussd" }` (409 if already paid; share 1 pays the organiser's share) |
| GET / POST | `/api/ai-bookings` | AI sessions (deduct banked straws) and waitlist sign-ups |
| PATCH | `/api/ai-bookings/{id}` | `Pending → Confirmed → Completed` |
| GET / POST | `/api/wholesale` | Wholesale / bulk requests (One-off, Weekly, Bi-weekly, Monthly) at 12% (10+) / 20% (50+) off |
| PATCH | `/api/wholesale/{id}` | `Pending → Contacted → Active` |
| PATCH | `/api/maternity/{id}` | Advance a female to the next ward stage |
| PATCH | `/api/agro-stock/{id}` | `{ "delta": -1 \| 10, "reason": "…" }` stock movement with audit log |
| GET / POST / PATCH | `/api/raise-plans` | Buy & Raise plans: starter + 6/12/18/24 months + care plan; server computes ready date, projected weight and costs |
| GET / POST / PATCH | `/api/sport-bookings` | Fight entries (weight class + live slot limits, 409 when full; optional `package_services`, `package_nights`, `package_handlers` priced by the server), spectator seats, gym sessions |
| GET / POST / PATCH | `/api/challenges` | Challenges against ranked contenders (must be in the same weight class) |
| GET / POST / PATCH | `/api/hospitality` | Visiting-team stabling, feeding, vet checks, gym access and handler rooms (quote per ram/handler per night) |
| GET / POST | `/api/reports` | Staff work summaries, auto-routed up the chain; `?role=` returns that role's inbox |
| PATCH | `/api/reports/{id}` | `{ "reviewed": true, "reviewer": "supervisor" }` (403 unless the reviewer is above the author) |
| GET | `/api/crm` | Customers merged by phone across every touchpoint, with loyalty tiers and campaign log |
| POST | `/api/crm/campaign` | Seasonal gift / promo offer by WhatsApp or Email to VIP Gold, all customers or Buy & Raise subscribers |
| POST | `/api/reset` | Restore the seeded dataset (Reset Demo Data button) |

Interactive docs: **http://localhost:8000/docs**.

Business rules enforced server-side (and mirrored in static mode): one reservation per animal (409 on a double-booking), stock can't go negative, AI sessions can't exceed banked straws, delivery dates can't be in the past, valid delivery windows and Lagos LGAs (20 LGAs in five silent fee tiers, ₦6,000–₦12,000; seeded orders keep their original zones), Share-a-Ram splits of 2–10 shares with the rounding remainder on the organiser's share, and delivery fees and the ₦15,000 processing fee are computed by the server. Also: Reserve & Hold deadlines of 1–50 days with a 20% lock (rounded up to ₦1,000), automatic volume discounts (5–9: 5%, 10–49: 12%, 50+: 20%), fight-class capacity and seat limits, and loyalty tiers (VIP Gold ₦500k+, Loyal Silver ₦200k+).

A database created by an older dataset version (`meta.seed_version`) is rebuilt automatically when the server starts, so an old `suprema.db` never serves half-upgraded data.

### Manual commands

```powershell
cd backend
.\.venv\Scripts\python.exe seed.py          # rebuild suprema.db
.\.venv\Scripts\python.exe main.py --port 8000 [--host 0.0.0.0]
cd ..
backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v   # API test suite (own server + temp DB)
```

---

## Photos and the 360° view

Every animal picture is a plain, light photo; nothing 360° loads with the page or inside cards. Tapping a picture's expand icon (or a small picture, such as a Share-a-Ram thumbnail) opens the photo viewer:
- it always opens on a photo;
- it shows the animal's photos with arrows, swipe and the keyboard.

**For a filmed animal:**
- **Two ways in.** The viewer also has a **360° View** button at the top and a last 360° slide. The animal's page has a 360° View tab, and the reception kiosk has a Photo / 360° switch.
- **When the footage loads.** It starts downloading in the background the moment the viewer, page or kiosk sheet opens, and shows only when someone taps 360° or reaches that slide. With Data Saver on, nothing downloads until they tap.
- **Freeing memory.** Leaving the 360° view, or closing the viewer, stops it and frees its memory.

**For everything else:**
- **Not filmed yet.** These animals show no 360° button, tab or slide.
- **Where the code lives.** The 360° viewer is in `public/viewer360.js`, loaded only the first time it's needed.

When Suprema films an animal (one slow 20-second lap at shoulder height, starting and ending at the face), turn it into a drag-to-spin view:

```powershell
backend\.venv\Scripts\python.exe tools\make_spin.py SUP-014 walkaround.mp4
```

That animal then gets its 360° button, slide and tab, labelled "Real 360° walk-around" (`public/assets/img/spin/index.json` lists animals with footage).

Options for imperfect clips:

| Option | Use it when |
|---|---|
| `--start 0.5 --end 7.5` | The camera pauses before or after the lap; only the lap is used |
| `--arc 240` | The clip covers less than a full circle; the view sweeps back and forth instead of jumping |
| `--keyframes "90:12,180:27,270:33"` | The camera circled unevenly; pins the Front / Right / Rear / Left stops to the right frames |
| `--reverse` | The camera moved from the animal's right side towards its left |
| `--fit contain` | Show frames whole on the dark studio background (automatic for portrait clips) |
| `--badge`, `--label` | Custom wording on the viewer |

`SUP-014` and `SUP-029` currently use AI-generated preview clips (labelled "Interactive 360° Preview"). Their source videos live in the git-ignored `raw_vids/` folder:

```powershell
backend\.venv\Scripts\python.exe tools\make_spin.py SUP-014 raw_vids\gemini_generated_video_132db7ab.mp4 --frames 36 --front-frame 0 --end 7.5 --fit contain --keyframes "90:12,180:27,270:33" --badge "Interactive 360° Preview" --label "Interactive 360° Preview · Drag to inspect (Suprema films each real animal in 20s on-site)"
backend\.venv\Scripts\python.exe tools\make_spin.py SUP-029 raw_vids\gemini_generated_video_8dac639f.mp4 --frames 30 --front-frame 12 --arc 240 --reverse --keyframes="45:0,-45:18,-90:24,-135:29" --badge "Interactive 360° Preview" --label "Interactive 360° Preview · Drag to inspect (Suprema films each real animal in 20s on-site)"
```

The About section's "Tour our clean indoor pens" card plays `public/assets/video/barn-tour.mp4`, a 0.9 MB web encode of a 360° camera clip (also kept in `raw_vids/`).

---

## Deploy the static demo to GitHub Pages

Push to GitHub, then set **Settings → Pages → Source: GitHub Actions**. The included workflow publishes `public/`. With no backend there, the footer shows *Online Static Demo Mode* and everything still works, saved per visitor in `localStorage`.

---

### Share-a-Ram links work on any phone

The link the organiser shares (WhatsApp or copy) carries the split itself: the animal, the amounts, and each person's name and LGA (never addresses or phone numbers). A friend who taps it sees the split page with everyone in it and can pay their share, even on a phone that has never opened the site. In the online demo each phone keeps its own payments; with the server running (`start.ps1 -Lan`), payments go to the shared database and appear in Command for everyone.

### Make sure the live site shows what's on your PC

1. Commit and `git push`. GitHub publishes in about a minute.
2. Run `python tools/check_live.py`. It checks the site can be reached, compares every file in `public/` with what the live site serves, and explains any difference (uncommitted changes, unpushed commits, GitHub still publishing).
3. The footer of every page shows its version (`Version 4d850bc · published …`; a copy opened from this PC says *local copy*), so you can compare a friend's phone with your PC at a glance.

Each deploy stamps the commit id into `index.html` (`?v=` on `app.js`, `styles.css`, `seed_data.js`, `lightbox.js`) and writes `version.json`, so phones never mix old and new files. GitHub lets phones keep a page for up to 10 minutes; pages that are already open check `version.json` every 3 minutes and show *A newer version of Suprema is available · Refresh*.

If a phone shows Safari's own "can't connect to the server" page with `ayoleyi-dev.github.io` in the address bar, the phone never reached GitHub, so no code ran yet: switch between Wi-Fi and mobile data, turn off VPN / iCloud Private Relay / content blockers, or join a hotspot that works. For a venue with no reliable internet, run `.\start.ps1 -Lan` and put phones on the laptop's Wi-Fi or hotspot: the QR codes then open the laptop itself.

## Brand logo

`public/assets/img/suprema-logo-3d.png` is the official logo (web-optimised) and `suprema-crest.png` / `.jpg` is its ram medallion, used for the header, kiosk, footer and favicon. They are generated from the full-resolution original kept in the git-ignored `raw_brand/` folder:

```powershell
python tools\make_brand_assets.py raw_brand\suprema-logo-3d.png   # needs Pillow
```

## Image credits

Demo photography shows the matching breeds and comes from Wikimedia Commons (CC BY-SA 4.0 / CC BY 2.0). Replace it with Suprema's own herd photography before launch. Full attributions are in the app footer (**Photo credits & licences**) and in `public/seed_data.js → meta.image_credits`. If an image ever fails to load, the app substitutes a branded SVG illustration, so there are never broken-image icons. Fonts: Playfair Display & Plus Jakarta Sans (SIL OFL). Icons: Lucide (ISC). Charts: Chart.js (MIT). QR: qrcode-generator (MIT).
