import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const requireText = (source, text, label) => {
  if (!source.includes(text)) throw new Error(`Missing ${label}`);
};

const staffForm = read('src/components/shops/StaffFormModal.tsx');
const managerForm = read('src/components/shops/ManagerFormModal.tsx');
const staffLogin = read('src/pages/StaffDashboard.tsx');
const managerLogin = read('src/pages/ManagerDashboard.tsx');
const auth = read('src/contexts/AuthContext-Loginpage.tsx');
const api = read('server-api/handler.ts');
const vercelMobileLogin = read('../api/auth/mobile-login.ts');
const migration = read('../supabase/migrations/20261212_crm_mobile_login_identity.sql');

requireText(staffForm, 'setPhone(value); setUserName(value);', 'staff mobile-to-username synchronization');
requireText(staffForm, "role: 'STAFF'", 'staff account persistence');
requireText(managerForm, 'setPhone(value); setUserName(value);', 'manager mobile-to-username synchronization');
requireText(staffLogin, 'Username (Mobile Number)', 'staff mobile login label');
requireText(managerLogin, 'Username (Mobile Number)', 'manager mobile login label');
requireText(auth, "fetch('/api/auth/mobile-login'", 'mobile login API call');
requireText(auth, 'supabase.auth.setSession', 'CRM session after mobile login');
requireText(api, "if(path==='/api/auth/mobile-login')return await signInCrmWithMobile(request)", 'mobile login API route');
requireText(vercelMobileLogin, "frontend/server-api/handler.js", 'concrete Vercel mobile login function');
requireText(api, 'signInWithPassword({email:profile.email,password})', 'verified email/password sign-in for mobile username');
requireText(api, 'phone_confirm:true', 'server-side confirmed auth phone');
requireText(api, 'userName:phone', 'server-side username enforcement');
requireText(migration, 'create trigger profiles_enforce_crm_mobile_identity', 'profile mobile identity trigger');
requireText(migration, 'create trigger staff_members_enforce_mobile_identity', 'staff mobile identity trigger');
requireText(migration, 'crm_profile_mobile_backfill', 'live profile mobile backfill');
requireText(migration, "phone = '+91' || mobile.mobile", 'Supabase Auth mobile backfill');

console.log('CRM manager/staff mobile login contract verified.');
