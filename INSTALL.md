# Website Upgrade Scanner - Installation Guide

## 📦 What's Included

A complete local dashboard for scanning websites that need upgrades and generating leads for Evolution Media (€500 website business). Includes SQLite storage, mini CRM, Discover (Google Places) integration, and CSV export.

## 🚀 Quick Start

### Prerequisites

- **Node.js 16+** — Check with `node -v`. Install from [nodejs.org](https://nodejs.org) if needed
- **npm** (included with Node) or yarn

### Installation Steps

1. **Copy files to your device**
   ```bash
   mkdir website-upgrade-scanner
   cd website-upgrade-scanner
   # Copy all project files here
   ```

2. **Install dependencies**
   ```bash
   npm install
   # or: yarn install
   ```

3. **Start the scanner**
   ```bash
   npm start
   # or for development with auto-restart:
   npm run dev
   ```

4. **Access the dashboard**
   Open: http://localhost:4005

### One-Line Install (Linux/Mac)

```bash
./install.sh
./start-scanner.sh
```

## 🔧 Configuration

### Port

Default port: 4005. To change:

- Set environment variable: `PORT=5000 npm start`
- Or edit `server.js`: `const PORT = process.env.PORT || 4005;`

### Environment Variables

Create a `.env` file (copy from `.env.example`):

```env
PORT=4005
NODE_ENV=production

# Required for Discover feature
GOOGLE_PLACES_API_KEY=your_api_key_here

# Optional: limit Discover usage
# PLACES_DAILY_LIMIT=50
# PLACES_MIN_INTERVAL_SEC=30
```

## 📊 What It Analyzes

1. HTTPS/SSL security
2. Mobile responsiveness
3. Modern frameworks (React, Vue, etc.)
4. Contact information
5. Images with alt text
6. Page performance

Scores 0–15. Websites scoring &lt;10 become leads.

## 🎯 Usage Examples

### Quick Test

```bash
npm start
# In another terminal:
curl http://localhost:4005/api/health
```

### Sample Websites

Try these in the dashboard:

- https://travelbug-v1.vercel.app
- https://reibridal-v1.vercel.app
- https://example.com

## 🔄 Maintenance

### Updating Dependencies

```bash
npm update
```

### Logs

```bash
# View server logs
tail -f scanner.log
```

## 🚨 Troubleshooting

### Port already in use

```bash
PORT=4006 npm start
```

### Dependencies fail to install

```bash
npm cache clean --force
rm -rf node_modules package-lock.json
npm install
```

**Windows (PowerShell):**

```powershell
npm cache clean --force
Remove-Item -Recurse -Force node_modules
Remove-Item package-lock.json
npm install
```

### Scanner not analyzing websites

- Check internet connection
- Verify URLs are accessible (try in browser)
- Inspect `scanner.log` for errors

### Discover feature not working

- Ensure `GOOGLE_PLACES_API_KEY` is set in `.env`
- Confirm Places API (New) is enabled in Google Cloud Console
- Check API key restrictions and quotas

## 📈 Production

### PM2 (recommended)

```bash
npm install -g pm2
pm2 start server.js --name "website-scanner"
pm2 save
pm2 startup
```

### Optional enhancements

- **Basic auth** – Set `ADMIN_USER` and `ADMIN_PASS` in `.env`
- **Scheduled scans** – Set `SCHEDULE_CRON=0 9 * * 1` (cron format)
- Use a reverse proxy (nginx/Caddy) for HTTPS

## 📁 File Structure

```
website-upgrade-scanner/
├── server.js              # Main server
├── logger.js              # File logging
├── db.js                  # SQLite storage
├── package.json           # Dependencies
├── public/                # Dashboard frontend
│   ├── index.html
│   └── dashboard.js
├── .env.example           # Env template
├── install.sh             # Linux/Mac installer
├── scanner.db             # Database (created on first run)
├── scanner.log            # Logs (created at runtime)
├── README.md
└── INSTALL.md             # This file
```

## 🎉 Ready to Generate Leads

Start scanning websites and generating €500 Evolution Media opportunities. See `README.md` for full feature overview.
