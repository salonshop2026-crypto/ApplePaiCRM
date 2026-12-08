import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.resolve(frontendDir, process.env.RELEASE_DIST_DIR || 'dist');
if(!distDir.startsWith(frontendDir+path.sep))throw new Error('Release output must be inside frontend.');
const indexHtmlPath = path.join(distDir, 'index.html');

if (!fs.existsSync(indexHtmlPath)) {
  console.error('❌ dist/index.html not found! Run vite build first.');
  process.exit(1);
}

const baseHtml = fs.readFileSync(indexHtmlPath, 'utf-8');

const roles = [
  {
    role: 'public',
    outFile: 'index.html',
    pwaOutFile: 'index-pwa-public.html',
    title: 'ApplePai Salon — Public',
    manifest: '/manifest-public.webmanifest',
    favicon: '/pwa-public-192.png',
    appleIcon: '/pwa-public-180.png',
    themeColor: '#FAF8F5'
  },
  {
    role: 'admin',
    outFile: 'index-admin.html',
    pwaOutFile: 'index-pwa-admin.html',
    title: 'ApplePai Admin',
    manifest: '/manifest-admin.webmanifest',
    favicon: '/pwa-admin-192.png',
    appleIcon: '/pwa-admin-180.png',
    themeColor: '#071827'
  },
  {
    role: 'manager',
    outFile: 'index-manager.html',
    pwaOutFile: 'index-pwa-manager.html',
    title: 'ApplePai Manager',
    manifest: '/manifest-manager.webmanifest',
    favicon: '/pwa-manager-192.png',
    appleIcon: '/pwa-manager-180.png',
    themeColor: '#1e1b4b'
  },
  {
    role: 'staff',
    outFile: 'index-staff.html',
    pwaOutFile: 'index-pwa-staff.html',
    title: 'ApplePai Staff',
    manifest: '/manifest-staff.webmanifest',
    favicon: '/pwa-staff-192.png',
    appleIcon: '/pwa-staff-180.png',
    themeColor: '#064e3b'
  }
];

console.log('Generating role-specific entry HTMLs in dist/ ...');

for (const config of roles) {
  let content = baseHtml;

  // Set html data-pwa-kind
  content = content.replace(/<html(\s+[^>]*?)>/i, (match, attrs) => {
    const cleaned = attrs.replace(/\s+data-pwa-kind="[^"]*"/gi, '');
    return `<html${cleaned} data-pwa-kind="${config.role}">`;
  });

  // Set title
  content = content.replace(/<title>.*?<\/title>/i, `<title>${config.title}</title>`);

  // iOS uses this name when adding a standalone Home Screen web app.
  content = content.replace(
    /<meta\s+id="apple-mobile-web-app-title"[^>]*>/i,
    `<meta id="apple-mobile-web-app-title" name="apple-mobile-web-app-title" content="${config.title}">`
  );

  // Replace manifest link
  content = content.replace(
    /<link\s+id="app-manifest"[^>]*>/i,
    `<link id="app-manifest" rel="manifest" href="${config.manifest}">`
  );

  // Replace favicon
  content = content.replace(
    /<link\s+id="app-favicon"[^>]*>/i,
    `<link id="app-favicon" rel="icon" type="image/png" href="${config.favicon}">`
  );

  // Replace apple touch icon
  content = content.replace(
    /<link\s+id="apple-touch-icon"[^>]*>/i,
    `<link id="apple-touch-icon" rel="apple-touch-icon" sizes="180x180" href="${config.appleIcon}">`
  );

  // Replace theme color
  content = content.replace(
    /<meta\s+id="app-theme-color"[^>]*>/i,
    `<meta id="app-theme-color" name="theme-color" content="${config.themeColor}">`
  );

  const pwaTargetPath = path.join(distDir, config.pwaOutFile);
  fs.writeFileSync(pwaTargetPath, content, 'utf-8');
  console.log(`✅ Generated ${config.pwaOutFile} for isolated ${config.role} PWA with manifest [${config.manifest}]`);

  const browserTargetPath = path.join(distDir, config.outFile);
  fs.writeFileSync(browserTargetPath, content, 'utf-8');
  console.log(`✅ Generated ${config.outFile} with the ${config.role} manifest on the main domain`);
}

console.log('🎉 All 4 role-specific HTML entry files successfully generated.');
