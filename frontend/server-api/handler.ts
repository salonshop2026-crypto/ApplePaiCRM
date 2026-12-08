import type {IncomingMessage,ServerResponse} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {provisionAccount,resetStaffPassword} from './provisionAccount.js';
import {createClient} from '@supabase/supabase-js';
import {buildStructuredCloudinaryTarget} from './cloudinaryPath.js';

const limit=4*1024*1024+64*1024;
class ApiError extends Error {constructor(public status:number,message:string,public headers:Record<string,string>={}){super(message);}}
function json(status:number,data:unknown,extraHeaders:Record<string,string>={}){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':randomUUID(),...extraHeaders}});}
async function identity(request:Request){
  const url=(process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY||'';
  if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(url)||!key||key.startsWith('sb_secret_'))throw new ApiError(503,'Server database configuration is missing or invalid.');
  const authorization=request.headers.get('authorization')||'';
  if(!/^Bearer \S+$/.test(authorization))throw new ApiError(401,'Sign in before using this API.');
  const headers={apikey:key,Authorization:authorization};
  const auth=await fetch(url+'/auth/v1/user',{headers,signal:AbortSignal.timeout(10000)});
  if(!auth.ok)throw new ApiError(auth.status>=500?502:401,'The account session could not be verified.');
  const user=await auth.json();if(typeof user.id!=='string'||!/^[0-9a-f-]{36}$/i.test(user.id))throw new ApiError(401,'Invalid account identity.');
  const response=await fetch(url+'/rest/v1/profiles?select=id,role,shop_id,is_active&id=eq.'+encodeURIComponent(user.id),{headers,signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new ApiError(503,'Account permissions could not be verified.');
  const profiles=await response.json(),profile=Array.isArray(profiles)?profiles[0]:null;
  if(!profile||profile.id!==user.id||profile.is_active!==true||!['ADMIN','MANAGER','STAFF','CUSTOMER'].includes(profile.role))throw new ApiError(403,'An active account profile is required.');
  return {id:user.id,email:user.email,role:profile.role,shopId:profile.shop_id};
}
async function enforceRateLimit(path:string,user:{id:string;role:string}){
  if(process.env.API_RATE_LIMITING_ENABLED!=='true')return;
  const url=(process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY||'';
  if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(url)||!key)throw new ApiError(503,'Shared API abuse protection is not configured.');
  const policy=path==='/api/cloudinary/upload'?(user.role==='CUSTOMER'?{limit:10,windowSeconds:600}:{limit:30,windowSeconds:300}):path==='/api/auth/me'?{limit:180,windowSeconds:60}:{limit:30,windowSeconds:300};
  const rateLimitKey=createHash('sha256').update(`v1|${path}|${user.id}`).digest('hex');
  const response=await fetch(url+'/rest/v1/rpc/consume_api_rate_limit',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({p_rate_limit_key:rateLimitKey,p_request_limit:policy.limit,p_window_seconds:policy.windowSeconds}),signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new ApiError(503,'Shared API abuse protection is temporarily unavailable.');
  const payload=await response.json(),result=Array.isArray(payload)?payload[0]:payload;
  if(!result||typeof result.allowed!=='boolean')throw new ApiError(503,'Shared API abuse protection returned an invalid response.');
  if(!result.allowed){const retryAfter=Math.max(1,Number(result.retry_after_seconds)||policy.windowSeconds);throw new ApiError(429,'Too many requests. Please retry later.',{'Retry-After':String(retryAfter)});}
}
type CrmAccountPayload={role:'MANAGER'|'STAFF';email:string;password?:string;userName:string;fullName:string;phone:string;shopId:number;userId?:string;staffId?:string};
function crmMobile(value:string){const digits=value.replace(/\D/g,'');const local=digits.length===12&&digits.startsWith('91')?digits.slice(2):digits;if(!/^[6-9]\d{9}$/.test(local))throw new ApiError(400,'Enter a valid 10-digit mobile number.');return local;}
function serverSupabase(){
  const url=(process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY||'';
  if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(url)||!key)throw new ApiError(503,'Secure account management is not configured on the server.');
  return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
}
async function parseAccountPayload(request:Request):Promise<CrmAccountPayload>{
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new ApiError(415,'Use a JSON request body.');
  const raw=await request.text();if(Buffer.byteLength(raw)>32*1024)throw new ApiError(413,'Account request is too large.');
  let value:unknown;try{value=JSON.parse(raw);}catch{throw new ApiError(400,'Invalid JSON request.');}
  const body=value as Partial<CrmAccountPayload>;
  const role=body.role,email=String(body.email||'').trim().toLowerCase(),password=body.password==null||body.password===''?undefined:String(body.password),fullName=String(body.fullName||'').trim(),phone=crmMobile(String(body.phone||body.userName||'')),shopId=Number(body.shopId);
  if(!['MANAGER','STAFF'].includes(String(role)))throw new ApiError(400,'Choose a valid CRM role.');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new ApiError(400,'Enter a valid login email.');
  if(password!==undefined&&password.length<6)throw new ApiError(400,'Password must contain at least 6 characters.');
  if(!fullName||!Number.isSafeInteger(shopId)||shopId<=0)throw new ApiError(400,'Name, mobile number, and branch are required.');
  return {role:role as 'MANAGER'|'STAFF',email,password,userName:phone,fullName,phone,shopId,userId:body.userId,staffId:body.staffId};
}
async function upsertCrmAccount(request:Request,user:{role:string}){
  if(user.role!=='ADMIN')throw new ApiError(403,'Only an administrator can manage login accounts.');
  const body=await parseAccountPayload(request),client=serverSupabase();
  const {data:shop,error:shopError}=await client.from('shops').select('id,is_available').eq('id',body.shopId).maybeSingle();
  if(shopError||!shop)throw new ApiError(400,'The selected branch does not exist.');
  let authUserId=body.userId&&/^[0-9a-f-]{36}$/i.test(body.userId)?body.userId:undefined;
  if(!authUserId&&body.staffId){
    const {data:staff,error}=await client.from('staff_members').select('profile_user_id').eq('id',body.staffId).maybeSingle();
    if(error)throw new ApiError(502,'Could not check the staff login account.');
    authUserId=staff?.profile_user_id||undefined;
  }
  if(!authUserId){
    const {data:profile,error}=await client.from('profiles').select('id,role').eq('email',body.email).maybeSingle();
    if(error)throw new ApiError(502,'Could not check the existing login account.');
    if(profile&&profile.role!==body.role)throw new ApiError(409,'This email belongs to a different account role. Use a unique email for this staff or manager.');
    authUserId=profile?.id;
  }
  // Older UI versions could create an Auth user without successfully saving its
  // profile. Reuse that orphaned account instead of failing with "already registered".
  if(!authUserId){
    for(let page=1;page<=10&&!authUserId;page+=1){
      const {data,error}=await client.auth.admin.listUsers({page,perPage:100});
      if(error)throw new ApiError(502,'Could not check existing authentication accounts.');
      const candidate=data.users.find(candidate=>candidate.email?.trim().toLowerCase()===body.email);
      if(candidate?.user_metadata?.role&&candidate.user_metadata.role!==body.role)throw new ApiError(409,'This email belongs to a different account role. Use a unique email.');
      authUserId=candidate?.id;
      if(data.users.length<100)break;
    }
  }
  if(authUserId){
    const {data:existingProfile,error:existingProfileError}=await client.from('profiles').select('role,email').eq('id',authUserId).maybeSingle();
    if(existingProfileError)throw new ApiError(502,'Could not verify the existing account role.');
    if(existingProfile&&existingProfile.role!==body.role)throw new ApiError(409,'This login belongs to a different account role and cannot be reassigned.');
    const {data:emailOwner,error:emailOwnerError}=await client.from('profiles').select('id').eq('email',body.email).maybeSingle();
    if(emailOwnerError)throw new ApiError(502,'Could not verify the login email owner.');
    if(emailOwner&&emailOwner.id!==authUserId)throw new ApiError(409,'This email is already assigned to another account.');
    const {data,error}=await client.auth.admin.updateUserById(authUserId,{email:body.email,phone:`+91${body.phone}`,...(body.password?{password:body.password}:{}),email_confirm:true,phone_confirm:true,user_metadata:{full_name:body.fullName,role:body.role,shop_id:body.shopId,phone_number:body.phone}});
    if(error||!data.user)throw new ApiError(400,error?.message||'Could not update the login account.');
  }else{
    if(!body.password)throw new ApiError(400,'A password is required when creating a login account.');
    const {data,error}=await client.auth.admin.createUser({email:body.email,phone:`+91${body.phone}`,password:body.password,email_confirm:true,phone_confirm:true,user_metadata:{full_name:body.fullName,role:body.role,shop_id:body.shopId,phone_number:body.phone}});
    if(error||!data.user)throw new ApiError(400,error?.message||'Could not create the login account.');
    authUserId=data.user.id;
  }
  const {error:profileError}=await client.from('profiles').upsert({id:authUserId,email:body.email,user_name:body.userName,full_name:body.fullName,phone_number:body.phone,role:body.role,shop_id:body.shopId,is_active:true,first_login:true,updated_at:new Date().toISOString()},{onConflict:'id'});
  if(profileError)throw new ApiError(502,'Login was created, but its CRM profile could not be saved.');
  if(body.role==='MANAGER'){
    const {error}=await client.from('shops').update({manager_id:authUserId,manager_name:body.fullName,manager_phone:body.phone,manager_email:body.email,updated_at:new Date().toISOString()}).eq('id',body.shopId);
    if(error)throw new ApiError(502,'Login was created, but the manager could not be linked to the branch.');
  }else if(body.staffId){
    const {error}=await client.from('staff_members').update({profile_user_id:authUserId,email:body.email,phone_number:body.phone,user_name:body.userName,shop_id:body.shopId}).eq('id',body.staffId);
    if(error)throw new ApiError(502,'Login was created, but the staff member could not be linked to it.');
  }
  return json(200,{success:true,data:{userId:authUserId,email:body.email,role:body.role,shopId:body.shopId}});
}
async function signInCrmWithMobile(request:Request){
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new ApiError(415,'Use a JSON request body.');
  const raw=await request.text();
  if(Buffer.byteLength(raw)>4096)throw new ApiError(413,'Sign-in request is too large.');
  let input:unknown;try{input=JSON.parse(raw);}catch{throw new ApiError(400,'Invalid sign-in request.');}
  const payload=input&&typeof input==='object'?input as Record<string,unknown>:{};
  const phone=crmMobile(String(payload.phone||''));
  const password=typeof payload.password==='string'?payload.password:'';
  if(!password||password.length>1024)throw new ApiError(400,'Enter your password.');
  const client=serverSupabase();
  const {data:profiles,error:profileError}=await client.from('profiles')
    .select('id,email,role,shop_id,is_active').eq('phone_number',phone).in('role',['MANAGER','STAFF']).limit(2);
  if(profileError)throw new ApiError(503,'Sign-in is temporarily unavailable.');
  const profile=profiles?.length===1?profiles[0]:null;
  // Keep the same response for unknown and invalid credentials.
  if(!profile?.email||profile.is_active!==true)throw new ApiError(401,'Invalid mobile number or password.');
  const url=(process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_ANON_KEY||process.env.VITE_SUPABASE_ANON_KEY||'';
  if(!key)throw new ApiError(503,'Sign-in is temporarily unavailable.');
  const auth=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data,error}=await auth.auth.signInWithPassword({email:profile.email,password});
  if(error||!data.session||data.user?.id!==profile.id)throw new ApiError(401,'Invalid mobile number or password.');
  return json(200,{success:true,data:{access_token:data.session.access_token,refresh_token:data.session.refresh_token}});
}
export async function handleApi(request:Request):Promise<Response>{
  const requestUrl=new URL(request.url);
  // The deployed health function is a stable concrete Vercel entry point.
  // Some installations do not expose newly added nested API functions.
  const path=requestUrl.pathname==='/api/health'
    ? requestUrl.searchParams.get('crm-mobile-login')==='1' ? '/api/auth/mobile-login'
      : requestUrl.searchParams.get('crm-account')==='1' ? '/api/admin/crm-account'
      : requestUrl.searchParams.get('staff-password')==='1' ? '/api/accounts/staff-password' : '/api/health'
    : requestUrl.pathname;
  try {
    if(!['/api/health','/api/auth/me','/api/auth/mobile-login','/api/cloudinary/upload','/api/accounts/provision','/api/accounts/staff-password','/api/admin/crm-account'].includes(path))return json(404,{success:false,error:'API route not found.'});
    if(request.method!==(['/api/health','/api/auth/me'].includes(path)?'GET':'POST'))return json(405,{success:false,error:'Method not allowed.'});
    const origin=request.headers.get('origin');
    const allowed=new Set([requestUrl.origin,...(process.env.API_ALLOWED_ORIGINS||'').split(',').map(v=>v.trim()).filter(Boolean)]);
    if(origin&&!allowed.has(origin)&&!(process.env.NODE_ENV!=='production'&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)))throw new ApiError(403,'Origin is not permitted.');
    if(path==='/api/health')return json(200,{success:true,data:{status:'ok'}});
    if(path==='/api/auth/mobile-login')return await signInCrmWithMobile(request);
    const user=await identity(request);
    await enforceRateLimit(path,user);
    if(path==='/api/auth/me')return json(200,{success:true,data:user});
    if(path==='/api/accounts/provision'){const result=await provisionAccount(request,user);return json(result.status,await result.json());}
    if(path==='/api/accounts/staff-password'){const result=await resetStaffPassword(request,user);return json(result.status,await result.json());}
    if(path==='/api/admin/crm-account')return upsertCrmAccount(request,user);
    const cloud=process.env.CLOUDINARY_CLOUD_NAME||'',apiKey=process.env.CLOUDINARY_API_KEY||'',secret=process.env.CLOUDINARY_API_SECRET||'';
    if(!/^[a-z0-9_-]+$/i.test(cloud)||!apiKey||!secret)throw new ApiError(503,'Server image-upload configuration is missing.');
    if(!request.headers.get('content-type')?.startsWith('multipart/form-data;'))throw new ApiError(415,'Use an image upload form.');
    const raw=await request.arrayBuffer();if(raw.byteLength>limit)throw new ApiError(413,'Upload must be smaller than 4 MB.');
    const form=await new Response(raw,{headers:{'Content-Type':request.headers.get('content-type')!}}).formData();
    const uploadScope=String(form.get('scope')||'staff');
    if(!['staff','profile','customer','branch-customer','private-document'].includes(uploadScope))throw new ApiError(400,'Invalid upload scope.');
    if(uploadScope==='customer' ? user.role!=='CUSTOMER' : uploadScope==='branch-customer' ? user.role!=='STAFF' : uploadScope==='profile' ? !['ADMIN','MANAGER','STAFF'].includes(user.role) : !['ADMIN','MANAGER'].includes(user.role))throw new ApiError(403,'This account cannot upload to the requested area.');
    const file=form.get('file');if(!file||typeof file==='string'||file.size===0)throw new ApiError(400,'Choose an image file.');
    if(file.size>4*1024*1024)throw new ApiError(413,'Image must be no larger than 4 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const mime=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?'image/jpeg':bytes[0]===0x89&&Buffer.from(bytes.subarray(1,8)).toString('hex')==='504e470d0a1a0a'?'image/png':Buffer.from(bytes.subarray(0,4)).toString()==='RIFF'&&Buffer.from(bytes.subarray(8,12)).toString()==='WEBP'?'image/webp':uploadScope==='private-document'&&Buffer.from(bytes.subarray(0,5)).toString()==='%PDF-'?'application/pdf':null;
    if(!mime||file.type!==mime)throw new ApiError(415,'Upload a valid JPEG, PNG, WebP or private PDF document.');
    const requested=String(form.get('folder')||'saloniq/uploads');
    const structuredFields={tableName:String(form.get('table_name')||''),recordId:String(form.get('record_id')||''),assetRole:String(form.get('asset_role')||'')};
    const structuredRequested=Object.values(structuredFields).some(Boolean);
    if(uploadScope==='profile'&&structuredRequested)throw new ApiError(400,'Profile photos cannot target other records.');
    if(structuredRequested&&!Object.values(structuredFields).every(Boolean))throw new ApiError(400,'Structured image uploads require table_name, record_id, and asset_role.');
    if(uploadScope==='branch-customer'&&structuredRequested)throw new ApiError(403,'Staff customer photos cannot target other records.');
    if(structuredRequested&&process.env.CLOUDINARY_STRUCTURED_UPLOADS_ENABLED!=='true')throw new ApiError(409,'Structured image uploads are not enabled for this deployment yet.');
    if(structuredRequested&&user.role!=='ADMIN')throw new ApiError(403,'Structured media migration uploads are currently limited to administrators.');
    if(!/^saloniq\/[a-zA-Z0-9_/-]+$/.test(requested)||requested.includes('..'))throw new ApiError(400,'Invalid image folder.');
    if(uploadScope==='branch-customer'&&(requested!=='saloniq/admin/customers'||!Number.isSafeInteger(Number(user.shopId))||Number(user.shopId)<1))throw new ApiError(403,'An assigned branch and customer photo are required.');
    if(user.role==='MANAGER'&&requested.startsWith('saloniq/public/'))throw new ApiError(403,'Only administrators may change public website images.');
    if(user.role==='MANAGER'&&!Number.isSafeInteger(Number(user.shopId)))throw new ApiError(403,'Assigned branch required.');
    let structuredTarget:ReturnType<typeof buildStructuredCloudinaryTarget>|null=null;
    if(structuredRequested){try{structuredTarget=buildStructuredCloudinaryTarget(structuredFields);}catch(error){throw new ApiError(400,error instanceof Error?error.message:'Invalid structured media target.');}}
    if(structuredTarget?.tableName==='private_documents'&&uploadScope!=='private-document')throw new ApiError(400,'Private documents require the private-document upload scope.');
    if(structuredTarget?.tableName!=='private_documents'&&structuredTarget&&uploadScope==='private-document')throw new ApiError(400,'The private-document scope may only target private_documents.');
    if(structuredTarget&&mime==='application/pdf')throw new ApiError(415,'The structured Cloudinary schema accepts document images, not PDF files.');
    const folder=structuredTarget?.folder||(uploadScope==='profile'?`saloniq/profiles/${user.id}`:uploadScope==='customer'?`saloniq/customers/${user.id}`:uploadScope==='branch-customer'?`saloniq/shops/${user.shopId}/customers`:uploadScope==='private-document'?`saloniq/private-documents/${user.role==='ADMIN'?'admin':`shops/${user.shopId}`}`:user.role==='ADMIN'?requested:`saloniq/shops/${user.shopId}/uploads`);
    const publicId=structuredTarget?.publicId||randomUUID();
    const body=new FormData();body.set('file',new Blob([bytes],{type:mime}),mime==='application/pdf'?'document.pdf':'image');body.set('folder',folder);body.set('public_id',publicId);body.set('overwrite','false');if(uploadScope==='private-document')body.set('type','authenticated');
    if(mime!=='application/pdf')body.set('transformation',uploadScope==='private-document'?'c_limit,w_2400,h_2400,q_90':'c_limit,w_2000,h_2000,q_auto');
    const resourceType=mime==='application/pdf'?'raw':'image';
    const upload=await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${resourceType}/upload`,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(apiKey+':'+secret).toString('base64')},body,signal:AbortSignal.timeout(25000)});
    if(!upload.ok)throw new ApiError(502,'Image provider could not confirm the upload.');
    const result=await upload.json();if(typeof result.secure_url!=='string'||!result.secure_url.startsWith('https://res.cloudinary.com/'+cloud+'/')||(uploadScope==='private-document'&&result.type!=='authenticated'))throw new ApiError(502,'Image provider returned an invalid confirmation.');
    return json(200,{success:true,data:{secure_url:result.secure_url,public_id:result.public_id,asset_id:result.asset_id??null,...(structuredTarget?{table_name:structuredTarget.tableName,record_id:structuredTarget.recordId,asset_role:structuredTarget.assetRole}:{})}});
  }catch(error){
    const status=error instanceof ApiError?error.status:502,requestId=randomUUID();
    if(status>=500)console.error(JSON.stringify({level:'error',event:'api_request_failed',requestId,method:request.method,path,status,errorType:error instanceof Error?error.name:'UnknownError'}));
    return json(status,{success:false,error:error instanceof ApiError?error.message:'The service could not complete this request. Please retry after checking connectivity.'},{...(error instanceof ApiError?error.headers:{}),'X-Request-ID':requestId});
  }
}
export default async function handler(req:IncomingMessage,res:ServerResponse){
  try {
    const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value);
    const chunks:Buffer[]=[];let size=0;
    if(!['GET','HEAD'].includes(req.method||'GET')){
      const parsed=(req as IncomingMessage & {body?:unknown}).body;
      if(parsed!==undefined&&parsed!==null){
        const contentType=String(req.headers['content-type']||'').toLowerCase();
        const data=Buffer.isBuffer(parsed)||typeof parsed==='string'
          ? Buffer.from(parsed)
          : contentType.startsWith('application/json')&&typeof parsed==='object'&&!Array.isArray(parsed)
            ? Buffer.from(JSON.stringify(parsed))
            : null;
        if(!data)throw new ApiError(400,'Expected an unmodified upload body.');
        if(data.length>limit)throw new ApiError(413,'Request body is too large.');chunks.push(data);
      }else for await(const chunk of req){const data=Buffer.from(chunk);size+=data.length;if(size>limit)throw new ApiError(413,'Upload must be smaller than 4 MB.');chunks.push(data);}
    }
    const host=headers.get('host')||'api.local';
    const response=await handleApi(new Request('https://'+host+req.url,{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})}));
    res.statusCode=response.status;response.headers.forEach((value,key)=>res.setHeader(key,value));res.end(await response.text());
  }catch(error){const response=json(error instanceof ApiError?error.status:400,{success:false,error:error instanceof ApiError?error.message:'Invalid request.'},error instanceof ApiError?error.headers:{});res.statusCode=response.status;response.headers.forEach((value,key)=>res.setHeader(key,value));res.end(await response.text());}
}
