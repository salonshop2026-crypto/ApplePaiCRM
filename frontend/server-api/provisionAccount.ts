import { createClient } from '@supabase/supabase-js';

interface AccountBody {
  type: 'ADMIN' | 'STAFF';
  name: string;
  email: string;
  phone: string;
  password: string;
  gender?: string;
  shopId?: number;
  designation?: string;
  photo?: string;
  specialties?: string[];
  workingStart?: string;
  workingEnd?: string;
  aadhaarDocUrl?: string;
  panDocUrl?: string;
  aadhaarNumber?: string;
  panNumber?: string;
}

function normalizePhone(value: string): { local: string; auth: string } {
  const digits = value.replace(/\D/g, '');
  const local = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(local)) throw new Error('Enter a valid 10-digit Indian mobile number.');
  return { local, auth: `+91${local}` };
}

function validCloudinaryUrl(value?: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    const [, cloud, resource, delivery, ...assetPath] = url.pathname.split('/');
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' &&
      cloud === process.env.CLOUDINARY_CLOUD_NAME?.trim() && assetPath.some(Boolean) &&
      ['image', 'raw'].includes(resource) && ['upload', 'authenticated'].includes(delivery);
  } catch { return false; }
}

export async function provisionAccount(request: Request, actor: { role: string; id: string }): Promise<Response> {
  if (actor.role !== 'ADMIN') return new Response(JSON.stringify({ error: 'Only an admin can create accounts.' }), { status: 403 });
  let body: AccountBody;
  try { body = await request.json(); } catch { return new Response(JSON.stringify({ error: 'Invalid account details.' }), { status: 400 }); }
  if (!['ADMIN', 'STAFF'].includes(body.type) || !body.name?.trim() || !body.email?.includes('@') || !body.password || body.password.length < 8) {
    return new Response(JSON.stringify({ error: 'Name, email, and a password of at least 8 characters are required.' }), { status: 400 });
  }
  let phone: { local: string; auth: string };
  try { phone = normalizePhone(body.phone); } catch (error) { return new Response(JSON.stringify({ error: (error as Error).message }), { status: 400 }); }
  if (![body.photo, body.aadhaarDocUrl, body.panDocUrl].every(validCloudinaryUrl)) {
    return new Response(JSON.stringify({ error: 'Images and documents must use the salon Cloudinary account.' }), { status: 400 });
  }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!url || !secret) return new Response(JSON.stringify({ error: 'Server account provisioning is not configured.' }), { status: 503 });
  const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  const shopId = body.type === 'ADMIN' ? 1 : Number(body.shopId);
  if (!Number.isSafeInteger(shopId) || shopId < 1) return new Response(JSON.stringify({ error: 'A valid branch is required.' }), { status: 400 });
  const { data: shop, error: shopError } = await admin.from('shops').select('id').eq('id', shopId).maybeSingle();
  if (shopError || !shop) return new Response(JSON.stringify({ error: 'The selected branch does not exist.' }), { status: 400 });
  if (body.type === 'ADMIN') {
    const { count, error } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'ADMIN').eq('is_active', true);
    if (error || count == null) return new Response(JSON.stringify({ error: 'Could not verify the admin account limit.' }), { status: 503 });
    if (count >= 3) return new Response(JSON.stringify({ error: 'Maximum three active admins allowed.' }), { status: 409 });
  }
  const email = body.email.trim().toLowerCase();
  const userName = body.type === 'STAFF' ? phone.local : email;
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email, phone: phone.auth, password: body.password, email_confirm: true, phone_confirm: true,
  });
  if (authError || !created.user) return new Response(JSON.stringify({ error: authError?.message || 'Account could not be created.' }), { status: 409 });
  try {
    const { error: profileError } = await admin.from('profiles').insert({
      id: created.user.id, user_name: userName, full_name: body.name.trim(), email,
      phone_number: phone.local, role: body.type, shop_id: shopId, is_active: true,
      ...(body.type === 'ADMIN' ? { gender: body.gender || null } : {}),
      photo_url: body.photo || null,
    });
    if (profileError) throw profileError;
    let staffId: string | null = null;
    if (body.type === 'STAFF') {
      const { data: staff, error: staffError } = await admin.from('staff_members').insert({
        shop_id: shopId, name: body.name.trim(), role: body.designation || 'Stylist',
        phone_number: phone.local, email, user_name: phone.local, profile_user_id: created.user.id,
        photo: body.photo || null, available: true, specialties: body.specialties || [],
        working_start: body.workingStart || '09:00', working_end: body.workingEnd || '18:00',
        aadhaar_doc_url: body.aadhaarDocUrl || null, pan_doc_url: body.panDocUrl || null,
        aadhaar_number: body.aadhaarNumber || null, pan_number: body.panNumber || null,
      }).select('id').single();
      if (staffError || !staff) throw staffError || new Error('Staff record was not confirmed.');
      staffId = String(staff.id);
    }
    return new Response(JSON.stringify({ success: true, data: { id: created.user.id, staffId, userName, phone: phone.local } }), { status: 201 });
  } catch (error) {
    await admin.auth.admin.deleteUser(created.user.id);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Account save failed.' }), { status: 409 });
  }
}

export async function resetStaffPassword(request: Request, actor: { role: string }): Promise<Response> {
  if (actor.role !== 'ADMIN') return new Response(JSON.stringify({ error: 'Only an admin can reset staff passwords.' }), { status: 403 });
  const body = await request.json().catch(() => null) as { staffId?: string; password?: string } | null;
  if (!body?.staffId || !body.password || body.password.length < 8) return new Response(JSON.stringify({ error: 'A staff account and a password of at least 8 characters are required.' }), { status: 400 });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!url || !secret) return new Response(JSON.stringify({ error: 'Server account provisioning is not configured.' }), { status: 503 });
  const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  const respond = (status: number, message: string) => new Response(JSON.stringify({ error: message }), { status });
  const { data: staff, error } = await admin.from('staff_members')
    .select('id,name,phone_number,user_name,shop_id,profile_user_id').eq('id', body.staffId).maybeSingle();
  if (error) return respond(502, 'Staff account could not be checked.');
  if (!staff) return respond(404, 'Staff member was not found.');

  let authUserId = staff.profile_user_id as string | null;
  let createdAuthUserId: string | null = null;
  let phone: { local: string; auth: string } | null = null;
  if (!authUserId) {
    try { phone = normalizePhone(String(staff.phone_number || staff.user_name || '')); }
    catch { return respond(409, 'Set a valid mobile number for this staff member before resetting the password.'); }
    const { data: matches, error: profileError } = await admin.from('profiles')
      .select('id,role,shop_id').eq('phone_number', phone.local).eq('role', 'STAFF').limit(2);
    if (profileError) return respond(502, 'Staff login account could not be checked.');
    if ((matches?.length || 0) > 1) return respond(409, 'More than one staff login uses this mobile number.');
    if (matches?.length === 1) {
      const candidate = matches[0];
      const { data: otherStaff, error: linkError } = await admin.from('staff_members')
        .select('id').eq('profile_user_id', candidate.id).neq('id', staff.id).limit(1);
      if (linkError) return respond(502, 'Staff login link could not be checked.');
      if (otherStaff?.length || Number(candidate.shop_id) !== Number(staff.shop_id))
        return respond(409, 'This mobile number belongs to another staff account.');
      const { data: authAccount, error: authLookupError } = await admin.auth.admin.getUserById(candidate.id);
      if (authLookupError || !authAccount.user) return respond(409, 'The existing staff login is incomplete. Contact an administrator.');
      authUserId = candidate.id;
    } else {
      // Legacy staff can have no email or Auth account. A private login email lets
      // the existing mobile-number sign-in flow work without claiming another email.
      const loginEmail = `staff-${String(staff.id).toLowerCase()}@login.applepai.invalid`;
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: loginEmail, password: body.password, email_confirm: true,
        user_metadata: { full_name: staff.name, role: 'STAFF', shop_id: staff.shop_id, phone_number: phone.local },
      });
      if (createError || !created.user) return respond(409, createError?.message || 'Staff login account could not be created.');
      authUserId = created.user.id;
      createdAuthUserId = authUserId;
      const { error: saveError } = await admin.from('profiles').insert({
        id: authUserId, email: loginEmail, user_name: phone.local, full_name: staff.name,
        phone_number: phone.local, role: 'STAFF', shop_id: staff.shop_id, is_active: true, first_login: true,
      });
      if (saveError) {
        await admin.auth.admin.deleteUser(authUserId);
        return respond(502, 'Staff login profile could not be saved.');
      }
    }
    const { data: linked, error: saveLinkError } = await admin.from('staff_members')
      .update({ profile_user_id: authUserId, phone_number: phone.local, user_name: phone.local })
      .eq('id', staff.id).is('profile_user_id', null).select('id').maybeSingle();
    if (saveLinkError || !linked) {
      if (createdAuthUserId) await admin.auth.admin.deleteUser(createdAuthUserId);
      return respond(409, 'Staff login could not be linked. Please retry.');
    }
  }
  if (!authUserId) return respond(502, 'Staff login account could not be resolved.');
  const { data: linkedProfile, error: linkedProfileError } = await admin.from('profiles')
    .select('role').eq('id', authUserId).maybeSingle();
  if (linkedProfileError || linkedProfile?.role !== 'STAFF')
    return respond(409, 'This staff member is linked to a different account role. Repair the account link before resetting its password.');
  const { error: updateError } = await admin.auth.admin.updateUserById(authUserId, { password: body.password });
  if (updateError) return respond(502, 'Staff password could not be updated.');
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}
