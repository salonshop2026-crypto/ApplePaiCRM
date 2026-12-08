// The CRM API is hosted alongside each dashboard, including the local Vite server.
// An old localhost:8080 setting sent uploads to a server that is not running.
export const apiBaseUrl = '/api';
export const demoModeEnabled = false;

export function requireDemoMode(): void {
  if (!demoModeEnabled) throw new Error('Demo authentication is disabled');
}
