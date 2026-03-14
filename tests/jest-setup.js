// Run before test files load - ensures NODE_ENV and DB_PATH are set
process.env.NODE_ENV = 'test';
process.env.DB_PATH = require('path').join(__dirname, '../test-scanner.db');
