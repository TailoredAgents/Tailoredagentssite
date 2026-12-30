import { defineConfig } from '@playwright/test';
const url = new URL(process.env.TA_BOOKING_TEST ?? 'http://invalid');
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  url.pathname !== '/ta_booking_test' ||
  url.search ||
  url.hash ||
  !['postgres:', 'postgresql:'].includes(url.protocol)
)
  throw new Error('Use the isolated local ta_booking_test fixture.');
const origin = 'http://127.0.0.1:3462';
export default defineConfig({
  testDir: './tests/booking',
  workers: 1,
  timeout: 120000,
  expect: { timeout: 30000 },
  use: { baseURL: origin, browserName: 'chromium', timezoneId: 'America/Los_Angeles' },
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --webpack -p 3462 -H 127.0.0.1',
    url: origin + '/book/alex',
    reuseExistingServer: false,
    timeout: 150000,
    env: {
      DATABASE_URL: url.href,
      TA_SALES_BOOKING_ENABLED: 'true',
      TA_SALES_BOOKING_MCP: 'true',
      TA_SALES_BOOKING_DURABLE: 'true',
      TA_SALES_BOOKING_GROK_REDIRECT: 'https://sales-connector.example/callback',
      DASHBOARD_ALLOWED_EMAILS: 'owner@example.test,alex@tailoredagents.com,jeffrey@tailoredagents.com',
      OPERATIONS_ASSISTANT_ENABLED: 'true',
      OPERATIONS_ASSISTANT_WRITES_ENABLED: 'true',
      OPERATIONS_ASSISTANT_DIRECT_ENABLED: 'true',
      NEXT_PUBLIC_SITE_URL: origin,
      BETTER_AUTH_URL: origin,
      DASHBOARD_AUTH_MODE: 'password',
      DASHBOARD_INITIAL_PASSWORD: 'only-for-local-isolated-fixtures',
      BETTER_AUTH_SECRET: 'synthetic-booking-local-development-only',
      NEXT_TELEMETRY_DISABLED: '1',
      TA_EDITH_FREEBUSY_ENABLED: 'false',
      LEAD_INTELLIGENCE_ENABLED: 'false',
    },
  },
});
