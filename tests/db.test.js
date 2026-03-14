const db = require('../db');

beforeEach(() => {
  db.clearAll();
});

describe('db', () => {
  describe('saveScan / getScans', () => {
    it('saves and retrieves scans', () => {
      const scan = {
        id: 'scan-1',
        url: 'https://example.com',
        businessName: 'Example',
        category: 'retail',
        score: 10,
        details: ['a', 'b'],
        needsUpgrade: false,
        timestamp: new Date().toISOString()
      };
      db.saveScan(scan);
      const scans = db.getScans();
      expect(scans).toHaveLength(1);
      expect(scans[0]).toMatchObject({
        id: 'scan-1',
        url: 'https://example.com',
        businessName: 'Example',
        score: 10
      });
      expect(scans[0].details).toEqual(['a', 'b']);
    });

    it('returns empty when no scans', () => {
      expect(db.getScans()).toEqual([]);
    });

    it('respects limit', () => {
      for (let i = 0; i < 5; i++) {
        db.saveScan({
          id: `s${i}`,
          url: `https://${i}.com`,
          score: i,
          timestamp: new Date().toISOString()
        });
      }
      expect(db.getScans(2)).toHaveLength(2);
    });
  });

  describe('saveLead / getLeads', () => {
    it('saves and retrieves leads', () => {
      const lead = {
        id: 'lead-1',
        url: 'https://b.com',
        businessName: 'Biz',
        score: 5,
        status: 'new',
        addedAt: new Date().toISOString()
      };
      db.saveLead(lead);
      const leads = db.getLeads(true);
      expect(leads).toHaveLength(1);
      expect(leads[0]).toMatchObject({
        id: 'lead-1',
        url: 'https://b.com',
        status: 'new',
        score: 5
      });
    });

    it('excludes converted by default', () => {
      db.saveLead({
        id: '1',
        url: 'https://a.com',
        score: 5,
        status: 'converted',
        addedAt: new Date().toISOString()
      });
      expect(db.getLeads(false)).toHaveLength(0);
      expect(db.getLeads(true)).toHaveLength(1);
    });
  });

  describe('updateLead', () => {
    it('returns null for missing lead', () => {
      expect(db.updateLead('nonexistent', { status: 'contacted' })).toBeNull();
    });

    it('updates lead fields', () => {
      db.saveLead({
        id: 'lead-2',
        url: 'https://c.com',
        status: 'new',
        notes: '',
        phone: null,
        email: null,
        addedAt: new Date().toISOString()
      });
      const updated = db.updateLead('lead-2', {
        status: 'contacted',
        notes: 'Called',
        phone: '+353',
        email: 'a@b.com'
      });
      expect(updated).toMatchObject({
        status: 'contacted',
        notes: 'Called',
        phone: '+353',
        email: 'a@b.com'
      });
    });
  });

  describe('clearAll', () => {
    it('removes all scans and leads', () => {
      db.saveScan({ id: '1', url: 'https://x.com', score: 5, timestamp: new Date().toISOString() });
      db.saveLead({ id: '1', url: 'https://x.com', score: 5, status: 'new', addedAt: new Date().toISOString() });
      db.clearAll();
      expect(db.getScans()).toHaveLength(0);
      expect(db.getLeads(true)).toHaveLength(0);
    });
  });

  describe('exportAll / importAll', () => {
    it('exportAll returns scans, leads, exportedAt', () => {
      const data = db.exportAll();
      expect(data).toMatchObject({
        scans: expect.any(Array),
        leads: expect.any(Array)
      });
      expect(data.exportedAt).toBeDefined();
    });

    it('importAll restores data', () => {
      const backup = {
        scans: [
          { id: 's1', url: 'https://a.com', score: 8, timestamp: new Date().toISOString() }
        ],
        leads: [
          { id: 'l1', url: 'https://a.com', score: 8, status: 'new', addedAt: new Date().toISOString() }
        ]
      };
      const { imported, errors } = db.importAll(backup);
      expect(imported).toBe(2);
      expect(errors).toHaveLength(0);
      expect(db.getScans()).toHaveLength(1);
      expect(db.getLeads(true)).toHaveLength(1);
    });

    it('importAll returns imported count and errors', () => {
      const result = db.importAll({ scans: [], leads: [] });
      expect(result.imported).toBe(0);
      expect(result.errors).toEqual([]);
    });

    it('importAll skips invalid items', () => {
      const result = db.importAll({
        scans: [{ id: 's1', url: 'https://a.com' }],
        leads: [{ id: 'l1' }]
      });
      expect(result.imported).toBe(1);
    });
  });
});
