-- Keep reset images in Supabase so the frontend contains no image defaults.
create table if not exists public.homepage_reset_templates (
  kind text primary key check (kind in ('hero','promotions','spaces','director')),
  items jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.homepage_reset_templates enable row level security;
revoke all on public.homepage_reset_templates from public, anon, authenticated;
grant select on public.homepage_reset_templates to authenticated;
drop policy if exists homepage_reset_templates_admin_read on public.homepage_reset_templates;
create policy homepage_reset_templates_admin_read on public.homepage_reset_templates
  for select to authenticated using (public.get_auth_user_role() = 'ADMIN');

insert into public.homepage_reset_templates (kind,items) values
('hero', '[
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754272/saloniq/public/banners/hero-banner-3.jpg","title":"G-Spirit Salon VIP","isActive":true,"to":"/services"},
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754270/saloniq/public/banners/hero-banner-2.jpg","title":"G-Spirit Salon Fire Haircut","isActive":true,"to":"/services"},
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754265/saloniq/public/banners/hero-banner-1.jpg","title":"G-Spirit Salon Hair Styling","isActive":true,"to":"/services"}
]'::jsonb),
('promotions', '[
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754281/saloniq/public/director/team-success.png","title":"G-Spirit Team - Teamwork is the Key to Success","isActive":true},
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754274/saloniq/public/director/5-generations.png","title":"Since 1930 - Tradition of 5 Generations in Talegaon","isActive":true},
  {"imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754278/saloniq/public/director/products-stylist.png","title":"Your Personal Stylist - Professional Retail & Styling","isActive":true}
]'::jsonb),
('spaces', '[
  {"title":"Styling Arena","subtitle":"Ergonomic hydraulic chairs, ambient vanity mirrors & daylight illumination","imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754364/saloniq/public/spaces/styling-arena.jpg","iconName":"Scissors","isActive":true},
  {"title":"Executive Floor","subtitle":"Spacious styling stations, professional styling trolleys & air-conditioned lounge","imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754360/saloniq/public/spaces/salon-floor.jpg","iconName":"Droplets","isActive":true},
  {"title":"Storefront & Entrance","subtitle":"Signature G-Spirit facade, glass entrance & welcoming reception lounge","imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754359/saloniq/public/spaces/salon-entrance.jpg","iconName":"Crown","isActive":true},
  {"title":"Honors & Boutique","subtitle":"Prestigious industry awards, sacred blessing shrine & professional product showcase","imageUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754362/saloniq/public/spaces/salon-reception.jpg","iconName":"Award","isActive":true}
]'::jsonb),
('director', '{
  "photoUrl":"https://res.cloudinary.com/wnxreq2w/image/upload/v1792754283/saloniq/public/static/director-profile.jpg",
  "tag":"FOUNDER & DIRECTOR","directorName":"Gaurav C. Shinde","designation":"Salon Director & Creative Hair Specialist",
  "experienceLabel":"8+ Years of Artistry","bio":"Guided by over 8 years of devotion to luxury hair architecture, precision styling, and personalized grooming therapies, Gaurav established G-Spirit Salon to deliver an unmatched standard of artistry and hospitality.",
  "whatsappUrl":"https://wa.me/918408018194","instagramUrl":"https://www.instagram.com/g_spirit_unisex_salon_?vrfl=YjlqYW9vZXc1dnA1",
  "facebookUrl":"https://www.facebook.com/share/1Dvy9FmXJs/","youtubeUrl":"https://youtube.com/@gspiritunisexsalon1737?si=35YObzzTzMtbh4-0",
  "statExperienceValue":"8+","statExperienceLabel":"Years of experience","statRatingValue":"4.9","statRatingLabel":"Client rating",
  "statLocationsValue":"6","statLocationsLabel":"Salon locations","statCertifiedValue":"100%","statCertifiedLabel":"Certified"
}'::jsonb)
on conflict (kind) do nothing;
