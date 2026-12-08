import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const uid='11111111-1111-4111-8111-111111111111';let role='ADMIN',active=true,providerFailure=false,rateLimited=false,requests=[],count=0;
const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role',API_RATE_LIMITING_ENABLED:'true',CLOUDINARY_CLOUD_NAME:'fixture',CLOUDINARY_API_KEY:'key',CLOUDINARY_API_SECRET:'secret',NODE_ENV:'production'};
const fakeFetch=async(url,options)=>{requests.push([url,options]);if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,email:'fixture@example.test'});if(url.includes('/profiles?'))return Response.json([{id:uid,role,shop_id:1,is_active:active}]);if(url.endsWith('/rest/v1/rpc/consume_api_rate_limit'))return Response.json([{allowed:!rateLimited,retry_after_seconds:rateLimited?45:0}]);if(url.startsWith('https://api.cloudinary.com/')){assert.ok(options.headers.Authorization.startsWith('Basic '));return providerFailure?new Response('failed',{status:500}):Response.json({secure_url:'https://res.cloudinary.com/fixture/image/upload/saved.jpg',public_id:String(options.body.get('folder'))+'/'+String(options.body.get('public_id')),asset_id:'asset-fixture'});}throw Error('Unexpected network request');};
const exports={};const mockedRequire=name=>['./provisionAccount','./provisionAccount.js'].includes(name)?{
  provisionAccount:async(_request,user)=>Response.json(user.role==='ADMIN'?{success:true,data:{id:'created'}}:{error:'Only an admin can create accounts.'},{status:user.role==='ADMIN'?201:403}),
  resetStaffPassword:async(_request,user)=>Response.json(user.role==='ADMIN'?{success:true}:{error:'Only an admin can reset staff passwords.'},{status:user.role==='ADMIN'?200:403}),
}:['./cloudinaryPath','./cloudinaryPath.js'].includes(name)?{
  buildStructuredCloudinaryTarget:target=>({folder:`applepai/production/${target.tableName}/${target.recordId}/${target.assetRole}`,publicId:`${target.recordId}_${target.assetRole}_fixture`,...target}),
}:require(name);
new Function('exports','require','fetch','process',ts.transpileModule(fs.readFileSync(new URL('../server-api/handler.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,mockedRequire,fakeFetch,{env});
function req(path,method='GET',body,headers={}){return new Request('https://app.example'+path,{method,headers:{Authorization:'Bearer fixture',...headers},...(body?{body}: {})});}
async function status(request,code){const response=await exports.handleApi(request);assert.equal(response.status,code);assert.match(response.headers.get('Content-Type'),/application\/json/);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.match(response.headers.get('X-Request-ID'),/^[0-9a-f-]{36}$/i);count++;return await response.json();}
assert.equal((await status(req('/api/health','GET',null,{Authorization:''}),200)).data.status,'ok');
await status(req('/api/unknown'),404);await status(req('/api/auth/me','POST'),405);await status(req('/api/auth/me','GET',null,{Authorization:''}),401);
await status(req('/api/auth/me','GET',null,{Origin:'https://untrusted.example'}),403);
assert.equal((await status(req('/api/auth/me'),200)).data.id,uid);
rateLimited=true;const limitedResponse=await exports.handleApi(req('/api/auth/me'));assert.equal(limitedResponse.status,429);assert.equal(limitedResponse.headers.get('Retry-After'),'45');count++;rateLimited=false;
await status(req('/api/accounts/provision','POST',JSON.stringify({type:'ADMIN'}),{'Content-Type':'application/json'}),201);
active=false;await status(req('/api/auth/me'),403);active=true;
function form(folder='saloniq/public/banners',size=4,type='image/jpeg'){const data=new FormData();data.set('folder',folder);data.set('file',new Blob([new Uint8Array([0xff,0xd8,0xff,0,...new Uint8Array(Math.max(0,size-4))])],{type}),'image.jpg');return data;}
role='STAFF';await status(req('/api/cloudinary/upload','POST',form()),403);
const branchCustomerPhoto=form('saloniq/admin/customers');branchCustomerPhoto.set('scope','branch-customer');
await status(req('/api/cloudinary/upload','POST',branchCustomerPhoto),200);
assert.equal(requests.at(-1)[1].body.get('folder'),'saloniq/shops/1/customers');
const staffPublicPhoto=form();staffPublicPhoto.set('scope','branch-customer');
await status(req('/api/cloudinary/upload','POST',staffPublicPhoto),403);
const ownPhoto=form('saloniq/profiles');ownPhoto.set('scope','profile');
assert.ok((await status(req('/api/cloudinary/upload','POST',ownPhoto),200)).data.secure_url);
assert.equal(requests.at(-1)[1].body.get('folder'),`saloniq/profiles/${uid}`);
const staffOtherPhoto=form('saloniq/public/banners');staffOtherPhoto.set('scope','profile');
await status(req('/api/cloudinary/upload','POST',staffOtherPhoto),200);
assert.equal(requests.at(-1)[1].body.get('folder'),`saloniq/profiles/${uid}`);
role='ADMIN';assert.ok((await status(req('/api/cloudinary/upload','POST',form()),200)).data.secure_url);
assert.match(requests.at(-1)[1].body.get('transformation'),/q_auto/);
const structured=form();structured.set('table_name','hero_banners');structured.set('record_id',uid);structured.set('asset_role','desktop');
await status(req('/api/cloudinary/upload','POST',structured),409);
env.CLOUDINARY_STRUCTURED_UPLOADS_ENABLED='true';env.CLOUDINARY_BUSINESS_SLUG='applepai';env.CLOUDINARY_ENVIRONMENT='production';
const structuredResult=await status(req('/api/cloudinary/upload','POST',structured),200);
assert.equal(requests.at(-1)[1].body.get('folder'),`applepai/production/hero_banners/${uid}/desktop`);
assert.equal(structuredResult.data.public_id,`applepai/production/hero_banners/${uid}/desktop/${uid}_desktop_fixture`);
delete env.CLOUDINARY_STRUCTURED_UPLOADS_ENABLED;
await status(req('/api/cloudinary/upload','POST',form('saloniq/../private')),400);
await status(req('/api/cloudinary/upload','POST',form('saloniq/uploads',4,'image/png')),415);
await status(req('/api/cloudinary/upload','POST',form('saloniq/uploads',4*1024*1024+1)),413);
providerFailure=true;await status(req('/api/cloudinary/upload','POST',form()),502);providerFailure=false;
role='MANAGER';await status(req('/api/cloudinary/upload','POST',form()),403);
await status(req('/api/cloudinary/upload','POST',form('saloniq/uploads')),200);assert.equal(requests.at(-1)[1].body.get('folder'),'saloniq/shops/1/uploads');
// Verify both raw streamed bodies and a hosting runtime's pre-read Buffer body.
role='ADMIN';
for(const preRead of [false,true]){
 const request=req('/api/cloudinary/upload','POST',form());const raw=Buffer.from(await request.arrayBuffer());
 const incoming=require('node:stream').Readable.from(preRead?[]:[raw]);incoming.method='POST';incoming.url='/api/cloudinary/upload';incoming.headers=Object.fromEntries(request.headers);
 if(preRead)incoming.body=raw;
 let body;const outgoing={setHeader:()=>{},end:value=>{body=value;}};
 await exports.default(incoming,outgoing);assert.equal(outgoing.statusCode,200);assert.equal(JSON.parse(body).success,true);count++;
}
delete env.CLOUDINARY_API_SECRET;await status(req('/api/cloudinary/upload','POST',form('saloniq/uploads')),503);
delete env.SUPABASE_URL;await status(req('/api/auth/me'),503);
for(const config of ['../../vercel.json','../vercel.json']){const c=JSON.parse(fs.readFileSync(new URL(config,import.meta.url)));const fallback=c.rewrites.at(-1);const pattern=new RegExp('^'+fallback.source+'$');assert.equal(pattern.test('/api/auth/me'),false);assert.equal(pattern.test('/services'),true);count++;}
console.log('Hosted API checks passed:',count,'(mocked providers; no live sign-ins or uploads).');
