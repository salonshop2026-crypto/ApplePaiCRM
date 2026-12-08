import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const backupRoot = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(repoRoot, 'step3_safety_backups', '2026-11-05T09-13-44-652Z');
const sourceDir = path.join(backupRoot, 'supabase');
const outputSql = path.join(repoRoot, 'supabase', 'migrations', '20261123_step3_gspirit_data_seed.sql');
const outputReport = path.join(backupRoot, 'data_migration_report.json');

const readJson = async (name) => JSON.parse(await fs.readFile(path.join(sourceDir, `${name}.json`), 'utf8'));
const tableNames = [
  'app_settings', 'appointments', 'customers', 'hero_banners', 'homepage_director_content',
  'homepage_promotional_banners', 'homepage_salon_spaces', 'inventory_items', 'operational_expenses',
  'payment_tally_settlements', 'profiles', 'public_notifications', 'services', 'shops',
  'staff_attendance', 'staff_expenses', 'staff_members', 'store_order_items', 'store_orders',
  'store_products', 'styles_showcase', 'tally_items',
];
const source = Object.fromEntries(await Promise.all(tableNames.map(async (name) => [name, await readJson(name)])));
const authUsers = await readJson('auth_users');
const mediaCopies = JSON.parse(await fs.readFile(path.join(backupRoot, 'media_copy_results.json'), 'utf8'));

const stableUuid = (scope, key) => {
  const bytes = crypto.createHash('sha256').update(`g-spirit-step3:${scope}:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const sql = (value) => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value) || typeof value === 'object') return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
  return `'${String(value).replaceAll("'", "''")}'`;
};
const arraySql = (values) => `array[${(values ?? []).map(sql).join(', ')}]::text[]`;
const insert = (table, row) => {
  const entries = Object.entries(row).filter(([, value]) => value !== undefined);
  return `insert into salon_v2.${table} (${entries.map(([key]) => key).join(', ')})\nvalues (${entries.map(([, value]) => value).join(', ')})\non conflict do nothing;`;
};
const normalizeSlug = (value, fallback) => {
  const slug = String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return slug || fallback;
};
const normalizePhone = (value) => String(value ?? '').trim() || null;
const normalizeEmail = (value) => String(value ?? '').trim() || null;
const uuidOrNull = (value, validIds) => value && validIds.has(String(value)) ? String(value) : null;
const startAt = (date, time) => `${date}T${time || '00:00:00'}+05:30`;
const addMinutes = (timestamp, minutes) => new Date(new Date(timestamp).getTime() + Number(minutes || 0) * 60_000).toISOString();
const cloudinaryPublicId = (url) => {
  const match = String(url ?? '').match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?(?:\?.*)?$/i);
  return match?.[1] ?? null;
};
const mediaKey = (table, recordId, column, url) => `${table}|${recordId ?? 'null'}|${column}|${url ?? ''}`;
const copiedMedia = new Map(mediaCopies.filter((item) => item.status === 'copied').map((item) => [
  mediaKey(item.source_table, item.source_record_id, item.source_column, item.source_url), item,
]));
const unresolvedMedia = [];
const media = (table, recordId, column, url) => {
  if (!url) return { url: null, publicId: null, assetId: null };
  const copied = copiedMedia.get(mediaKey(table, recordId, column, url));
  if (copied) return { url: copied.secure_url, publicId: copied.target_public_id, assetId: copied.asset_id ?? null };
  const publicId = cloudinaryPublicId(url) ?? `external/${crypto.createHash('sha256').update(url).digest('hex').slice(0, 20)}`;
  unresolvedMedia.push({ table, record_id: recordId, column, url, fallback_public_id: publicId });
  return { url, publicId, assetId: null };
};

const statements = ['begin;', "set local lock_timeout = '10s';", "set local statement_timeout = '120s';"];
const counts = {};
const add = (table, row) => {
  statements.push(insert(table, row));
  counts[table] = (counts[table] ?? 0) + 1;
};

const branchIds = new Map(source.shops.map((shop) => [String(shop.id), stableUuid('branch', shop.id)]));
const serviceIds = new Map(source.services.map((service) => [String(service.id), stableUuid('service', service.id)]));
const serviceVariantIds = new Map(source.services.map((service) => [String(service.id), stableUuid('service_variant', service.id)]));
const staffIds = new Set(source.staff_members.map((staff) => String(staff.id)));
const customerIds = new Set(source.customers.map((customer) => String(customer.id)));
const profileIds = new Set(source.profiles.map((profile) => String(profile.id)));
const inventoryIds = new Set(source.inventory_items.map((item) => String(item.id)));
const productIds = new Set(source.store_products.map((product) => String(product.id)));
const appointmentIds = new Set(source.appointments.map((appointment) => String(appointment.id)));

const primaryShop = source.shops.find((shop) => Number(shop.id) === 1) ?? source.shops[0];
const ownerName = primaryShop?.owner_name || 'Salon Owner';
const businessLogo = media('shops', primaryShop?.id, 'logo_url', primaryShop?.logo_url);
add('business_profile', {
  singleton: 'true', legal_name: sql('G-Spirit Salon'), display_name: sql('G-Spirit Salon'), slug: sql('g_spirit_salon'),
  owner_full_name: sql(ownerName), primary_phone_number: sql(normalizePhone(primaryShop?.phone_number)),
  email_address: sql(normalizeEmail(primaryShop?.email)), logo_image_url: sql(businessLogo.url),
  logo_image_public_id: sql(businessLogo.publicId), currency_code: sql('INR'), timezone_name: sql('Asia/Kolkata'),
  country_code: sql('IN'), is_active: 'true', created_at: sql(primaryShop?.created_at), updated_at: sql(primaryShop?.updated_at),
});

for (const shop of source.shops) {
  const branchId = branchIds.get(String(shop.id));
  const cover = media('shops', shop.id, 'logo_url', shop.logo_url);
  add('branches', {
    id: sql(branchId), name: sql(shop.shop_name.trim()), slug: sql(normalizeSlug(shop.shop_name.replace(/^G-Spirit Salon\s*-?\s*/i, ''), `branch_${shop.id}`)),
    branch_code: sql(`BR-${String(shop.id).padStart(2, '0')}`), address_line_1: sql(shop.address), phone_number: sql(normalizePhone(shop.phone_number)),
    email_address: sql(normalizeEmail(shop.email)), manager_name: sql(shop.manager_name),
    opening_hours_json: sql({ legacy_label: shop.opening_hours }), cover_image_url: sql(cover.url), cover_image_public_id: sql(cover.publicId),
    rating: Number(shop.rating ?? 0), display_order: Number(shop.id), is_publicly_visible: shop.is_available ? 'true' : 'false',
    is_active: shop.is_available ? 'true' : 'false', created_at: sql(shop.created_at), updated_at: sql(shop.updated_at),
  });
}

const appSettings = source.app_settings[0] ?? {};
add('business_settings', {
  singleton: 'true', public_catalog_branch_id: sql(branchIds.get(String(appSettings.public_catalog_shop_id)) ?? null),
  updated_at: sql(appSettings.updated_at),
});

for (const profile of source.profiles) {
  const role = String(profile.role).toLowerCase() === 'admin' ? 'admin' : String(profile.role).toLowerCase();
  const photo = media('profiles', profile.id, 'photo_url', profile.photo_url);
  add('user_profiles', {
    id: sql(profile.id), auth_user_id: sql(profile.id), full_name: sql(profile.full_name), email_address: sql(profile.email),
    phone_number: sql(normalizePhone(profile.phone_number)), role_code: sql(role), profile_image_url: sql(photo.url),
    profile_image_public_id: sql(photo.publicId), date_of_birth: sql(profile.date_of_birth), gender_code: sql(profile.gender?.toLowerCase() ?? null),
    is_active: profile.is_active ? 'true' : 'false', is_first_login: profile.first_login ? 'true' : 'false',
    created_at: sql(profile.created_at), updated_at: sql(profile.updated_at),
  });
  const branchId = branchIds.get(String(profile.shop_id));
  if (branchId) add('user_branch_assignments', {
    id: sql(stableUuid('user_branch_assignment', `${profile.id}:${branchId}`)), user_profile_id: sql(profile.id), branch_id: sql(branchId),
    assignment_role_code: sql(role), is_primary: 'true', created_at: sql(profile.created_at),
  });
}

for (const staff of source.staff_members) {
  const photo = media('staff_members', staff.id, 'photo', staff.photo);
  add('staff_members', {
    id: sql(staff.id), user_profile_id: sql(uuidOrNull(staff.profile_user_id, profileIds)),
    employee_code: sql(`EMP-${String(staff.id).slice(0, 8).toUpperCase()}`), full_name: sql(staff.name),
    email_address: sql(normalizeEmail(staff.email)), phone_number: sql(normalizePhone(staff.phone_number)),
    staff_type_code: sql('employee'), job_title: sql(staff.role), profile_image_url: sql(photo.url), profile_image_public_id: sql(photo.publicId),
    specialties: arraySql(staff.specialties), rating: Number(staff.rating ?? 0), is_available: staff.available ? 'true' : 'false',
    is_active: 'true', created_at: sql(staff.created_at), updated_at: sql(staff.updated_at),
  });
  const branchId = branchIds.get(String(staff.shop_id));
  if (branchId) add('staff_branch_assignments', {
    id: sql(stableUuid('staff_branch_assignment', `${staff.id}:${branchId}`)), staff_member_id: sql(staff.id), branch_id: sql(branchId),
    working_start_time: sql(staff.working_start), working_end_time: sql(staff.working_end), is_primary: 'true', is_active: 'true',
    created_at: sql(staff.created_at), updated_at: sql(staff.updated_at),
  });
}

const seenCustomerEmails = new Set();
for (const customer of source.customers) {
  const photo = media('customers', customer.id, 'photo', customer.photo);
  const normalizedCustomerEmail = normalizeEmail(customer.email)?.toLowerCase() ?? null;
  const duplicateEmail = normalizedCustomerEmail && seenCustomerEmails.has(normalizedCustomerEmail);
  if (normalizedCustomerEmail) seenCustomerEmails.add(normalizedCustomerEmail);
  const customerNotes = [
    customer.notes,
    duplicateEmail ? `Legacy duplicate email retained in migration audit: ${customer.email}` : null,
  ].filter(Boolean).join('\n') || null;
  add('customers', {
    id: sql(customer.id), auth_user_id: sql(customer.auth_user_id), full_name: sql(customer.name), phone_number: sql(customer.phone),
    email_address: sql(duplicateEmail ? null : normalizeEmail(customer.email)), date_of_birth: sql(customer.dob), gender_code: sql(customer.gender?.toLowerCase() ?? null),
    profile_image_url: sql(photo.url), profile_image_public_id: sql(photo.publicId), preferred_services: arraySql(customer.preferred_services),
    notes: sql(customerNotes), last_visit_at: sql(customer.last_visit), visit_count: Number(customer.visit_count ?? 0),
    total_spent_amount: Number(customer.total_spent ?? 0), pending_amount: Number(customer.pending_amount ?? 0), is_active: 'true',
    created_at: sql(customer.created_at), updated_at: sql(customer.updated_at),
  });
}

for (const service of source.services) {
  const id = serviceIds.get(String(service.id));
  const variantId = serviceVariantIds.get(String(service.id));
  const cover = media('services', service.id, 'photo_url', service.photo_url);
  const gender = ({ male: 'men', female: 'women', child: 'children', children: 'children' })[String(service.gender_applicable ?? '').toLowerCase()] ?? 'all';
  add('services', {
    id: sql(id), name: sql(service.service_name), category_code: sql(normalizeSlug(service.category, 'general')), description: sql(service.description),
    cover_image_url: sql(cover.url), cover_image_public_id: sql(cover.publicId), default_duration_minutes: Number(service.duration_minutes || 15),
    gender_applicability_code: sql(gender), badge_text: sql(service.badge), display_order: Number(service.display_order ?? 0),
    is_featured: service.is_featured ? 'true' : 'false', is_active: service.is_active ? 'true' : 'false',
    created_at: sql(service.created_at), updated_at: sql(service.updated_at),
  });
  add('service_variants', {
    id: sql(variantId), service_id: sql(id), name: sql('Standard'), duration_minutes: Number(service.duration_minutes || 15),
    default_price_amount: Number(service.total_price ?? 0), price_type_code: sql(['fixed','starting_from','range','consultation'].includes(service.price_type) ? service.price_type : 'fixed'),
    maximum_price_amount: sql(service.price_max), price_notes: sql(service.price_notes), display_order: 0,
    is_active: service.is_active ? 'true' : 'false', created_at: sql(service.created_at), updated_at: sql(service.updated_at),
  });
  const branchId = branchIds.get(String(service.shop_id));
  if (branchId) add('branch_service_prices', {
    id: sql(stableUuid('branch_service_price', `${service.shop_id}:${service.id}`)), branch_id: sql(branchId), service_variant_id: sql(variantId),
    price_amount: Number(service.total_price ?? 0), maximum_price_amount: sql(service.price_max), duration_minutes: Number(service.duration_minutes || 15),
    is_available: service.is_active ? 'true' : 'false', created_at: sql(service.created_at), updated_at: sql(service.updated_at),
  });
}

const skippedRows = [];
const adjustedRows = [];
for (const expense of source.operational_expenses) {
  if (!(Number(expense.amount) > 0)) {
    skippedRows.push({ source_table: 'operational_expenses', source_id: expense.id, reason: 'target expense amount must be greater than zero' });
    continue;
  }
  add('expenses', {
    id: sql(expense.id), branch_id: sql(branchIds.get(String(expense.shop_id))), staff_member_id: sql(uuidOrNull(expense.reference_id, staffIds)),
    expense_number: sql(`LEGACY-OPEX-${String(expense.id).slice(0, 8).toUpperCase()}`), expense_type_code: sql('operational'),
    title: sql(expense.title), category_code: sql(normalizeSlug(expense.category, 'other')), amount: Number(expense.amount), expense_date: sql(expense.expense_date),
    payment_status_code: sql(expense.payment_status === 'paid' ? 'paid' : 'unpaid'), notes: sql(expense.notes),
    created_at: sql(expense.created_at), updated_at: sql(expense.updated_at),
  });
}
for (const expense of source.staff_expenses) {
  add('expenses', {
    id: sql(expense.id), branch_id: sql(branchIds.get(String(expense.shop_id))), staff_member_id: sql(uuidOrNull(expense.staff_id, staffIds)),
    expense_number: sql(`LEGACY-SEXP-${String(expense.id).slice(0, 8).toUpperCase()}`), expense_type_code: sql('staff_reimbursement'),
    title: sql(`${expense.staff_name || 'Staff'} - ${expense.category || 'Expense'}`), category_code: sql(normalizeSlug(expense.category, 'other')),
    amount: Number(expense.amount), expense_date: sql(expense.expense_date), payment_status_code: sql('paid'), notes: sql(expense.note),
    deferred_to_month: sql(expense.deferred_to_month), created_at: sql(expense.created_at), updated_at: sql(expense.updated_at),
  });
}

for (const settlement of source.payment_tally_settlements) {
  if (!staffIds.has(String(settlement.staff_id))) {
    skippedRows.push({ source_table: 'payment_tally_settlements', source_id: settlement.request_id, reason: 'staff member not found in backup' });
    continue;
  }
  add('staff_settlements', {
    id: sql(settlement.request_id), branch_id: sql(branchIds.get(String(settlement.shop_id))), staff_member_id: sql(settlement.staff_id),
    settlement_month: sql(settlement.settlement_month), expense_amount: Number(settlement.expense_amount ?? 0),
    credit_deduction_amount: Number(settlement.loan_amount ?? 0), net_settlement_amount: Number(-(Number(settlement.expense_amount ?? 0) + Number(settlement.loan_amount ?? 0))),
    status_code: sql('paid'), settled_at: sql(settlement.response?.settled_at ?? settlement.created_at),
    settled_by_user_profile_id: sql(uuidOrNull(settlement.actor_id, profileIds)), notes: sql('Migrated from payment_tally_settlements'),
    created_at: sql(settlement.created_at), updated_at: sql(settlement.created_at),
  });
}

for (const attendance of source.staff_attendance) {
  if (!staffIds.has(String(attendance.staff_id))) continue;
  const punchIn = attendance.punch_in_time ? `${attendance.date} ${attendance.punch_in_time} +05:30` : null;
  add('staff_attendance', {
    id: sql(attendance.id), branch_id: sql(branchIds.get(String(attendance.shop_id))), staff_member_id: sql(attendance.staff_id),
    attendance_date: sql(attendance.date), punch_in_at: sql(punchIn), status_code: sql(String(attendance.status).toLowerCase()),
    approval_status_code: sql(attendance.is_approved ? 'approved' : 'pending'),
    approved_by_user_profile_id: sql(source.profiles.find((profile) => profile.user_name === attendance.approved_by)?.id ?? null),
    approved_at: sql(attendance.approved_at), notes: sql(attendance.notes), created_at: sql(attendance.created_at), updated_at: sql(attendance.updated_at),
  });
}

for (const banner of source.hero_banners) {
  const desktop = media('hero_banners', banner.id, 'image_url', banner.image_url);
  const mobile = media('hero_banners', banner.id, 'mobile_image_url', banner.mobile_image_url);
  add('hero_banners', {
    id: sql(banner.id), branch_id: sql(branchIds.get(String(banner.shop_id)) ?? null), title: sql(banner.title), headline: sql(banner.headline),
    subtitle: sql(banner.subtitle), badge_text: sql(banner.badge), desktop_image_url: sql(desktop.url), desktop_image_public_id: sql(desktop.publicId),
    mobile_image_url: sql(mobile.url), mobile_image_public_id: sql(mobile.publicId), call_to_action_text: sql(banner.cta_text),
    call_to_action_url: sql(banner.cta_url), starts_at: sql(banner.start_date), ends_at: sql(banner.end_date), display_order: Number(banner.display_order ?? 0),
    is_active: banner.is_active ? 'true' : 'false', created_at: sql(banner.created_at), updated_at: sql(banner.updated_at),
  });
}
for (const banner of source.homepage_promotional_banners) {
  const image = media('homepage_promotional_banners', banner.id, 'image_url', banner.image_url);
  add('promotional_banners', {
    id: sql(banner.id), title: sql(banner.title), image_url: sql(image.url), image_public_id: sql(image.publicId), cloudinary_asset_id: sql(image.assetId),
    alt_text: sql(banner.title || 'Promotional banner'), display_order: Number(banner.display_order ?? 0), is_active: banner.is_active ? 'true' : 'false',
    created_at: sql(banner.created_at), updated_at: sql(banner.updated_at),
  });
}
for (const space of source.homepage_salon_spaces) {
  const image = media('homepage_salon_spaces', space.id, 'image_url', space.image_url);
  add('salon_spaces', {
    id: sql(space.id), name: sql(space.title), description: sql(space.subtitle), cover_image_url: sql(image.url), cover_image_public_id: sql(image.publicId),
    cloudinary_asset_id: sql(image.assetId), alt_text: sql(space.title || 'Salon space'), icon_code: sql(space.icon_name),
    display_order: Number(space.display_order ?? 0), is_active: space.is_active ? 'true' : 'false', created_at: sql(space.created_at), updated_at: sql(space.updated_at),
  });
}
for (const director of source.homepage_director_content) {
  const recordId = mediaCopies.find((item) => item.source_table === 'homepage_director_content' && item.status === 'copied')?.target_record_id
    ?? stableUuid('director_profile', 'singleton');
  const photo = media('homepage_director_content', null, 'photo_url', director.photo_url);
  add('director_profiles', {
    id: sql(recordId), full_name: sql(director.director_name), designation: sql(director.designation), tag_text: sql(director.tag),
    experience_label: sql(director.experience_label), biography: sql(director.bio), profile_image_url: sql(photo.url),
    profile_image_public_id: sql(photo.publicId), cloudinary_asset_id: sql(photo.assetId), whatsapp_url: sql(director.whatsapp_url),
    instagram_url: sql(director.instagram_url), facebook_url: sql(director.facebook_url), youtube_url: sql(director.youtube_url),
    statistics_json: sql([
      { value: director.stat_experience_value, label: director.stat_experience_label },
      { value: director.stat_rating_value, label: director.stat_rating_label },
      { value: director.stat_locations_value, label: director.stat_locations_label },
      { value: director.stat_certified_value, label: director.stat_certified_label },
    ]), updated_at: sql(director.updated_at),
  });
}

for (const style of source.styles_showcase) {
  const before = media('styles_showcase', style.id, 'before_image', style.before_image);
  const after = media('styles_showcase', style.id, 'after_image', style.after_image);
  const mode = style.image_mode === 'single' ? 'single_image' : style.image_mode;
  add('style_showcase_items', {
    id: sql(style.id), branch_id: sql(branchIds.get(String(style.shop_id)) ?? null), service_id: sql(serviceIds.get(String(style.service_id)) ?? null),
    title: sql(style.title), category_code: sql(normalizeSlug(style.category, 'general')), description: sql(style.description), price_amount: sql(style.price),
    media_type_code: sql(mode), primary_image_url: sql(mode === 'single_image' || mode === 'video' ? before.url : null),
    primary_image_public_id: sql(mode === 'single_image' || mode === 'video' ? before.publicId : null), before_image_url: sql(mode === 'before_after' ? before.url : null),
    before_image_public_id: sql(mode === 'before_after' ? before.publicId : null), after_image_url: sql(mode === 'before_after' ? after.url : null),
    after_image_public_id: sql(mode === 'before_after' ? after.publicId : null), video_url: sql(style.video_url), display_order: 0,
    is_published: style.is_published ? 'true' : 'false', created_at: sql(style.created_at), updated_at: sql(style.updated_at),
  });
}

for (const notification of source.public_notifications) {
  const image = media('public_notifications', notification.id, 'image_url', notification.image_url);
  add('notifications', {
    id: sql(notification.id), branch_id: sql(branchIds.get(String(notification.shop_id)) ?? null), notification_type_code: sql(notification.category || 'general'),
    title: sql(notification.title), message: sql(notification.message), notification_image_url: sql(image.url), notification_image_public_id: sql(image.publicId),
    call_to_action_text: sql(notification.cta_text), call_to_action_url: sql(notification.cta_url), status_code: sql(notification.status),
    scheduled_at: sql(notification.scheduled_at), expires_at: sql(notification.expires_at), published_at: sql(notification.status === 'published' ? notification.updated_at : null),
    created_at: sql(notification.created_at), updated_at: sql(notification.updated_at),
  });
  for (const audience of notification.audiences ?? ['public']) add('notification_audiences', {
    id: sql(stableUuid('notification_audience', `${notification.id}:${audience}`)), notification_id: sql(notification.id),
    audience_role_code: sql(audience === 'all' ? 'public' : audience),
  });
}

for (const item of source.inventory_items) {
  const image = media('inventory_items', item.id, 'image', item.image);
  add('inventory_items', {
    id: sql(item.id), sku: sql(item.sku), name: sql(item.name), category_code: sql(normalizeSlug(item.category, 'general')), brand_name: sql(item.brand),
    description: sql(item.description), unit_code: sql(['unit','piece','ml','litre','gram','kilogram','pack','box'].includes(String(item.unit).toLowerCase()) ? String(item.unit).toLowerCase() : 'unit'),
    item_image_url: sql(image.url), item_image_public_id: sql(image.publicId), default_unit_cost_amount: Number(item.cost ?? 0),
    reorder_level_quantity: Number(item.min_threshold ?? 0), is_sellable: productIds.size && source.store_products.some((product) => product.inventory_item_id === item.id) ? 'true' : 'false',
    is_active: item.is_archived ? 'false' : 'true', created_at: sql(item.created_at), updated_at: sql(item.updated_at),
  });
  add('branch_inventory_balances', {
    id: sql(stableUuid('branch_inventory_balance', `${item.shop_id}:${item.id}`)), branch_id: sql(branchIds.get(String(item.shop_id))),
    inventory_item_id: sql(item.id), available_quantity: Number(item.stock ?? 0), in_use_quantity: Number(item.in_use_stock ?? 0),
    version_number: Number(item.stock_version ?? 0), updated_at: sql(item.updated_at),
  });
}

const serviceById = new Map(source.services.map((service) => [String(service.id), service]));
const appointmentStatusPriority = { completed: 5, in_progress: 4, confirmed: 3, scheduled: 2, pending: 1 };
const keptIntervalsByStaff = new Map();
const overlapUnassignedAppointmentIds = new Set();
for (const appointment of [...source.appointments].sort((left, right) => {
  const priorityDelta = (appointmentStatusPriority[right.status] ?? 0) - (appointmentStatusPriority[left.status] ?? 0);
  if (priorityDelta) return priorityDelta;
  return startAt(left.appointment_date, left.appointment_time).localeCompare(startAt(right.appointment_date, right.appointment_time));
})) {
  if (!appointment.staff_member_id || !staffIds.has(String(appointment.staff_member_id)) || ['cancelled', 'no_show'].includes(appointment.status)) continue;
  const start = startAt(appointment.appointment_date, appointment.appointment_time);
  const end = addMinutes(start, Number(appointment.booked_duration_minutes || 15));
  const intervals = keptIntervalsByStaff.get(String(appointment.staff_member_id)) ?? [];
  const overlaps = intervals.some((interval) => new Date(start) < new Date(interval.end) && new Date(end) > new Date(interval.start));
  if (overlaps) {
    overlapUnassignedAppointmentIds.add(String(appointment.id));
    adjustedRows.push({
      source_table: 'appointments', source_id: appointment.id,
      adjustment: 'primary_staff_member_id set to null because legacy appointment overlaps a higher-priority appointment for the same staff member',
      preserved_staff_member_id: appointment.staff_member_id,
    });
  } else {
    intervals.push({ start, end, appointment_id: appointment.id });
    keptIntervalsByStaff.set(String(appointment.staff_member_id), intervals);
  }
}
for (const appointment of source.appointments) {
  const start = startAt(appointment.appointment_date, appointment.appointment_time);
  const duration = Number(appointment.booked_duration_minutes || 15);
  const total = Number(appointment.total ?? 0);
  const paid = Math.min(Number(appointment.paid_amount ?? 0), total);
  add('appointments', {
    id: sql(appointment.id), appointment_number: sql(`LEGACY-APT-${String(appointment.id).slice(0, 8).toUpperCase()}`),
    branch_id: sql(branchIds.get(String(appointment.shop_id))), customer_id: sql(uuidOrNull(appointment.customer_id, customerIds)),
    primary_staff_member_id: sql(overlapUnassignedAppointmentIds.has(String(appointment.id)) ? null : uuidOrNull(appointment.staff_member_id, staffIds)), customer_name_snapshot: sql(appointment.customer_name),
    customer_phone_snapshot: sql(normalizePhone(appointment.customer_phone)), appointment_start_at: sql(start), appointment_end_at: sql(addMinutes(start, duration)),
    status_code: sql(appointment.status), booking_source_code: sql('admin'), subtotal_amount: total, total_amount: total, paid_amount: paid,
    payment_status_code: sql(paid >= total && total > 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid'), customer_notes: sql(appointment.notes),
    created_at: sql(appointment.created_at), updated_at: sql(appointment.updated_at),
  });
  const ids = appointment.service_ids ?? [];
  const names = appointment.service_names ?? [];
  if (ids.length) ids.forEach((sourceServiceId, index) => {
    const service = serviceById.get(String(sourceServiceId));
    add('appointment_services', {
      id: sql(stableUuid('appointment_service', `${appointment.id}:${index}`)), appointment_id: sql(appointment.id),
      service_id: sql(serviceIds.get(String(sourceServiceId)) ?? null), service_variant_id: sql(serviceVariantIds.get(String(sourceServiceId)) ?? null),
      assigned_staff_member_id: sql(uuidOrNull(appointment.staff_member_id, staffIds)), service_name_snapshot: sql(names[index] ?? service?.service_name ?? appointment.service_name),
      service_variant_name_snapshot: sql('Standard'), duration_minutes_snapshot: Number(service?.duration_minutes ?? Math.max(1, Math.floor(duration / ids.length))),
      unit_price_amount: Number(service?.total_price ?? 0), line_total_amount: Number(service?.total_price ?? 0), display_order: index,
      created_at: sql(appointment.created_at),
    });
  });
  if (paid > 0) add('appointment_payments', {
    id: sql(stableUuid('appointment_payment', appointment.id)), appointment_id: sql(appointment.id), transaction_type_code: sql('payment'), amount: paid,
    payment_method_code: sql(['cash','upi','card','bank_transfer','wallet'].includes(appointment.payment_method) ? appointment.payment_method : 'other'),
    payment_status_code: sql('completed'), paid_at: sql(appointment.updated_at), notes: sql('Migrated from legacy appointment payment columns'),
    created_at: sql(appointment.updated_at),
  });
}

for (const tally of source.tally_items) {
  if (tally.appointment_id && appointmentIds.has(String(tally.appointment_id))) continue;
  const start = startAt(tally.entry_date, tally.entry_time);
  const matched = (tally.services ?? []).map((line) => source.services.find((service) => service.service_name === line.name));
  const duration = matched.reduce((sum, service) => sum + Number(service?.duration_minutes ?? 15), 0) || 15;
  const staff = source.staff_members.find((member) => member.name === tally.staff_name && String(member.shop_id) === String(tally.shop_id));
  const tallyEnd = addMinutes(start, duration);
  const staffIntervals = staff ? (keptIntervalsByStaff.get(String(staff.id)) ?? []) : [];
  const tallyOverlaps = Boolean(staff && staffIntervals.some((interval) => new Date(start) < new Date(interval.end) && new Date(tallyEnd) > new Date(interval.start)));
  if (staff && tallyOverlaps) adjustedRows.push({
    source_table: 'tally_items', source_id: tally.id,
    adjustment: 'primary_staff_member_id set to null because legacy tally entry overlaps another appointment for the same staff member',
    preserved_staff_member_id: staff.id,
  });
  if (staff && !tallyOverlaps) {
    staffIntervals.push({ start, end: tallyEnd, appointment_id: tally.id });
    keptIntervalsByStaff.set(String(staff.id), staffIntervals);
  }
  add('appointments', {
    id: sql(tally.id), appointment_number: sql(`LEGACY-TALLY-${String(tally.id).slice(0, 8).toUpperCase()}`), branch_id: sql(branchIds.get(String(tally.shop_id))),
    primary_staff_member_id: sql(tallyOverlaps ? null : (staff?.id ?? null)), customer_name_snapshot: sql(tally.customer_name), customer_phone_snapshot: sql(tally.customer_phone),
    appointment_start_at: sql(start), appointment_end_at: sql(addMinutes(start, duration)), status_code: sql('completed'), booking_source_code: sql('walk_in'),
    subtotal_amount: Number(tally.total_cost), total_amount: Number(tally.total_cost), paid_amount: tally.payment_status === 'completed' ? Number(tally.total_cost) : 0,
    payment_status_code: sql(tally.payment_status === 'completed' ? 'paid' : 'unpaid'), created_at: sql(tally.created_at), updated_at: sql(tally.updated_at),
  });
  (tally.services ?? []).forEach((line, index) => {
    const service = matched[index];
    add('appointment_services', {
      id: sql(stableUuid('tally_service', `${tally.id}:${index}`)), appointment_id: sql(tally.id), service_id: sql(service ? serviceIds.get(String(service.id)) : null),
      service_variant_id: sql(service ? serviceVariantIds.get(String(service.id)) : null), assigned_staff_member_id: sql(staff?.id ?? null),
      service_name_snapshot: sql(line.name), service_variant_name_snapshot: sql('Standard'), duration_minutes_snapshot: Number(service?.duration_minutes ?? 15),
      unit_price_amount: Number(line.price ?? 0), line_total_amount: Number(line.price ?? 0), display_order: index, created_at: sql(tally.created_at),
    });
  });
  if (tally.payment_status === 'completed' && Number(tally.total_cost) > 0) add('appointment_payments', {
    id: sql(stableUuid('tally_payment', tally.id)), appointment_id: sql(tally.id), transaction_type_code: sql('payment'), amount: Number(tally.total_cost),
    payment_method_code: sql(['cash','upi','card','bank_transfer','wallet'].includes(tally.payment_method) ? tally.payment_method : 'other'),
    payment_status_code: sql('completed'), provider_reference: sql(tally.upi_transaction_id), paid_at: sql(tally.updated_at),
    notes: sql('Migrated from legacy tally item'), created_at: sql(tally.created_at),
  });
}

for (const product of source.store_products) {
  const primary = media('store_products', product.id, 'image', product.image);
  add('store_products', {
    id: sql(product.id), inventory_item_id: sql(uuidOrNull(product.inventory_item_id, inventoryIds)), name: sql(product.name),
    category_code: sql(normalizeSlug(product.category, 'general')), brand_name: sql(product.brand), description: sql(product.description),
    primary_image_url: sql(primary.url), primary_image_public_id: sql(primary.publicId), selling_price_amount: Number(product.price ?? 0),
    status_code: sql(['draft','active','inactive','out_of_stock'].includes(product.status) ? product.status : 'active'),
    is_featured: 'false', created_at: sql(product.created_at), updated_at: sql(product.updated_at),
  });
  const images = [...new Set((product.images?.length ? product.images : [product.image]).filter(Boolean))];
  images.forEach((url, index) => {
    const image = media('store_products', product.id, index === 0 ? 'image' : 'images', url);
    add('store_product_images', {
      id: sql(stableUuid('store_product_image', `${product.id}:${index}`)), store_product_id: sql(product.id), image_url: sql(image.url),
      image_public_id: sql(image.publicId), cloudinary_asset_id: sql(image.assetId), alt_text: sql(product.name), display_order: index,
      is_primary: index === 0 ? 'true' : 'false', created_at: sql(product.created_at),
    });
  });
}

for (const order of source.store_orders) {
  const total = Number(order.total_amount ?? 0);
  const paymentComplete = order.payment_status === 'completed' || order.payment_status === 'paid';
  add('store_orders', {
    id: sql(order.id), order_number: sql(order.order_number), branch_id: sql(branchIds.get(String(order.shop_id))),
    customer_id: sql(uuidOrNull(order.customer_id, customerIds)), customer_name_snapshot: sql(order.customer_name), customer_phone_snapshot: sql(order.customer_phone),
    delivery_type_code: sql(order.delivery_type), delivery_address_json: order.address ? sql(typeof order.address === 'object' ? order.address : { address: order.address }) : 'null',
    order_status_code: sql(order.order_status), payment_status_code: sql(paymentComplete ? 'paid' : order.payment_status === 'pending' ? 'pending' : 'unpaid'),
    payment_method_code: sql(order.payment_method), subtotal_amount: Number(order.subtotal_amount ?? total), tax_amount: Number(order.tax_amount ?? 0),
    fee_amount: Number(order.fee_amount ?? 0), total_amount: total, paid_amount: paymentComplete ? total : 0,
    tax_details_json: sql(order.tax_details ?? []), fee_details_json: sql(order.fee_details ?? []), customer_notes: sql(order.notes),
    inventory_deducted_at: sql(order.inventory_deducted_at), payment_collected_at: sql(order.payment_collected_at),
    completed_at: sql(order.order_status === 'completed' ? order.updated_at : null), created_at: sql(order.created_at), updated_at: sql(order.updated_at),
  });
  if (paymentComplete && total > 0) add('store_order_payments', {
    id: sql(stableUuid('store_order_payment', order.id)), store_order_id: sql(order.id), transaction_type_code: sql('payment'), amount: total,
    payment_method_code: sql(order.payment_method), payment_status_code: sql('completed'), paid_at: sql(order.payment_collected_at ?? order.updated_at),
    notes: sql('Migrated from legacy store order payment fields'), created_at: sql(order.updated_at),
  });
}
for (const item of source.store_order_items) {
  const order = source.store_orders.find((candidate) => candidate.id === item.order_id);
  add('store_order_items', {
    id: sql(item.id), store_order_id: sql(item.order_id), store_product_id: sql(uuidOrNull(item.product_id, productIds)),
    product_name_snapshot: sql(item.product_name), product_image_url_snapshot: sql(item.product_image), unit_price_amount: Number(item.price ?? 0),
    quantity: Number(item.quantity ?? 1), line_total_amount: Number(item.price ?? 0) * Number(item.quantity ?? 1),
  });
  if (!order) skippedRows.push({ source_table: 'store_order_items', source_id: item.id, reason: 'parent order missing' });
}

for (const skipped of skippedRows) add('audit_logs', {
  id: sql(stableUuid('migration_skip', `${skipped.source_table}:${skipped.source_id}`)), action_code: sql('migration_row_skipped'),
  entity_table_name: sql(skipped.source_table), new_values_json: sql(skipped), created_at: 'now()',
});
for (const adjusted of adjustedRows) add('audit_logs', {
  id: sql(stableUuid('migration_adjustment', `${adjusted.source_table}:${adjusted.source_id}`)), action_code: sql('migration_assignment_adjusted'),
  entity_table_name: sql(adjusted.source_table), entity_record_id: sql(adjusted.source_id), new_values_json: sql(adjusted), created_at: 'now()',
});

statements.push('commit;');
const generatedSql = `-- Generated from the verified Step 3 safety backup.\n-- Additive and idempotent: legacy public tables remain untouched.\n\n${statements.join('\n\n')}\n`;
await fs.writeFile(outputSql, generatedSql, 'utf8');

const report = {
  generated_at: new Date().toISOString(), backup_root: backupRoot, source_rows: Object.fromEntries(tableNames.map((name) => [name, source[name].length])),
  target_rows_planned: counts, total_target_rows_planned: Object.values(counts).reduce((sum, count) => sum + count, 0),
  auth_users_in_backup: authUsers.length, unresolved_media_references: unresolvedMedia, skipped_source_rows: skippedRows,
  adjusted_source_rows: adjustedRows,
  safety: { deletes_legacy_data: false, updates_legacy_data: false, idempotent_inserts: true, transaction_wrapped: true },
};
await fs.writeFile(outputReport, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ outputSql, outputReport, ...report }, null, 2));
