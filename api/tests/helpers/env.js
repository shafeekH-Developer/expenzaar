// Runs before every test file: settings the app needs, with test-only values.
process.env.JWT_SECRET = "test-secret-for-jest-only-0123456789abcdef";
process.env.NODE_ENV = "test";
process.env.ANALYTICS_URL = "http://analytics.test";
process.env.ANALYTICS_KEY = "test-analytics-key-123456";