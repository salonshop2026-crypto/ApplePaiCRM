import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const publicDir = path.join(frontendDir, 'public');
const distDir = path.resolve(frontendDir, process.env.RELEASE_DIST_DIR || 'dist');
if(!distDir.startsWith(frontendDir+path.sep))throw new Error('Release output must be inside frontend.');

console.log('=== ApplePai PWA CONFIGURATION & REGRESSION TEST SUITE ===\n');

let failed = false;
function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    failed = true;
  } else {
    console.log(`✅ PASS: ${message}`);
  }
}

// 1. Audit Manifests
const manifests = {
  public: 'manifest-public.webmanifest',
  customer: 'manifest-customer.webmanifest',
  admin: 'manifest-admin.webmanifest',
  manager: 'manifest-manager.webmanifest',
  staff: 'manifest-staff.webmanifest',
};

const parsedManifests = {};
for (const [key, filename] of Object.entries(manifests)) {
  const filePath = path.join(publicDir, filename);
  assert(fs.existsSync(filePath), `Manifest file exists: ${filename}`);
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    parsedManifests[key] = JSON.parse(content);
    assert(true, `Valid JSON: ${filename}`);
  } catch (err) {
    assert(false, `Failed to parse ${filename}: ${err.message}`);
  }
}

// Check IDs
assert(parsedManifests.public.id === '/saloniq-public-pwa', 'Public manifest ID is /saloniq-public-pwa');
assert(parsedManifests.admin.id === '/saloniq-admin-pwa', 'Admin manifest ID is /saloniq-admin-pwa');
assert(parsedManifests.manager.id === '/saloniq-manager-pwa', 'Manager manifest ID is /saloniq-manager-pwa');
assert(parsedManifests.staff.id === '/saloniq-staff-pwa', 'Staff manifest ID is /saloniq-staff-pwa');

// Check distinct IDs across roles
const roleIds = [
  parsedManifests.public.id,
  parsedManifests.admin.id,
  parsedManifests.manager.id,
  parsedManifests.staff.id,
];
const uniqueIds = new Set(roleIds);
assert(uniqueIds.size === 4, `All 4 role manifest IDs are globally unique (${uniqueIds.size}/4)`);

// Check Scopes
assert(parsedManifests.public.scope === '/', 'Public manifest scope is "/"');
assert(parsedManifests.customer.scope === '/', 'Customer manifest scope is "/"');
assert(parsedManifests.admin.scope === '/admin', 'Admin manifest scope is "/admin"');
assert(parsedManifests.manager.scope === '/manager', 'Manager manifest scope is "/manager"');
assert(parsedManifests.staff.scope === '/staff', 'Staff manifest scope is "/staff"');

// Check exact role entry URLs
assert(parsedManifests.public.start_url === '/', 'Public start_url is /');
assert(parsedManifests.admin.start_url === '/admin', 'Admin start_url is /admin');
assert(parsedManifests.manager.start_url === '/manager', 'Manager start_url is /manager');
assert(parsedManifests.staff.start_url === '/staff', 'Staff start_url is /staff');

// Check Names
assert(parsedManifests.public.name === 'ApplePai Salon — Public', 'Public name is "ApplePai Salon — Public"');
assert(parsedManifests.admin.name === 'ApplePai Admin', 'Admin name is "ApplePai Admin"');
assert(parsedManifests.manager.name === 'ApplePai Manager', 'Manager name is "ApplePai Manager"');
assert(parsedManifests.staff.name === 'ApplePai Staff', 'Staff name is "ApplePai Staff"');

// Check Short Names
assert(parsedManifests.public.short_name === 'ApplePai', 'Public short_name is "ApplePai"');
assert(parsedManifests.admin.short_name === 'Admin', 'Admin short_name is "Admin"');
assert(parsedManifests.manager.short_name === 'Manager', 'Manager short_name is "Manager"');
assert(parsedManifests.staff.short_name === 'Staff', 'Staff short_name is "Staff"');

// Check Icons existence on disk
for (const [key, manifest] of Object.entries(parsedManifests)) {
  for (const icon of manifest.icons || []) {
    const iconRelPath = icon.src.replace(/^\//, '');
    const iconAbsPath = path.join(publicDir, iconRelPath);
    assert(fs.existsSync(iconAbsPath), `Icon on disk for ${key} [${icon.sizes}]: ${icon.src}`);
  }
}

// 2. Audit sw.js
const swPath = path.join(publicDir, 'sw.js');
assert(fs.existsSync(swPath), 'sw.js exists on disk');
const swContent = fs.readFileSync(swPath, 'utf-8');
assert(/CACHE_NAME = 'applepai-shell-v\d+'/.test(swContent), 'sw.js uses a versioned shell cache');
assert(swContent.includes('/index-admin.html'), 'sw.js APP_SHELL includes /index-admin.html');
assert(swContent.includes('/index-manager.html'), 'sw.js APP_SHELL includes /index-manager.html');
assert(swContent.includes('/index-staff.html'), 'sw.js APP_SHELL includes /index-staff.html');
assert(swContent.includes('/manifest-admin.webmanifest'), 'sw.js APP_SHELL includes manifest-admin.webmanifest');
assert(swContent.includes('/manifest-public.webmanifest'), 'sw.js APP_SHELL includes manifest-public.webmanifest');
assert(swContent.includes('/manifest-manager.webmanifest'), 'sw.js APP_SHELL includes manifest-manager.webmanifest');
assert(swContent.includes('/manifest-staff.webmanifest'), 'sw.js APP_SHELL includes manifest-staff.webmanifest');
assert(swContent.includes('caches.match(\'/index-manager.html\')'), 'sw.js navigate fallback matches /index-manager.html');
assert(swContent.includes('caches.match(\'/index-staff.html\')'), 'sw.js navigate fallback matches /index-staff.html');
assert(swContent.includes('caches.match(\'/index-admin.html\')'), 'sw.js navigate fallback matches /index-admin.html');

// 3. Audit Vercel Cache Headers & Rewrites
const frontendVercel = JSON.parse(fs.readFileSync(path.join(frontendDir, 'vercel.json'), 'utf-8'));
const codeVercel = JSON.parse(fs.readFileSync(path.join(frontendDir, '..', 'vercel.json'), 'utf-8'));

function checkVercelConfig(config, label) {
  const headers = config.headers || [];
  const manifestHeader = headers.find(h => h.source.includes('webmanifest'));
  assert(Boolean(manifestHeader), `${label} contains webmanifest headers`);
  if (manifestHeader) {
    const cacheControl = manifestHeader.headers.find(kv => kv.key.toLowerCase() === 'cache-control');
    assert(cacheControl && cacheControl.value.includes('no-cache'), `${label} webmanifest uses no-cache`);
  }

  const swHeader = headers.find(h => h.source.includes('sw.js'));
  assert(Boolean(swHeader), `${label} contains sw.js headers`);
  if (swHeader) {
    const cacheControl = swHeader.headers.find(kv => kv.key.toLowerCase() === 'cache-control');
    assert(cacheControl && cacheControl.value.includes('no-cache'), `${label} sw.js uses no-cache`);
  }

  const rewrites = config.rewrites || [];
  const roleEntries = {
    admin: 'index-admin.html',
    manager: 'index-manager.html',
    staff: 'index-staff.html',
  };
  const installRewrite = rewrites.find(rule => rule.source === '/install(.*)');
  assert(installRewrite?.destination === '/index-pwa-public.html', `${label} serves the public install page on the current host`);
  assert(!(config.redirects || []).some(rule => /^https?:/i.test(rule.destination)), `${label} keeps portal navigation on the current host`);

  for (const [role, entry] of Object.entries(roleEntries)) {
    const roleRewrite = rewrites.find(r =>
      r.source === `/${role}(.*)` && !r.has?.some(condition => condition.type === 'host')
    );
    assert(roleRewrite?.destination === `/${entry}`, `${label} serves /${role} from /${entry} on the main domain`);
  }

  const adminRewrite = rewrites.find(r => r.source.includes('/admin') && !r.has?.length);
  assert(adminRewrite && adminRewrite.destination === '/index-admin.html', `${label} rewrites /admin to /index-admin.html`);
  const mgrRewrite = rewrites.find(r => r.source.includes('/manager') && !r.has?.length);
  assert(mgrRewrite && mgrRewrite.destination === '/index-manager.html', `${label} rewrites /manager to /index-manager.html`);
  const staffRewrite = rewrites.find(r => r.source.includes('/staff') && !r.has?.length);
  assert(staffRewrite && staffRewrite.destination === '/index-staff.html', `${label} rewrites /staff to /index-staff.html`);
}

checkVercelConfig(frontendVercel, 'frontend/vercel.json');
checkVercelConfig(codeVercel, 'code/vercel.json');

// 4. Audit index.html boot script
const indexPath = path.join(frontendDir, 'index.html');
const indexContent = fs.readFileSync(indexPath, 'utf-8');
assert(indexContent.includes('sessionStorage.setItem(\'saloniq_active_pwa_session\''), 'index.html stores standalone role session');
assert(indexContent.includes('window.__saloniq_role_prompts'), 'index.html initializes role-keyed prompt store');
for (const role of ['admin', 'manager', 'staff']) {
  assert(indexContent.includes(`path === '/${role}'`), `index.html identifies the ${role} PWA path`);
}
assert(indexContent.includes("window.addEventListener('appinstalled'"), 'index.html owns one global appinstalled listener');
assert(!indexContent.includes("localStorage.removeItem('saloniq_pwa_installed_'"), 'index.html preserves role-specific installed records across reloads');
assert(!indexContent.includes('document.write'), 'index.html does NOT use document.write');
assert(indexContent.includes('id="app-manifest"'), 'index.html declares static manifest link element');
assert(indexContent.includes('name="apple-mobile-web-app-capable" content="yes"'), 'iOS standalone mode is enabled');
assert(indexContent.includes('id="apple-mobile-web-app-title"'), 'iOS Home Screen title is declared');
assert(indexContent.includes('rel="apple-touch-icon" sizes="180x180"'), 'iOS touch icon has an explicit size');

// 5. Audit usePwaInstall hook
const hookPath = path.join(frontendDir, 'src', 'hooks', 'usePwaInstall.ts');
const hookContent = fs.readFileSync(hookPath, 'utf-8');
assert(!hookContent.includes('useState(() => isStandalone())'), 'usePwaInstall does NOT use raw isStandalone() for initial installed state');
assert(hookContent.includes('activeSessionRole === role'), 'usePwaInstall verifies session launch role for standalone mode');
assert(hookContent.includes('window.__saloniq_role_prompts'), 'usePwaInstall consumes role-isolated prompt store');
assert(!hookContent.includes('candidateRoles'), 'usePwaInstall does NOT fall back to other role prompt slots');
assert(!hookContent.includes('setTimeout'), 'usePwaInstall does NOT use asynchronous setTimeout before prompt execution');
assert(hookContent.includes('promptToUse.__consumed = true'), 'usePwaInstall marks prompt as consumed to prevent reuse');
assert(hookContent.includes('promptInFlightRef.current'), 'usePwaInstall prevents simultaneous prompt attempts');
assert(!hookContent.includes("addEventListener('beforeinstallprompt'"), 'React hooks do not register duplicate beforeinstallprompt listeners');
assert(!hookContent.includes("addEventListener('appinstalled'"), 'React hooks do not register duplicate appinstalled listeners');

// 6. Audit App.tsx Scoped Routes
const appPath = path.join(frontendDir, 'src', 'App.tsx');
const appContent = fs.readFileSync(appPath, 'utf-8');
assert(appContent.includes('path="/admin/booking"'), 'App.tsx contains /admin/booking route');
assert(appContent.includes('path="/admin/customers"'), 'App.tsx contains /admin/customers route');
assert(appContent.includes('path="/admin/inventory"'), 'App.tsx contains /admin/inventory route');
assert(appContent.includes('path="/admin/tally"'), 'App.tsx contains /admin/tally route');
assert(appContent.includes('path="/admin/reports"'), 'App.tsx contains /admin/reports route');
assert(appContent.includes('path="/admin/settings"'), 'App.tsx contains /admin/settings route');
assert(appContent.includes('RoleRouteRedirect'), 'App.tsx defines RoleRouteRedirect for legacy root routes');

// 7. Audit StaffProfile.tsx PWA Card
const staffProfilePath = path.join(frontendDir, 'src', 'components', 'staff', 'StaffProfile.tsx');
const staffProfileContent = fs.readFileSync(staffProfilePath, 'utf-8');
assert(staffProfileContent.includes('ApplePai Staff App'), 'StaffProfile.tsx contains ApplePai Staff App card title');
assert(staffProfileContent.includes('Install the Staff App for quick access to appointments, attendance, expenses, and your profile.'), 'StaffProfile.tsx contains exact prompt description');
assert(staffProfileContent.includes('PwaInstallButton'), 'StaffProfile.tsx contains PwaInstallButton');

// 8. Audit Layout.tsx Avatar Dropdown Install Button
const layoutPath = path.join(frontendDir, 'src', 'components', 'Layout.tsx');
const layoutContent = fs.readFileSync(layoutPath, 'utf-8');
assert(layoutContent.includes('<PwaInstallButton kind={isStaff ? \'staff\' : isManager ? \'manager\' : \'admin\'} compact className="w-full" />'), 'Layout.tsx contains PwaInstallButton in avatar dropdown');

if(process.env.RELEASE_DIST_DIR&&!fs.existsSync(distDir))throw new Error('Release bundle is missing');
// 9. Audit dist role-specific HTML files (if dist directory exists)
if (fs.existsSync(distDir)) {
  const distRoleFiles = [
    { file: 'index-pwa-public.html', browserFile: 'index.html', manifest: '/manifest-public.webmanifest', role: 'public', title: 'ApplePai Salon — Public' },
    { file: 'index-pwa-admin.html', browserFile: 'index-admin.html', manifest: '/manifest-admin.webmanifest', role: 'admin', title: 'ApplePai Admin' },
    { file: 'index-pwa-manager.html', browserFile: 'index-manager.html', manifest: '/manifest-manager.webmanifest', role: 'manager', title: 'ApplePai Manager' },
    { file: 'index-pwa-staff.html', browserFile: 'index-staff.html', manifest: '/manifest-staff.webmanifest', role: 'staff', title: 'ApplePai Staff' },
  ];

  for (const item of distRoleFiles) {
    const filePath = path.join(distDir, item.file);
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      assert(content.includes(`href="${item.manifest}"`), `dist/${item.file} includes static manifest ${item.manifest}`);
      assert(content.includes(`<title>${item.title}</title>`), `dist/${item.file} has title ${item.title}`);
      assert(content.includes(`name="apple-mobile-web-app-title" content="${item.title}"`), `dist/${item.file} has the ${item.role} iOS Home Screen title`);
      assert(content.includes(`rel="apple-touch-icon" sizes="180x180" href="/pwa-${item.role}-180.png"`), `dist/${item.file} has the ${item.role} iOS touch icon`);
      assert(content.includes(`data-pwa-kind="${item.role}"`), `dist/${item.file} has data-pwa-kind="${item.role}"`);
      const browserContent = fs.readFileSync(path.join(distDir, item.browserFile), 'utf-8');
      assert(browserContent.includes(`href="${item.manifest}"`), `dist/${item.browserFile} exposes the ${item.role} manifest on the main domain`);
    } else {
      if(process.env.RELEASE_DIST_DIR)assert(false,'Missing generated role HTML: '+item.file);
      else console.log(`ℹ️ dist/${item.file} not yet generated (run npm run build)`);
    }
  }
}

const installButtonContent = fs.readFileSync(path.join(frontendDir, 'src', 'components', 'PwaInstallButton.tsx'), 'utf-8');
assert(installButtonContent.includes('Add to Home Screen'), 'iOS install guide explains the Safari Share action');
for (const role of ['public', 'admin', 'manager', 'staff']) {
  const rolePath = role === 'public' ? '/' : `/${role}`;
  assert(installButtonContent.includes(`${role}: '${rolePath}'`), `${role} install uses ${rolePath} on the current domain`);
}
assert(!installButtonContent.includes('pwaOrigins'), 'Install button does not redirect to another domain');

console.log('\n=========================================================');
if (failed) {
  console.error('❌ ONE OR MORE PWA VERIFICATION TESTS FAILED.');
  process.exit(1);
} else {
  console.log('🎉 ALL PWA CONFIGURATION & REGRESSION TESTS PASSED (100%).');
  process.exit(0);
}
