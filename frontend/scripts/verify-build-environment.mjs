import {loadEnv} from 'vite';
const env={...loadEnv('production',process.cwd(),'VITE_'),...process.env};
for(const key of ['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY'])if(!env[key])throw new Error('Production build requires '+key);
let url;try{url=new URL(env.VITE_SUPABASE_URL);}catch{throw new Error('VITE_SUPABASE_URL is invalid');}
if(url.hostname==='release-fixture.supabase.co'&&env.RELEASE_FIXTURE_BUILD!=='1')throw new Error('A release-check fixture must never be deployed');
if(url.protocol!=='https:')throw new Error('Production database URL must use HTTPS');
const key=env.VITE_SUPABASE_ANON_KEY;
if(key.startsWith('sb_secret_'))throw new Error('A private Supabase key must never be bundled in the frontend');
if(!key.startsWith('sb_publishable_')){
 let claims;try{claims=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());}catch{throw new Error('Expected a public Supabase anon or publishable key');}
 if(claims.role!=='anon')throw new Error('Only the public anon role key may be bundled in the frontend');
}
console.log('Build environment checks passed (values not printed).');
