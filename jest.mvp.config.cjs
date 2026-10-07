module.exports = {
  ...require('./jest.config.cjs'),
  testMatch: ['**/*.spec.ts'],
  testPathIgnorePatterns: [],
  testTimeout: 20000,
  coverageDirectory: 'coverage/mvp',
  coverageReporters: ['text', 'json-summary', 'lcov'],
  coverageThreshold: {
    global: { statements: 70, branches: 70, functions: 70, lines: 70 },
    './src/modules/**/*.service.ts': {
      statements: 70,
      branches: 70,
      functions: 70,
      lines: 70,
    },
  },
};
