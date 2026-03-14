# 🌐 Website Upgrade Scanner

**Lead Generation Dashboard for Evolution Media €500 Website Business**

## Table of Contents

- [What It Does](#-what-it-does)
- [Quick Start](#-quick-start)
- [Dashboard Features](#-dashboard-features)
- [Scoring System](#-scoring-system)
- [Google Places API](#%EF%B8%8F-google-places-api-discover-feature)
- [How It Works](#-how-it-works)
- [Business Value](#-business-value)
- [Try It Now](#-try-it-now)
- [Files](#-files)
- [Production](#-production-ready)
- [Support](#-support)

## 🎯 What It Does

Scans business websites and identifies those that need upgrades, generating qualified leads for Evolution Media's €500 website automation service.

## ⚡ Quick Start

**Prerequisites:** Node.js 16+ ([nodejs.org](https://nodejs.org))

### Option A: Manual install
```bash
# 1. Install dependencies
npm install

# 2. (Optional) Set up Google Places API for Discover feature
cp .env.example .env
# Edit .env and add your GOOGLE_PLACES_API_KEY

# 3. Start the scanner
npm start

# 4. Open dashboard at http://localhost:4005
```

### Option B: One-line installer (Linux/Mac)
```bash
./install.sh
# Then: ./start-scanner.sh  (or npm start)
```

> **Windows users:** Use Option A (manual install). The `install.sh` script is for Unix shells only.

## 📊 Dashboard Features

- **Persistent storage** – SQLite database (`scanner.db`) keeps scans and leads across restarts
- **Backup & restore** – Download full backup (JSON) or restore from file
- **Mini CRM** – Edit leads: status, notes, phone, email; track new → contacted → converted
- **Real-time website analysis** (0–15 score)
- **Discover leads automatically** – Find businesses via Google Places by location & category
- **Background scan queue** – Discover → Scan All → Leads generated automatically
- **Automatic lead generation** for websites scoring <10
- **CSV export** for outreach campaigns
- **Website report** – download HTML report per scan (issues, strengths, Evolution Media pitch) for sales
- **Revenue calculator** (€500 per lead)
- **Clean, professional interface**

## 📐 Scoring System

Websites are scored 0–15. **Scores &lt;10** become Evolution Media leads.

| Criteria | Points |
|----------|--------|
| HTTPS/SSL security | 3 |
| Mobile responsiveness | 3 |
| Modern frameworks (React, Vue, etc.) | 3 |
| Contact information present | 2 |
| Images with alt text | 2 |
| Page performance | 2 |
| **Total** | **15** |

## 🗺️ Google Places API (Discover Feature)

To use the **Discover Leads** feature (find businesses automatically):

1. Create a project at [Google Cloud Console](https://console.cloud.google.com/)
2. Enable **Places API (New)**
3. Create an API key (Credentials → Create Credentials → API Key)
4. Restrict the key to Places API only (recommended for security)
5. Copy `.env.example` to `.env` and add:
   ```
   GOOGLE_PLACES_API_KEY=your_api_key_here
   ```

> **Security:** Never commit `.env` — it contains secrets. Add `.env` to `.gitignore`.

Then use **Discover Leads Automatically** in the dashboard: enter a location (e.g. "Dublin, Ireland"), pick a business type, click Discover, then Scan All.

**Free tier limits** (optional, in `.env`):
- `PLACES_DAILY_LIMIT=50` – max Discover requests per day
- `PLACES_MIN_INTERVAL_SEC=30` – minimum seconds between Discover requests

**Optional: Basic Auth** – Set `ADMIN_USER` and `ADMIN_PASS` in `.env` to require login.

**Optional: Scheduled Scans** – Set `SCHEDULE_CRON=0 9 * * 1` for Monday 9am re-scans (cron format).

## 🔧 How It Works

### Manual scan
1. **Enter any business website URL**
2. **Scanner analyzes** security, mobile-friendliness, frameworks, contact info, images, performance
3. **Scores website 0–15** (higher = better)
4. **Websites scoring &lt;10** become Evolution Media leads
5. **Export leads** and contact for €500 website upgrades

### Auto-discover (with Google API key)
1. Enter a **location** (e.g. "Cork, Ireland")
2. Pick a **business type** (restaurants, cafes, dentists, etc.)
3. Click **Discover** – fetches businesses with websites from Google Places
4. Click **Scan All** – queues them and scans in the background
5. New leads appear automatically as scans complete

## 💰 Business Value

- **Each lead = €500 revenue opportunity**
- **Automated lead generation** for Evolution Media
- **Prioritized outreach** (HIGH/MEDIUM/LOW)
- **Direct integration** with €500 website business model

## 🎮 Try It Now

After starting the server, open http://localhost:4005 and try:

1. **Travel Bug:** https://travelbug-v1.vercel.app
2. **Rei Bridal:** https://reibridal-v1.vercel.app
3. **Any local business website**

## 📁 Files

- `server.js` – Main server (port 4005)
- `logger.js` – File logging (`scanner.log`)
- `db.js` – SQLite storage (scans, leads)
- `scanner.db` – Database file (created on first run)
- `public/` – Dashboard frontend
- `package.json` – Dependencies
- `INSTALL.md` – Complete installation & troubleshooting
- `install.sh` – One-line installer (Linux/Mac)

## 🚀 Production Ready

```bash
npm install -g pm2
pm2 start server.js --name "website-scanner"
pm2 save
pm2 startup
```

## 🧪 Tests

```bash
npm test
```

## 📞 Support

Check `scanner.log` for error details (writes to file and console).

---

**Generate €500 Evolution Media leads with every scan!**
