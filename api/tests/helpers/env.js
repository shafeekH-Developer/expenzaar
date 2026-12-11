// Runs before every test file: settings the app needs, with test-only values.
process.env.JWT_SECRET = "test-secret-for-jest-only-0123456789abcdef";
process.env.NODE_ENV = "test";
process.env.ANALYTICS_URL = "http://analytics.test";
process.env.ANALYTICS_KEY = "test-analytics-key-123456";

// Tests must never send real email, even if api/.env has a Brevo key. Setting these here
// (to empty) stops the .env file from filling them in; mail then stays in memory for the tests.
process.env.BREVO_API_KEY = "";
process.env.MAIL_FROM_EMAIL = "";
process.env.MAIL_FROM_NAME = "";