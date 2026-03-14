require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');
const db = require('./db');
const logger = require('./logger');

const app = express();
const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
const PORT = process.env.PORT || 4005;
const ADMIN_USER = process.env.ADMIN_USER;
const ADMIN_PASS = process.env.ADMIN_PASS;
const SCHEDULE_CRON = process.env.SCHEDULE_CRON; // e.g. "0 9 * * 1" = Mon 9am

// Places API limits
const PLACES_DAILY_LIMIT = parseInt(process.env.PLACES_DAILY_LIMIT || '50', 10);
const PLACES_MIN_INTERVAL_MS = parseInt(process.env.PLACES_MIN_INTERVAL_SEC || '30', 10) * 1000;
let placesUsage = { date: '', count: 0 };
let lastPlacesRequestAt = 0;

// Scan queue
let scanQueue = [];
let queueProcessing = false;

// Optional basic auth (local use - set ADMIN_USER + ADMIN_PASS to enable)
function authMiddleware(req, res, next) {
  if (!ADMIN_USER || !ADMIN_PASS) return next();
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Scanner"');
    return res.status(401).json({ error: 'Authentication required' });
  }
  const [user, pass] = Buffer.from(auth.slice(6), 'base64').toString().split(':');
  if (user !== ADMIN_USER || pass !== ADMIN_PASS) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  next();
}

// Rate limiting
const analyzeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_ANALYZE || '30', 10),
  message: { error: 'Too many scan requests, try again in a minute' }
});

// Middleware
const corsOptions = process.env.NODE_ENV === 'production'
  ? { origin: process.env.ALLOWED_ORIGIN || 'http://localhost:4005' }
  : {};
app.use(cors(corsOptions));
app.use(express.json({ limit: '5mb' }));
app.use(express.static('public'));
app.use(authMiddleware);

// Health endpoint (expanded)
app.get('/api/health', (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const usageCount = placesUsage.date === today ? placesUsage.count : 0;
    const scans = db.getScans(100);
    const allLeads = db.getLeads(true);
    const dbOk = Array.isArray(scans) && Array.isArray(allLeads);
    res.json({
      status: dbOk ? 'healthy' : 'degraded',
      service: 'Website Upgrade Scanner',
      version: '1.1.0',
      database: dbOk ? 'ok' : 'error',
      placesApi: !!GOOGLE_PLACES_API_KEY ? 'configured' : 'not configured',
      scans: scans.length,
      leads: allLeads.length,
      placesUsage: {
        today: usageCount,
        dailyLimit: PLACES_DAILY_LIMIT,
        remaining: Math.max(0, PLACES_DAILY_LIMIT - usageCount)
      },
      timestamp: new Date().toISOString()
    });
  } catch (e) {
    logger.error('Health check failed:', e);
    res.status(500).json({ status: 'unhealthy', error: e.message });
  }
});

// Analyze single website
app.post('/api/analyze', analyzeLimiter, async (req, res) => {
  try {
    let { url, businessName, category } = req.body || {};
    if (typeof url !== 'string') url = String(url || '');
    url = url.trim();
    if (!url) {
      return res.status(400).json({ error: 'URL is required', code: 'MISSING_URL' });
    }
    url = normalizeUrl(url);
    if (!isValidUrl(url)) {
      return res.status(400).json({ error: 'Invalid URL format', code: 'INVALID_URL' });
    }
    businessName = sanitizeString(businessName, 200);
    category = sanitizeString(category, 100);

    logger.info('Analyzing:', url);
    const analysis = await analyzeWebsite(url);
    if (businessName) analysis.businessName = businessName;
    if (category) analysis.category = category;

    analysis.timestamp = new Date().toISOString();
    analysis.id = Date.now().toString();
    db.saveScan(analysis);

    if (analysis.score < 10) {
      db.saveLead({
        ...analysis,
        priority: analysis.score < 5 ? 'HIGH' : 'MEDIUM',
        estimatedValue: 500,
        status: 'new',
        addedAt: new Date().toISOString()
      });
    }
    res.json(analysis);
  } catch (error) {
    logger.error('Analysis error:', error);
    res.status(500).json({ error: 'Failed to analyze website', details: error.message, code: 'ANALYSIS_ERROR' });
  }
});

// Get scan history
app.get('/api/history', (req, res) => {
  const limit = Math.min(1000, parseInt(req.query.limit || '100', 10));
  const scans = db.getScans(limit);
  res.json({ scans, total: scans.length });
});

// Get single lead
app.get('/api/leads/:id', (req, res) => {
  const id = sanitizeString(req.params.id, 100);
  const all = db.getLeads(true);
  const lead = all.find(l => l.id === id);
  if (lead) res.json(lead);
  else res.status(404).json({ error: 'Lead not found', code: 'NOT_FOUND' });
});

// Get leads
app.get('/api/leads', (req, res) => {
  const includeConverted = req.query.all === '1';
  const leads = db.getLeads(includeConverted);
  const active = leads.filter(l => l.status !== 'converted');
  res.json({ leads: includeConverted ? leads : active, total: active.length, potentialRevenue: active.length * 500 });
});

// Update lead
app.put('/api/leads/:id', (req, res) => {
  const id = sanitizeString(req.params.id, 100);
  const validStatuses = ['new', 'contacted', 'followup', 'converted'];
  let { status, notes, phone, email } = req.body || {};
  const updates = {};
  if (status !== undefined) {
    updates.status = validStatuses.includes(String(status)) ? status : 'new';
  }
  if (notes !== undefined) updates.notes = sanitizeString(notes, 2000);
  if (phone !== undefined) updates.phone = sanitizeString(phone, 50);
  if (email !== undefined) updates.email = sanitizeString(email, 200);
  const lead = db.updateLead(id, updates);
  if (lead) res.json(lead);
  else res.status(404).json({ error: 'Lead not found', code: 'NOT_FOUND' });
});

// Discover
app.post('/api/discover', async (req, res) => {
  if (!GOOGLE_PLACES_API_KEY) {
    return res.status(503).json({
      error: 'Google Places API key not configured',
      hint: 'Set GOOGLE_PLACES_API_KEY in .env'
    });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (placesUsage.date !== today) placesUsage = { date: today, count: 0 };
  if (placesUsage.count >= PLACES_DAILY_LIMIT) {
    return res.status(429).json({
      error: 'Daily Places API limit reached',
      limit: PLACES_DAILY_LIMIT,
      resetsAt: 'midnight UTC'
    });
  }
  const now = Date.now();
  if (now - lastPlacesRequestAt < PLACES_MIN_INTERVAL_MS) {
    const waitSec = Math.ceil((PLACES_MIN_INTERVAL_MS - (now - lastPlacesRequestAt)) / 1000);
    return res.status(429).json({ error: 'Please wait before searching again', retryAfter: waitSec });
  }
  try {
    const { location, category } = req.body || {};
    if (!location || typeof location !== 'string') {
      return res.status(400).json({ error: 'Location is required', code: 'MISSING_LOCATION' });
    }
    const loc = sanitizeString(location, 200);
    const cat = sanitizeString(category, 100);
    const query = cat ? `${cat} in ${loc}` : `businesses in ${loc}`;
    lastPlacesRequestAt = Date.now();
    const businesses = await searchGooglePlaces(query);
    placesUsage.count++;
    res.json({ businesses, total: businesses.length, usage: { today: placesUsage.count, limit: PLACES_DAILY_LIMIT } });
  } catch (error) {
    logger.error('Discover error:', error);
    const msg = error.response?.data?.error?.message || error.message;
    res.status(500).json({ error: 'Failed to discover businesses', details: msg });
  }
});

// Queue scan
app.post('/api/queue/scan', (req, res) => {
  const { businesses } = req.body || {};
  if (!Array.isArray(businesses) || businesses.length === 0) {
    return res.status(400).json({ error: 'Businesses array is required' });
  }
  const added = businesses.filter(b => b.websiteUri && isValidUrl(b.websiteUri));
  const seen = new Set(scanQueue.map(j => j.url));
  let count = 0;
  for (const b of added.slice(0, 50)) {
    const url = normalizeUrl(b.websiteUri);
    if (!seen.has(url)) {
      seen.add(url);
      scanQueue.push({ url, businessName: sanitizeString(b.displayName || b.name, 200), category: sanitizeString(b.category || '', 100) });
      count++;
    }
  }
  if (!queueProcessing && scanQueue.length > 0) processQueue();
  res.json({ queued: count, queueLength: scanQueue.length });
});

// Queue status
app.get('/api/queue/status', (req, res) => {
  res.json({ pending: scanQueue.length, processing: queueProcessing });
});

// Clear all (protected - requires confirm in body)
app.delete('/api/clear', (req, res) => {
  const confirm = req.body?.confirm === true || req.body?.confirm === 1;
  if (!confirm) {
    return res.status(400).json({
      error: 'Clear requires confirmation',
      hint: 'Send { "confirm": true } in request body'
    });
  }
  db.clearAll();
  scanQueue = [];
  logger.info('All data cleared');
  res.json({ success: true, message: 'All data cleared' });
});

// Backup - export all data as JSON
app.get('/api/backup', (req, res) => {
  const data = db.exportAll();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename=scanner-backup.json');
  res.json(data);
});

// Restore - import from JSON (merge, does not clear first)
app.post('/api/restore', (req, res) => {
  const data = req.body;
  if (!data || (typeof data !== 'object')) {
    return res.status(400).json({ error: 'Invalid backup data', code: 'INVALID_BACKUP' });
  }
  const { imported, errors } = db.importAll(data);
  logger.info('Restore:', imported, 'imported', errors.length, 'errors');
  res.json({ success: true, imported, errors });
});

// Export leads CSV
app.get('/api/export', (req, res) => {
  const leads = db.getLeads(true);
  const csv = convertToCSV(leads);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename=evolution-media-leads.csv');
  res.send(csv);
});

// Website analysis report (HTML, for sales)
app.get('/api/report/:id', (req, res) => {
  const id = sanitizeString(req.params.id, 100);
  const scans = db.getScans(5000);
  const leads = db.getLeads(true);
  const scan = scans.find(s => s.id === id) || leads.find(l => l.id === id);
  if (!scan) {
    return res.status(404).json({ error: 'Report not found', code: 'NOT_FOUND' });
  }
  const html = generateReportHtml(scan);
  const filename = `website-report-${(scan.businessName || 'site').replace(/[^a-z0-9]/gi, '-').slice(0, 30)}.html`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(html);
});

// Bulk analyze
app.post('/api/bulk-analyze', analyzeLimiter, async (req, res) => {
  try {
    const { websites } = req.body || {};
    if (!Array.isArray(websites) || websites.length === 0) {
      return res.status(400).json({ error: 'Websites array is required' });
    }
    logger.info('Bulk analyzing', websites.length, 'websites');
    const results = [];
    for (const site of websites.slice(0, 20)) {
      const normalizedUrl = site.url ? normalizeUrl(String(site.url).trim()) : '';
      if (!site.url || !isValidUrl(normalizedUrl)) {
        results.push({ url: site.url || '', businessName: site.businessName, error: 'Invalid URL', score: 0, needsUpgrade: true });
        continue;
      }
      try {
        const analysis = await analyzeWebsite(normalizedUrl, site.businessName, site.category);
        analysis.timestamp = new Date().toISOString();
        analysis.id = Date.now().toString() + '-' + Math.random().toString(36).slice(2, 9);
        results.push(analysis);
        db.saveScan(analysis);
        if (analysis.score < 10) {
          db.saveLead({ ...analysis, priority: analysis.score < 5 ? 'HIGH' : 'MEDIUM', estimatedValue: 500, status: 'new', addedAt: new Date().toISOString() });
        }
        await new Promise(r => setTimeout(r, 500));
      } catch (err) {
        results.push({ url: site.url, businessName: site.businessName, error: err.message, score: 0, needsUpgrade: true });
      }
    }
    res.json({ results, total: results.length });
  } catch (error) {
    logger.error('Bulk analysis error:', error);
    res.status(500).json({ error: 'Bulk analysis failed' });
  }
});

// Search Google Places
async function searchGooglePlaces(textQuery) {
  const pageSize = Math.min(20, parseInt(process.env.PLACES_PAGE_SIZE || '20', 10));
  const response = await axios.post(
    'https://places.googleapis.com/v1/places:searchText',
    { textQuery, pageSize },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
        'X-Goog-FieldMask': 'places.displayName,places.websiteUri,places.formattedAddress,places.nationalPhoneNumber'
      },
      timeout: 15000
    }
  );
  const places = response.data?.places || [];
  return places.filter(p => p.websiteUri).map(p => ({
    displayName: p.displayName?.text || 'Unknown',
    websiteUri: p.websiteUri,
    address: p.formattedAddress,
    phone: p.nationalPhoneNumber,
    category: textQuery.split(' in ')[0] || ''
  }));
}

function normalizeUrl(url) {
  const u = String(url || '').trim();
  return u.startsWith('http') ? u : `https://${u}`;
}

function sanitizeString(val, maxLen = 500) {
  if (val == null) return '';
  const s = String(val).trim().slice(0, maxLen);
  return s.replace(/[\x00-\x1f\x7f]/g, '');
}

async function processQueue() {
  if (queueProcessing || scanQueue.length === 0) return;
  queueProcessing = true;
  while (scanQueue.length > 0) {
    const job = scanQueue.shift();
    try {
      const analysis = await analyzeWebsite(job.url, job.businessName, job.category);
      analysis.timestamp = new Date().toISOString();
      analysis.id = Date.now().toString() + '-' + Math.random().toString(36).slice(2, 9);
      db.saveScan(analysis);
      if (analysis.score < 10) {
        db.saveLead({ ...analysis, priority: analysis.score < 5 ? 'HIGH' : 'MEDIUM', estimatedValue: 500, status: 'new', addedAt: new Date().toISOString() });
      }
      logger.info('Scanned:', job.businessName || job.url, analysis.score + '/15');
    } catch (err) {
      logger.error('Scan failed:', job.url, err.message);
    }
    await new Promise(r => setTimeout(r, 600));
  }
  queueProcessing = false;
}

function isValidUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return ['http:', 'https:'].includes(parsed.protocol) &&
           !['localhost', '127.0.0.1', '0.0.0.0'].includes(parsed.hostname.toLowerCase());
  } catch { return false; }
}

// Analyze with retries, Content-Type check, non-HTML handling
async function analyzeWebsite(url, businessName, category) {
  const cleanUrl = url.trim();
  if (!cleanUrl || cleanUrl === 'NO_WEBSITE') {
    return { url: cleanUrl, businessName, category, score: 0, hasWebsite: false, needsUpgrade: true, details: ['No website found'], summary: 'No website - €500 opportunity' };
  }
  const maxRetries = 2;
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await axios.get(cleanUrl, {
        timeout: 10000,
        maxRedirects: 5,
        validateStatus: () => true,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      });
      const contentType = (response.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return {
          url: cleanUrl, businessName, category, score: 0, hasWebsite: true, needsUpgrade: true,
          details: ['Page is not HTML (e.g. PDF, image)'],
          summary: 'Non-HTML content - €500 opportunity'
        };
      }
      const html = typeof response.data === 'string' ? response.data : String(response.data || '');
      const $ = cheerio.load(html);
      let score = 0;
      const details = [];
      if (cleanUrl.startsWith('https://')) { score += 3; details.push('✅ HTTPS/SSL secure'); } else { details.push('❌ Not HTTPS (insecure)'); }
      const viewport = $('meta[name="viewport"]').attr('content');
      if (viewport && viewport.includes('width=device-width')) { score += 3; details.push('✅ Mobile responsive'); } else { details.push('❌ Not mobile friendly'); }
      const htmlText = html.toLowerCase();
      const modernFrameworks = ['react', 'vue', 'angular', 'next.js', 'nuxt', 'svelte', 'tailwind'];
      if (modernFrameworks.some(fw => htmlText.includes(fw))) { score += 3; details.push('✅ Modern framework detected'); } else { details.push('❌ No modern framework'); }
      const contactKeywords = ['contact', 'email', 'phone', 'tel:', 'mailto:', 'address'];
      if (contactKeywords.some(k => htmlText.includes(k))) { score += 2; details.push('✅ Contact information found'); } else { details.push('❌ No clear contact info'); }
      const images = $('img');
      const imagesWithAlt = images.filter((i, el) => $(el).attr('alt')).length;
      if (images.length > 0 && imagesWithAlt / images.length > 0.5) { score += 2; details.push('✅ Good image accessibility'); } else if (images.length > 0) { details.push('❌ Poor image alt text'); }
      const pageSize = Buffer.byteLength(html, 'utf8');
      if (pageSize < 500000) { score += 2; details.push('✅ Reasonable page size'); } else { details.push('❌ Large page size (slow)'); }
      return {
        url: cleanUrl, businessName, category, score, maxScore: 15, hasWebsite: true,
        needsUpgrade: score < 10,
        details,
        summary: score < 10 ? 'Needs upgrade - €500 opportunity' : 'Good website',
        priority: score < 5 ? 'HIGH' : score < 10 ? 'MEDIUM' : 'LOW'
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return {
    url: cleanUrl, businessName, category, score: 0, hasWebsite: false, needsUpgrade: true,
    details: [`Error: ${lastError?.message || 'Failed to fetch'}`],
    summary: 'Website error - €500 opportunity'
  };
}

function escapeReportHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateReportHtml(scan) {
  const name = escapeReportHtml(scan.businessName || 'Website');
  const url = escapeReportHtml(scan.url || '');
  const score = scan.score ?? 0;
  const maxScore = scan.maxScore ?? 15;
  const needsUpgrade = score < 10;
  const details = Array.isArray(scan.details) ? scan.details : [];
  const issues = details.filter(d => String(d).includes('❌')).map(d => d.replace(/^❌\s*/, ''));
  const strengths = details.filter(d => String(d).includes('✅')).map(d => d.replace(/^✅\s*/, ''));
  const date = new Date(scan.timestamp || Date.now()).toLocaleDateString('en-IE', { year: 'numeric', month: 'long', day: 'numeric' });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Website Analysis Report – ${name}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 700px; margin: 0 auto; padding: 40px 24px; color: #1f2937; line-height: 1.6; }
    h1 { font-size: 1.75rem; color: #111827; margin-bottom: 0; }
    .subtitle { color: #6b7280; font-size: 0.95rem; margin-top: 4px; }
    .score-box { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 24px; border-radius: 12px; margin: 24px 0; text-align: center; }
    .score-box.good { background: linear-gradient(135deg, #10b981 0%, #059669 100%); }
    .score-box.warn { background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); }
    .score-box.bad { background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); }
    .score-num { font-size: 2.5rem; font-weight: 700; }
    .section { margin: 28px 0; }
    .section h2 { font-size: 1.1rem; color: #374151; margin-bottom: 12px; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; }
    ul { margin: 0; padding-left: 20px; }
    li { margin: 8px 0; }
    .issues li { color: #dc2626; }
    .strengths li { color: #059669; }
    .cta { background: #fef3c7; border: 2px solid #f59e0b; border-radius: 12px; padding: 24px; margin-top: 32px; }
    .cta h2 { color: #92400e; border: none; margin-top: 0; }
    .cta p { margin: 8px 0; color: #78350f; }
    .footer { margin-top: 40px; font-size: 0.85rem; color: #9ca3af; }
    @media print { body { padding: 20px; } .score-box { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <h1>Website Analysis Report</h1>
  <p class="subtitle">${name} – ${date}</p>
  <p><a href="${url}">${url}</a></p>

  <div class="score-box ${score >= 10 ? 'good' : score >= 5 ? 'warn' : 'bad'}">
    <div class="score-num">${score}/${maxScore}</div>
    <div>Overall website health score</div>
  </div>

  ${issues.length > 0 ? `
  <div class="section">
    <h2>Issues to address</h2>
    <ul class="issues">${issues.map(i => `<li>${escapeReportHtml(i)}</li>`).join('')}</ul>
  </div>
  ` : ''}

  ${strengths.length > 0 ? `
  <div class="section">
    <h2>What's working well</h2>
    <ul class="strengths">${strengths.map(s => `<li>${escapeReportHtml(s)}</li>`).join('')}</ul>
  </div>
  ` : ''}

  ${needsUpgrade ? `
  <div class="cta">
    <h2>Evolution Media – Modern Website in 24 Hours</h2>
    <p><strong>Your website scored ${score}/15.</strong> We can rebuild it with a modern, mobile-friendly design, improved security, and better performance.</p>
    <p><strong>Flat rate: €500</strong> – includes hosting setup, mobile responsiveness, contact forms, and fast delivery.</p>
    <p>Contact Evolution Media to discuss your new website.</p>
  </div>
  ` : ''}

  <div class="footer">
    Report generated by Evolution Media Website Upgrade Scanner. This analysis is based on automated checks and may not capture all aspects of your website.
  </div>
</body>
</html>`;
}

function convertToCSV(data) {
  if (!data.length) return '';
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['Business Name', 'Website', 'Score', 'Priority', 'Category', 'Details', 'Phone', 'Email', 'Notes', 'Estimated Value', 'Status'];
  const rows = data.map(item => [
    item.businessName || '', item.url || '', item.score || 0, item.priority || 'MEDIUM', item.category || '',
    item.details?.join(' | ') || '', item.phone || '', item.email || '', item.notes || '', '€500', item.status || 'new'
  ]);
  return [headers, ...rows].map(row => row.map(escape).join(',')).join('\n');
}

// Scheduled scans (optional - set SCHEDULE_CRON e.g. "0 9 * * 1" for Monday 9am)
if (SCHEDULE_CRON) {
  try {
    cron.schedule(SCHEDULE_CRON, () => {
      const leads = db.getLeads(true);
      const urls = [...new Set(leads.filter(l => l.url).slice(0, 20).map(l => l.url))];
      urls.forEach(url => scanQueue.push({ url }));
      if (!queueProcessing && scanQueue.length > 0) processQueue();
      logger.info('Scheduled scan: queued', urls.length, 'urls');
    });
    logger.info('Scheduled scans enabled:', SCHEDULE_CRON);
  } catch (e) {
    logger.warn('Invalid SCHEDULE_CRON:', e.message);
  }
}

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Central error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
});

if (process.env.NODE_ENV !== 'test') {
  (async () => {
    await db.init();
    app.listen(PORT, () => {
      logger.info('Website Upgrade Scanner running on port', PORT);
      logger.info('Dashboard: http://localhost:' + PORT);
    });
  })();
}
module.exports = app;
