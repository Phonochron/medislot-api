module.exports = {
  ...require('./jest.config.cjs'),
  setupFiles: [],
  testMatch: ['**/test/integration/**/*.integration.spec.ts'],
  testPathIgnorePatterns: [],
  testTimeout: 20000,
};
