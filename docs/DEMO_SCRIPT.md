# Society Cart — 150-Second Video Demo Script (2m 30s)

## Pre-recording checklist (before hitting Record)

1. Load demo data in **one** of two ways:
   - Run `npm --prefix frontend run seed:demo` (requires `MONGODB_URI` in `backend/.env` or environment), **or**
   - Sign in as the Merchant and open **Today → Settings & demo data → Load demo data**.
2. Open 3 browser windows/profiles side by side (100% zoom, clean tabs):
   - **Window 1 — Resident 1 (`Priya Nair`, Flat `A-101`)**: `resident@demo.societycart.in` / `SocietyDemo2026!`
   - **Window 2 — Coordinator (`Vikram Iyer`)**: `coordinator@demo.societycart.in` / `SocietyDemo2026!`
   - **Window 3 — Merchant (`Ramesh Gupta`)**: `merchant@demo.societycart.in` / `SocietyDemo2026!`
   - *(Keep an incognito window ready for **Resident 2 (`Rani Kapoor`, Flat `A-102`)**: `resident2@demo.societycart.in` / `SocietyDemo2026!`)*

> Keep demo **Round #3 (`Weekly Society Round (Demo)`)** **Open**. Before the demo starts, the society already has **20 kg of Basmati Rice** (`4` × 5 kg packs from `B-201`, `B-202`, `C-301`) — just **5 kg away** from the `25 kg` wholesale tier drop (`₹500/pack → ₹470/pack`, `₹100/kg → ₹94/kg`).

---

## Click-by-click timeline (150 seconds)

### 0:00 – 0:20 · Resident 1 sends a messy Hinglish list in Chat
- **Click**: In **Window 1 (Priya · Flat A-101)**, go to **Chat**.
- **Type & send**:
  `bhaiya 5 kg atta, 2 kg cheeni, 2 kg urad dal aur 1 kg cardamom`
- **Say**: *"A resident doesn't search 50 product pages—she drops a messy Hindi-English message right in society chat."*
- **Expected on-screen result**:
  - Whole Wheat Atta crosses `25 kg` (`23 kg → 28 kg`) and unlocks `₹56/kg`.
  - Whole Wheat Atta (`5 × 1 kg`), Sugar (`2 × 1 kg`), and Urad Dal (`2 × 1 kg`) match automatically into Priya's bag.
  - `Cardamom` (not in the store's catalogue) is NOT blocked or dropped—it joins **"Waiting for store"** (`unlisted`) so nothing is lost.

### 0:20 – 0:40 · Second resident orders and the live tier price drops for everyone
- **Click**: Switch to **Incognito Window (Rani · Flat A-102)** → open **Chat** (or **Orders**).
- **Type & send**:
  `basmati rice 10 kg`
- **Say**: *"Neighbours pool demand into one order. When a second flat adds 10 kg of Basmati Rice, total society demand crosses 25 kg—and everyone's live price drops instantly."*
- **Expected on-screen result**:
  - Basmati Rice jumps from `20 kg` to `30 kg` (passing the `25 kg` bulk tier).
  - Live price drops from **₹100/kg (₹500 per 5 kg pack)** to **₹94/kg (₹470 per 5 kg pack)**.
  - Celebration banner appears: **`Society unlocked ₹94/kg (₹470 per 5 kg pack) on Basmati Rice`**.
  - Both Priya/existing flats and Rani immediately see green savings per line.

### 0:40 – 1:00 · Coordinator closes the round and reviews Master & Flat-wise lists
- **Click**: Switch to **Window 2 (Coordinator · Vikram)** → **Dashboard** → click **Compile round** → switch to **Round view**.
- **Say**: *"At cut-off, the society coordinator locks tier prices with one click and gets two views: one consolidated buying list for the shop, and exact flat-wise delivery bills."*
- **Expected on-screen result**:
  - Round #3 locks (`Closed`), freezing Basmati Rice at `₹94/kg` (`₹470/pack`) and Atta at `₹56/kg`.
  - **Master list by category** shows total kg/L/packs, dual rates, and savings per item.
  - **Pending store confirmation** displays waiting unlisted requests (`Forest Honey`, `Kashmiri Almonds`, `Cardamom`).
  - **Flat-wise delivery list** lists each flat's items cleanly with CSV **Export** available.

### 1:00 – 1:18 · Merchant lands on the Today screen (Hindi / Telugu / English ready)
- **Click**: Switch to **Window 3 (Merchant · Ramesh Gupta)** → **Today** tab (the default merchant landing screen). Point out the top greeting (**"Namaste, Ramesh"**) and language dropdown (`English / हिन्दी / తెలుగు`).
- **Say**: *"For the local kirana owner, Society Cart opens on Today—a single daily cockpit showing cash & UPI collections, pending deliveries, closing countdowns, low stock, Udhaar reminders due, and weekly profit."*
- **Expected on-screen result**:
  - Greeting banner: **`Namaste, Ramesh`**.
  - **Today's collections** card shows Cash + UPI + Khata payments received today.
  - **Pending deliveries** shows **Greenview Residency (Demo)** (`Closed` round waiting to pack) plus public store order status.
  - **Low-stock items** highlights **Sugar** and **Tomatoes** (with `Demo` labels visible on all seeded records).
  - **Udhaar & reminders due** shows total outstanding (`₹6,820`) and top 3 overdue customers (**Lakshmi Devi**, **Suresh Sharma**, **Rajesh Nair**).

### 1:18 – 1:32 · Reorder list & Insights Unmet Demand
- **Click**: On **Today**, click the **Reorder summary** card → review **Reorder** table → click **Insights** tab and scroll to **Unmet demand**.
- **Say**: *"Instead of guessing wholesale orders, the shopkeeper sees exact shortfalls rounded to supplier packs—and unmet demand tells them which missing items residents actually asked for."*
- **Expected on-screen result**:
  - **Reorder list** computes shortfall vs stock + 10% buffer (`Sugar`, `Tomatoes`) with estimated wholesale cost and a one-tap **Share on WhatsApp** purchase order.
  - **Insights** displays real week revenue, margin %, 6-round revenue bar chart, and **Unmet demand** ranked by flats requesting (`Forest Honey`, `Kashmiri Almonds`, `Cardamom`) with **Add to catalogue** buttons.

### 1:32 – 1:52 · One voice Khata entry with confirmation card
- **Click**: Open **Khata** tab → click **Dictate** (microphone button) and speak clearly *(or type in "Describe entry" if mic is off)*:
  `Suresh Sharma paid 500 rupees` *(Hindi alt: `Suresh Sharma ne 500 diye`)*
- **Say**: *"No silent writes on money: voice entries use Sarvam transcription + Groq extraction, then pause on a confirmation card before touching the ledger."*
- **Expected on-screen result**:
  - Voice / AI fills `Record payment`, `₹500`, customer matched to **Suresh Sharma (`A-104`)**.
  - Confirmation card appears: **`Record payment of ₹500 for Suresh Sharma?`**
  - Click **Confirm** → Suresh Sharma's balance decreases by `₹500` and Daybook automatically records today's Khata receipt without double counting.

### 1:52 – 2:06 · One WhatsApp Udhaar reminder in the customer's language
- **Click**: In **Khata → Reminders due** *(or directly on **Today → Udhaar & reminders due**)*, click **Remind** next to **Lakshmi Devi** (`22 days` overdue, Telugu preference) or **Suresh Sharma** (`28 days` overdue, Hindi preference).
- **Say**: *"With one tap, a polite reminder opens in WhatsApp in the customer's own language—complete with a prefilled UPI payment link. The owner always stays in control and hits Send."*
- **Expected on-screen result**:
  - Opens `https://wa.me/91...` prefilled with polite Telugu/Hindi balance message (`नमस्ते Suresh Sharma, Ramesh Kirana...`) and `upi://pay?pa=ramesh.kirana@okicici&...`.
  - Optional: click **Mark reminded** to log `reminded today`.

### 2:06 – 2:18 · Store QR link & printable counter poster
- **Click**: Return to **Today** → scroll to **Store link & QR poster** card → click **Download printable poster**.
- **Say**: *"Every kirana also gets a zero-login storefront link and an A4 counter poster—walk-in customers scan and speak orders in Hindi, Telugu, or English."*
- **Expected on-screen result**:
  - Modal previews the A4 poster with large crisp QR code (`#/s/ramesh-kirana-demo`), store name, and trilingual instruction line (*"Scan to order. Speak in Hindi, Telugu or English."*).

### 2:18 – 2:30 · Final savings wrap-up
- **Click**: Switch back to **Window 1 (Resident · Priya)** → open **Bills** tab (and briefly **Dashboard**).
- **Say**: *"Real savings for residents, consolidated demand for societies, and a full Khata, Daybook, Reorder, and Storefront cockpit for neighbourhood kiranas. That's Society Cart."*
- **Expected on-screen result**:
  - Priya's locked bill shows exact line totals, green savings per discounted item (**Atta saved ₹4/kg**, neighbours' **Basmati Rice saved ₹30/pack**), and the society's total pooled savings banner.
