const request = require('supertest');
const db = require('../db');
const axios = require('axios');

// Mock axios to avoid real HTTP requests - faster, no network
const mockHtml = `<!DOCTYPE html><html><head>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
</head><body>
  <p>Contact us: test@example.com</p>
  <img src="a.jpg" alt="Image 1"/>
  <img src="b.jpg" alt="Image 2"/>
  <img src="c.jpg" alt="Image 3"/>
</body></html>`;

jest.mock('axios');
axios.get.mockResolvedValue({
  data: mockHtml,
  headers: { 'content-type': 'text/html; charset=utf-8' },
  status: 200
});

const app = require('../server');

describe('API', () => {
  beforeEach(() => {
    db.clearAll();
    axios.get.mockClear();
    axios.get.mockResolvedValue({
      data: mockHtml,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      status: 200
    });
  });

  describe('GET /api/health', () => {
    it('returns healthy status with expected shape', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'healthy',
        service: 'Website Upgrade Scanner',
        version: expect.any(String),
        database: 'ok',
        scans: expect.any(Number),
        leads: expect.any(Number)
      });
      expect(res.body.placesUsage).toMatchObject({
        today: expect.any(Number),
        dailyLimit: expect.any(Number),
        remaining: expect.any(Number)
      });
    });
  });

  describe('POST /api/analyze', () => {
    it('returns 400 when URL is missing', async () => {
      const res = await request(app).post('/api/analyze').send({});
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('URL');
      expect(res.body.code).toBe('MISSING_URL');
    });

    it('returns 400 for invalid URL format', async () => {
      const res = await request(app)
        .post('/api/analyze')
        .send({ url: 'javascript:alert(1)' });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid');
      expect(axios.get).not.toHaveBeenCalled();
    });

    it('returns 400 for localhost (SSRF protection)', async () => {
      const res = await request(app)
        .post('/api/analyze')
        .send({ url: 'http://localhost/admin' });
      expect(res.status).toBe(400);
      expect(axios.get).not.toHaveBeenCalled();
    });

    it('returns 400 for 127.0.0.1', async () => {
      const res = await request(app)
        .post('/api/analyze')
        .send({ url: 'http://127.0.0.1:3000' });
      expect(res.status).toBe(400);
    });

    it('analyzes website and returns score 0-15', async () => {
      const res = await request(app)
        .post('/api/analyze')
        .send({ url: 'https://example.com' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        url: 'https://example.com',
        score: expect.any(Number),
        maxScore: 15,
        details: expect.any(Array),
        needsUpgrade: expect.any(Boolean),
        priority: expect.stringMatching(/^(HIGH|MEDIUM|LOW)$/)
      });
      expect(res.body.score).toBeGreaterThanOrEqual(0);
      expect(res.body.score).toBeLessThanOrEqual(15);
      expect(axios.get).toHaveBeenCalledWith('https://example.com', expect.any(Object));
    });

    it('adds businessName and category when provided', async () => {
      const res = await request(app)
        .post('/api/analyze')
        .send({
          url: 'https://example.com',
          businessName: 'Acme Corp',
          category: 'retail'
        });
      expect(res.status).toBe(200);
      expect(res.body.businessName).toBe('Acme Corp');
      expect(res.body.category).toBe('retail');
    });

    it('creates lead when score < 10', async () => {
      axios.get.mockResolvedValueOnce({
        data: '<html><body>minimal</body></html>',
        headers: { 'content-type': 'text/html' },
        status: 200
      });
      const res = await request(app)
        .post('/api/analyze')
        .send({ url: 'https://lowscore.com' });
      expect(res.status).toBe(200);
      if (res.body.score < 10) {
        const leads = db.getLeads(true);
        expect(leads.some(l => l.url === res.body.url)).toBe(true);
      }
    });
  });

  describe('GET /api/history', () => {
    it('returns scans array and total', async () => {
      db.saveScan({ id: '1', url: 'https://a.com', score: 5, timestamp: new Date().toISOString() });
      const res = await request(app).get('/api/history');
      expect(res.status).toBe(200);
      expect(res.body.scans).toHaveLength(1);
      expect(res.body.total).toBe(1);
    });

    it('accepts limit query param', async () => {
      const res = await request(app).get('/api/history?limit=5');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('scans');
    });
  });

  describe('GET /api/leads', () => {
    it('returns leads, total, and potentialRevenue', async () => {
      const res = await request(app).get('/api/leads');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        leads: expect.any(Array),
        total: expect.any(Number),
        potentialRevenue: expect.any(Number)
      });
      expect(res.body.potentialRevenue).toBe(res.body.total * 500);
    });

    it('excludes converted when all=0', async () => {
      db.saveLead({
        id: '1',
        url: 'https://a.com',
        score: 5,
        status: 'converted',
        addedAt: new Date().toISOString()
      });
      const res = await request(app).get('/api/leads');
      expect(res.body.leads).toHaveLength(0);
    });

    it('includes converted when all=1', async () => {
      db.saveLead({
        id: '1',
        url: 'https://a.com',
        score: 5,
        status: 'converted',
        addedAt: new Date().toISOString()
      });
      const res = await request(app).get('/api/leads?all=1');
      expect(res.body.leads).toHaveLength(1);
    });
  });

  describe('GET /api/leads/:id', () => {
    it('returns 404 for missing lead', async () => {
      const res = await request(app).get('/api/leads/nonexistent');
      expect(res.status).toBe(404);
    });

    it('returns lead by id', async () => {
      db.saveLead({
        id: 'lead-1',
        url: 'https://b.com',
        businessName: 'Biz',
        score: 8,
        status: 'new',
        addedAt: new Date().toISOString()
      });
      const res = await request(app).get('/api/leads/lead-1');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: 'lead-1', url: 'https://b.com', businessName: 'Biz' });
    });
  });

  describe('PUT /api/leads/:id', () => {
    it('returns 404 for missing lead', async () => {
      const res = await request(app)
        .put('/api/leads/nonexistent')
        .send({ status: 'contacted' });
      expect(res.status).toBe(404);
    });

    it('updates lead fields', async () => {
      db.saveLead({
        id: 'lead-2',
        url: 'https://c.com',
        score: 7,
        status: 'new',
        addedAt: new Date().toISOString()
      });
      const res = await request(app)
        .put('/api/leads/lead-2')
        .send({ status: 'contacted', notes: 'Called', phone: '+353123', email: 'a@b.com' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'contacted',
        notes: 'Called',
        phone: '+353123',
        email: 'a@b.com'
      });
    });
  });

  describe('GET /api/export', () => {
    it('returns CSV with correct headers', async () => {
      db.saveLead({
        id: '1',
        url: 'https://export-test.com',
        businessName: 'Export Test',
        score: 5,
        status: 'new',
        addedAt: new Date().toISOString()
      });
      const res = await request(app).get('/api/export');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('evolution-media-leads.csv');
      expect(res.text).toContain('Business Name');
      expect(res.text).toContain('Website');
      expect(res.text).toContain('Export Test');
    });
  });

  describe('POST /api/queue/scan', () => {
    it('returns 400 when businesses is missing', async () => {
      const res = await request(app).post('/api/queue/scan').send({});
      expect(res.status).toBe(400);
    });

    it('queues valid businesses', async () => {
      const res = await request(app)
        .post('/api/queue/scan')
        .send({
          businesses: [
            { websiteUri: 'https://example.com', displayName: 'Example' }
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ queued: 1, queueLength: expect.any(Number) });
    });

    it('filters out invalid URLs', async () => {
      const res = await request(app)
        .post('/api/queue/scan')
        .send({
          businesses: [
            { websiteUri: 'https://valid.com' },
            { websiteUri: 'http://localhost' }
          ]
        });
      expect(res.body.queued).toBe(1);
    });
  });

  describe('GET /api/queue/status', () => {
    it('returns pending and processing', async () => {
      const res = await request(app).get('/api/queue/status');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ pending: expect.any(Number), processing: expect.any(Boolean) });
    });
  });

  describe('DELETE /api/clear', () => {
    it('returns 400 without confirm', async () => {
      const res = await request(app).delete('/api/clear');
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('confirmation');
    });

    it('clears all data with confirm', async () => {
      db.saveScan({ id: '1', url: 'https://x.com', score: 5, timestamp: new Date().toISOString() });
      db.saveLead({ id: '1', url: 'https://x.com', score: 5, status: 'new', addedAt: new Date().toISOString() });
      const res = await request(app)
        .delete('/api/clear')
        .send({ confirm: true });
      expect(res.status).toBe(200);
      expect(db.getScans()).toHaveLength(0);
      expect(db.getLeads(true)).toHaveLength(0);
    });
  });

  describe('GET /api/report/:id', () => {
    it('returns 404 for unknown id', async () => {
      const res = await request(app).get('/api/report/nonexistent');
      expect(res.status).toBe(404);
    });

    it('returns HTML report for scan', async () => {
      db.saveScan({
        id: 'report-1',
        url: 'https://test.com',
        businessName: 'Test Biz',
        score: 6,
        details: ['❌ Not mobile friendly', '✅ HTTPS/SSL secure'],
        summary: 'Needs upgrade',
        timestamp: new Date().toISOString()
      });
      const res = await request(app).get('/api/report/report-1');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('Test Biz');
      expect(res.text).toContain('https://test.com');
      expect(res.text).toContain('6/15');
      expect(res.text).toContain('Not mobile friendly');
      expect(res.text).toContain('Evolution Media');
    });
  });

  describe('GET /api/backup', () => {
    it('returns backup with scans, leads, exportedAt', async () => {
      const res = await request(app).get('/api/backup');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        scans: expect.any(Array),
        leads: expect.any(Array),
        exportedAt: expect.any(String)
      });
    });
  });

  describe('POST /api/restore', () => {
    it('imports backup and returns imported count', async () => {
      const backup = {
        scans: [{ id: 's1', url: 'https://a.com', score: 5 }],
        leads: [{ id: 'l1', url: 'https://a.com', score: 5, status: 'new' }]
      };
      const res = await request(app).post('/api/restore').send(backup);
      expect(res.status).toBe(200);
      expect(res.body.imported).toBe(2);
      expect(res.body.errors).toEqual([]);
    });

    it('handles empty payload', async () => {
      const res = await request(app).post('/api/restore').send({});
      expect(res.status).toBe(200);
      expect(res.body.imported).toBe(0);
    });
  });

  describe('POST /api/bulk-analyze', () => {
    it('returns 400 when websites missing', async () => {
      const res = await request(app).post('/api/bulk-analyze').send({});
      expect(res.status).toBe(400);
    });

    it('bulk analyzes URLs', async () => {
      const res = await request(app)
        .post('/api/bulk-analyze')
        .send({
          websites: [
            { url: 'https://example.com', businessName: 'Example' }
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body.results).toHaveLength(1);
      expect(res.body.results[0]).toHaveProperty('score');
    }, 10000);
  });
});
