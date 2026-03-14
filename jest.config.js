module.exports = {
  testEnvironment: 'node',
  testTimeout: 10000,
  setupFiles: ['<rootDir>/tests/jest-setup.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  collectCoverageFrom: ['server.js', 'db.js', 'logger.js'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov']
};
