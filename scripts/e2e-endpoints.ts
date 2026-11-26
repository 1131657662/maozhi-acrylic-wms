export const E2E_API_PORT = 4313;
export const E2E_WEB_PORT = 5176;
export const E2E_API_ORIGIN = `http://127.0.0.1:${E2E_API_PORT}`;
export const E2E_WEB_ORIGIN = `http://127.0.0.1:${E2E_WEB_PORT}`;
// Test-only control port opened by scripts/e2e-api.ts; never registered in the product app.
export const E2E_CONTROL_PORT = 4314;
export const E2E_CONTROL_ORIGIN = `http://127.0.0.1:${E2E_CONTROL_PORT}`;
