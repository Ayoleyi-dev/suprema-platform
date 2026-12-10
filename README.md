# Suprema Livestock & Genetics: Interactive Platform

A web platform and local backend for **Suprema Livestock & Genetics** (Lagos, Nigeria), with three experiences in one app:

| Mode | Who it's for | What it does |
|---|---|---|
| **Customer Storefront** | Buyers, diaspora owners, breeders | Showroom + smart checkout, Share-a-Ram group-buy, Agro-Store (retail / B2B), Elite Genetics & AI stud registry, Champion Cam owner portal |
| **Reception Kiosk** | Walk-in customers at the front desk | Oversized tablet catalogue, 30-second reserve, cashier code + QR, auto-reset |
| **Suprema Command** | Founder, managers, back office | KPIs, herd doughnut, live order/split/AI feed with status toggles, maternity ward, QR passports, staff permissions, agro-stock accountability |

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
| `.\start.ps1 -Lan` | You want to use a phone or tablet on the same Wi-Fi as the kiosk (prints its URL) |
| `.\start.ps1 -Port 8080` | Port 8000 is taken |
| `.\start.ps1 -NoBrowser` | You'll open the browser yourself |

Requirements: Windows with Python 3.10+ (`py`, `python` or `python3` on PATH). Press **Ctrl+C** to stop.

Direct links: `/#/storefront/showroom`, `/#/kiosk`, `/#/command`, API docs at `/docs`.

---

## Dual-mode: live API or static demo

On load, `public/app.js` pings `/api/health`:

- **Live API Connected** (green dot in the footer): every order, group-buy split, AI booking, wholesale request, maternity stage change and stock adjustment is written to SQLite (`suprema.db`). Suprema Command auto-syncs every 5 seconds, so a reservation made on a tablet kiosk appears on the laptop dashboard.
- **Online Static Demo Mode** (gold dot): with no backend (GitHub Pages, `file://`), the same operations run against `seed_data.js` plus `localStorage`, using the same validation rules and data shapes. Changes survive reloads in that browser.
- If the server stops mid-demo, the app switches to static mode automatically, carrying over the last synced data, and shows a notice.
- Add `?static=1` to any URL to force static mode, for example to show the GitHub Pages behaviour locally.

`public/seed_data.js` is the **single source of truth**: `backend/seed.py` loads the same file into SQLite, so both modes always start identical.

**Assets:** served from this machine or the local network (localhost, LAN IP or `file://`), the page loads pinned copies of Tailwind, Lucide, Chart.js, the QR generator and the fonts from `public/vendor/`, so venue Wi-Fi can't stall it. When hosted elsewhere, it loads them from the CDNs and falls back to the vendor copies automatically.

---

## Suggested 6-minute demo run-of-show

1. **Showroom:** filter to *Event Ready* and *70kg+*, then open **SUP-014 Balami Prime Ram**. Switch the photos *Full Profile → Face & Horns → Scale Proof* (the digital scale counts up to 78.0 kg). Choose *Slaughtered, Cleaned & Hygienically Packaged*, pick a 2-hour window, use **Demo autofill** and **Confirm Order** to get a printable receipt with a QR code.
2. Click **See it in Suprema Command**. Revenue has jumped and the order is at the top of the live feed. Toggle it *Pending → Dispatched*.
3. **Currency:** switch to **GBP**. Every price in the app converts, which matters for diaspora buyers.
4. **Share-a-Ram:** pick an animal and 6 shares, then click **Fill sample Lagos group** and **Create Shareable WhatsApp Split**. Show the WhatsApp invite preview and copy the `suprema.ng/split/…` link.
5. **Agro-Store:** show the Salt Lick story (imported ₦40,000 vs Suprema ₦10,000, save 75%). Toggle **B2B Farm Wholesale** and request a monthly auto-restock.
6. **Genetics & AI:** show the biosecurity banner, then **Book In-House Vet AI Session**. The straw count drops live.
7. **Champion Cam:** show Chief Adewale's live treadmill feed, then **Switch to Bay 2**, then the weight, stamina and salt-lick charts.
8. **Reception Kiosk:** tap an animal, reserve with big tiles, and show the cashier code. With `-Lan`, do this on a phone and watch it land in Suprema Command.
9. **Command:** click any tag (e.g. **SUP-F112**) to open the **QR Digital Passport**, **Advance Stage** a pregnant ewe, and press **-1 Sale** / **+10 Restock** on the salt lick to show the stock log.
10. Before handing over: **Reset Demo Data** (click twice) restores the baseline.

---

## Architecture

```
backend/
  main.py          FastAPI app: REST API under /api/* + serves ../public on the same origin
  database.py      sqlite3 access layer (schema, transactions, JSON detail columns)
  seed.py          builds suprema.db from public/seed_data.js  (python seed.py [--if-empty])
  requirements.txt fastapi, uvicorn
public/
  index.html       app shell (header, mode switcher, all sections, overlays)
  styles.css       brand components, motion, camera simulation, print styles
  app.js           data layer (live API ⇄ localStorage engine) + all views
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
| GET / POST | `/api/group-buys` | List / create Share-a-Ram splits (reserves the animal, returns `suprema.ng/split/SUP-XXXX`) |
| PATCH | `/api/group-buys/{id}` | Split status |
| GET / POST | `/api/ai-bookings` | AI sessions (deduct banked straws) and waitlist sign-ups |
| PATCH | `/api/ai-bookings/{id}` | `Pending → Confirmed → Completed` |
| GET / POST | `/api/wholesale` | B2B auto-restock requests with tiered carton pricing |
| PATCH | `/api/wholesale/{id}` | `Pending → Contacted → Active` |
| PATCH | `/api/maternity/{id}` | Advance a female to the next ward stage |
| PATCH | `/api/agro-stock/{id}` | `{ "delta": -1 \| 10, "reason": "…" }` stock movement with audit log |
| POST | `/api/reset` | Restore the seeded dataset (Reset Demo Data button) |

Interactive docs: **http://localhost:8000/docs**.

Business rules enforced server-side (and mirrored in static mode): one reservation per animal (409 on a double-booking), stock can't go negative, AI sessions can't exceed banked straws, delivery dates can't be in the past, valid delivery windows and Lagos zones, and delivery fees and the ₦15,000 processing fee are computed by the server.

### Manual commands

```powershell
cd backend
.\.venv\Scripts\python.exe seed.py          # rebuild suprema.db
.\.venv\Scripts\python.exe main.py --port 8000 [--host 0.0.0.0]
```

---

## 360° view: 3D digital twin or real footage

Every showroom animal has a **360° View** tab (and a Photo / 360° toggle in the kiosk). With no footage it shows an illustrative 3D digital twin, built from the animal's breed and verified weight and clearly labelled as such. When Suprema films an animal (one slow 20-second lap at shoulder height, starting and ending at the face), turn it into a real drag-to-spin view:

```powershell
backend\.venv\Scripts\python.exe tools\make_spin.py SUP-014 walkaround.mp4
```

That animal's tab then shows "Real 360° walk-around" (`public/assets/img/spin/index.json` lists animals with footage).

---

## Deploy the static demo to GitHub Pages

Push to GitHub, then set **Settings → Pages → Source: GitHub Actions**. The included workflow publishes `public/`. With no backend there, the footer shows *Online Static Demo Mode* and everything still works, saved per visitor in `localStorage`.

---

## Image credits

Demo photography shows the matching breeds and comes from Wikimedia Commons (CC BY-SA 4.0 / CC BY 2.0). Replace it with Suprema's own herd photography before launch. Full attributions are in the app footer (**Photo credits & licences**) and in `public/seed_data.js → meta.image_credits`. If an image ever fails to load, the app substitutes a branded SVG illustration, so there are never broken-image icons. Fonts: Playfair Display & Plus Jakarta Sans (SIL OFL). Icons: Lucide (ISC). Charts: Chart.js (MIT). QR: qrcode-generator (MIT). 3D viewer: three.js r149 (MIT).
