const path = require('path');
const fs = require('fs');
const db = require('../db');

const TEST_DB = process.env.DB_PATH || path.join(__dirname, '../test-scanner.db');

beforeAll(async () => {
  if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  await db.init();
});

afterAll(() => {
  try {
    fs.unlinkSync(TEST_DB);
  } catch (_) {}
});
