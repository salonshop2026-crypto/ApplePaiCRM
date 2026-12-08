import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const configPath = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
const config = readFileSync(configPath, 'utf8');

if (!/['"]\/api['"]\s*:\s*\{/.test(config)) {
  throw new Error('Vite must define a proxy for /api');
}

if (!/target\s*:\s*['"]http:\/\/localhost:8080['"]/.test(config)) {
  throw new Error('The /api proxy must target the local Spring Boot server');
}

if (/rewrite\s*:/.test(config)) {
  throw new Error('The /api proxy must preserve the /api path prefix');
}

console.log('Vite proxy configuration preserves /api and targets Spring Boot.');
