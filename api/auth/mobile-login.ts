// Vercel does not reliably resolve the root optional catch-all for nested API
// paths. Keep this concrete function entry so Manager and Staff mobile login
// always reaches the shared, security-hardened API handler.
export { default } from '../../frontend/server-api/handler.js';
