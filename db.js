/**
 * SQLite storage for scans and leads (mini CRM)
 * Uses sql.js - pure JavaScript, no native compilation required
 */
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'scanner.db');
let db = null;

function persist() {
  if (db) {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  }
}

async function init() {
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      businessName TEXT,
      category TEXT,
      score INTEGER,
      maxScore INTEGER,
      details TEXT,
      summary TEXT,
      needsUpgrade INTEGER,
      priority TEXT,
      timestamp TEXT
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_scans_timestamp ON scans(timestamp)`);

  db.run(`
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      businessName TEXT,
      category TEXT,
      score INTEGER,
      details TEXT,
      priority TEXT,
      status TEXT DEFAULT 'new',
      notes TEXT,
      phone TEXT,
      email TEXT,
      estimatedValue INTEGER DEFAULT 500,
      addedAt TEXT,
      updatedAt TEXT
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status)`);

  persist();
}

function saveScan(scan) {
  if (!db) return;
  db.run(
    `INSERT OR REPLACE INTO scans (id, url, businessName, category, score, maxScore, details, summary, needsUpgrade, priority, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      scan.id,
      scan.url,
      scan.businessName || null,
      scan.category || null,
      scan.score ?? 0,
      scan.maxScore ?? 15,
      JSON.stringify(scan.details || []),
      scan.summary || null,
      scan.needsUpgrade ? 1 : 0,
      scan.priority || null,
      scan.timestamp || new Date().toISOString()
    ]
  );
  persist();
}

function saveLead(lead) {
  if (!db) return;
  const now = new Date().toISOString();
  db.run(
    `INSERT OR REPLACE INTO leads (id, url, businessName, category, score, details, priority, status, notes, phone, email, estimatedValue, addedAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      lead.id,
      lead.url,
      lead.businessName || null,
      lead.category || null,
      lead.score ?? 0,
      JSON.stringify(lead.details || []),
      lead.priority || null,
      lead.status || 'new',
      lead.notes || null,
      lead.phone || null,
      lead.email || null,
      lead.estimatedValue ?? 500,
      lead.addedAt || now,
      lead.updatedAt || now
    ]
  );
  persist();
}

function getScans(limit = 100) {
  if (!db) return [];
  const result = db.exec(`SELECT * FROM scans ORDER BY timestamp DESC LIMIT ${parseInt(limit, 10)}`);
  if (!result.length || !result[0].values) return [];
  const cols = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
    obj.details = JSON.parse(obj.details || '[]');
    obj.needsUpgrade = !!obj.needsUpgrade;
    return obj;
  });
}

function getLeads(includeConverted = false) {
  if (!db) return [];
  const sql = includeConverted
    ? 'SELECT * FROM leads ORDER BY addedAt DESC'
    : "SELECT * FROM leads WHERE status != 'converted' ORDER BY addedAt DESC";
  const result = db.exec(sql);
  if (!result.length || !result[0].values) return [];
  const cols = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
    obj.details = JSON.parse(obj.details || '[]');
    return obj;
  });
}

function updateLead(id, updates) {
  if (!db) return null;
  const stmt = db.prepare('SELECT * FROM leads WHERE id = ?');
  stmt.bind([id]);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  if (!rows.length) return null;
  const lead = rows[0];
  const details = typeof lead.details === 'string' ? JSON.parse(lead.details || '[]') : (lead.details || []);
  const merged = {
    id: lead.id,
    url: lead.url,
    businessName: lead.businessName,
    category: lead.category,
    score: lead.score,
    details: updates.details !== undefined ? updates.details : details,
    priority: lead.priority,
    status: updates.status !== undefined ? updates.status : lead.status,
    notes: updates.notes !== undefined ? updates.notes : lead.notes,
    phone: updates.phone !== undefined ? updates.phone : lead.phone,
    email: updates.email !== undefined ? updates.email : lead.email,
    estimatedValue: lead.estimatedValue,
    addedAt: lead.addedAt,
    updatedAt: new Date().toISOString()
  };
  saveLead(merged);
  return merged;
}

function clearAll() {
  if (!db) return;
  db.run('DELETE FROM scans');
  db.run('DELETE FROM leads');
  persist();
}

function exportAll() {
  if (!db) return { scans: [], leads: [] };
  const scans = getScans(10000);
  const leads = getLeads(true);
  return { scans, leads, exportedAt: new Date().toISOString() };
}

function importAll(data) {
  if (!db || !data) return { imported: 0, errors: [] };
  const errors = [];
  let imported = 0;
  if (Array.isArray(data.scans)) {
    for (const scan of data.scans) {
      try {
        if (scan.id && scan.url) {
          saveScan(scan);
          imported++;
        }
      } catch (e) { errors.push(`scan ${scan.url}: ${e.message}`); }
    }
  }
  if (Array.isArray(data.leads)) {
    for (const lead of data.leads) {
      try {
        if (lead.id && lead.url) {
          saveLead(lead);
          imported++;
        }
      } catch (e) { errors.push(`lead ${lead.url}: ${e.message}`); }
    }
  }
  return { imported, errors };
}

module.exports = {
  init,
  saveScan,
  saveLead,
  getScans,
  getLeads,
  updateLead,
  clearAll,
  exportAll,
  importAll
};
