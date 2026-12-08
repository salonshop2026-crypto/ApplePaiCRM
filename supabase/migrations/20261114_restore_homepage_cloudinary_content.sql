-- Restore the public homepage collections when no records exist. The assets
-- already live in Cloudinary; only their URLs and presentation data are stored.
-- Never replace or reactivate content that an editor has saved or disabled.
begin;

do $$
begin
  if not exists (select 1 from public.hero_banners where shop_id is null) then
    insert into public.hero_banners
      (shop_id, image_url, title, duration_type, display_order, is_active, cta_url)
    values
      (null, 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754272/saloniq/public/banners/hero-banner-3.jpg', 'G-Spirit Salon VIP', 'permanent', 0, true, '/services'),
      (null, 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754270/saloniq/public/banners/hero-banner-2.jpg', 'G-Spirit Salon Fire Haircut', 'permanent', 1, true, '/services'),
      (null, 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754265/saloniq/public/banners/hero-banner-1.jpg', 'G-Spirit Salon Hair Styling', 'permanent', 2, true, '/services');
  end if;

  if not exists (select 1 from public.homepage_promotional_banners) then
    insert into public.homepage_promotional_banners
      (image_url, title, display_order, is_active)
    values
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754281/saloniq/public/director/team-success.png', 'G-Spirit Team - Teamwork is the Key to Success', 0, true),
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754274/saloniq/public/director/5-generations.png', 'Since 1930 - Tradition of 5 Generations in Talegaon', 1, true),
      ('https://res.cloudinary.com/wnxreq2w/image/upload/v1792754278/saloniq/public/director/products-stylist.png', 'Your Personal Stylist - Professional Retail & Styling', 2, true);
  end if;

  if not exists (select 1 from public.homepage_salon_spaces) then
    insert into public.homepage_salon_spaces
      (title, subtitle, image_url, icon_name, display_order, is_active)
    values
      ('Styling Arena', 'Ergonomic hydraulic chairs, ambient vanity mirrors & daylight illumination', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754364/saloniq/public/spaces/styling-arena.jpg', 'Scissors', 0, true),
      ('Executive Floor', 'Spacious styling stations, professional styling trolleys & air-conditioned lounge', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754360/saloniq/public/spaces/salon-floor.jpg', 'Droplets', 1, true),
      ('Storefront & Entrance', 'Signature G-Spirit facade, glass entrance & welcoming reception lounge', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754359/saloniq/public/spaces/salon-entrance.jpg', 'Crown', 2, true),
      ('Honors & Boutique', 'Prestigious industry awards, sacred blessing shrine & professional product showcase', 'https://res.cloudinary.com/wnxreq2w/image/upload/v1792754362/saloniq/public/spaces/salon-reception.jpg', 'Award', 3, true);
  end if;
end;
$$;

commit;
