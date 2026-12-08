-- Prepared locally. Review prerequisites, role tests and recovery before rollout.
begin;
create or replace function public.reset_homepage_collection(p_kind text,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare item jsonb; answer jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Administrator access required';end if;
  if p_kind is null or p_kind not in ('promotions','spaces','hero') or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>30 then raise exception 'Invalid homepage collection';end if;
  -- Serializes resets and keeps delete, insert and returned identities atomic.
  perform pg_advisory_xact_lock(hashtextextended('homepage-reset:'||p_kind,0));
  for item in select value from jsonb_array_elements(p_items) loop
    if nullif(trim(item->>'imageUrl'),'') is null or item->>'imageUrl' !~ '^https://' or nullif(trim(item->>'title'),'') is null then raise exception 'Each item needs a title and HTTPS image';end if;
  end loop;
  if p_kind='hero' then
    delete from public.hero_banners where shop_id is null;
    insert into public.hero_banners(id,shop_id,image_url,title,display_order,is_active,duration_type,headline,subtitle,badge,cta_text,cta_url,mobile_image_url)
    select gen_random_uuid(),null,v->>'imageUrl',v->>'title',(ordinality-1)::integer,coalesce((v->>'isActive')::boolean,true),'permanent',coalesce(v->>'headline',''),coalesce(v->>'subtitle',''),coalesce(v->>'tag',''),coalesce(v->>'ctaText',''),coalesce(v->>'to','/services'),v->>'mobileSrc' from jsonb_array_elements(p_items) with ordinality as x(v,ordinality);
    select coalesce(jsonb_agg(to_jsonb(b) order by b.display_order),'[]'::jsonb) into answer from public.hero_banners b where b.shop_id is null;
  elsif p_kind='promotions' then
    delete from public.homepage_promotional_banners;
    insert into public.homepage_promotional_banners(id,image_url,title,display_order,is_active)
      select gen_random_uuid(),v->>'imageUrl',v->>'title',(ordinality-1)::integer,coalesce((v->>'isActive')::boolean,true) from jsonb_array_elements(p_items) with ordinality as x(v,ordinality);
    select coalesce(jsonb_agg(to_jsonb(b) order by b.display_order),'[]'::jsonb) into answer from public.homepage_promotional_banners b;
  else
    delete from public.homepage_salon_spaces;
    insert into public.homepage_salon_spaces(id,title,subtitle,image_url,icon_name,display_order,is_active)
      select gen_random_uuid(),v->>'title',coalesce(v->>'subtitle',''),v->>'imageUrl',coalesce(v->>'iconName','Scissors'),(ordinality-1)::integer,coalesce((v->>'isActive')::boolean,true) from jsonb_array_elements(p_items) with ordinality as x(v,ordinality);
    select coalesce(jsonb_agg(to_jsonb(b) order by b.display_order),'[]'::jsonb) into answer from public.homepage_salon_spaces b;
  end if;
  return answer;
end $$;
revoke all on function public.reset_homepage_collection(text,jsonb) from public,anon;
grant execute on function public.reset_homepage_collection(text,jsonb) to authenticated;

create or replace function public.reorder_homepage_collection(p_kind text,p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare target text; clause text; expected integer; matched integer; answer jsonb;entry record;
begin
 if auth.uid() is null or not coalesce(public.is_admin(),false) then raise exception 'Administrator access required';end if;
 target:=case p_kind when 'hero' then 'hero_banners' when 'promotions' then 'homepage_promotional_banners' when 'spaces' then 'homepage_salon_spaces' else null end;
 if target is null or p_ids is null or coalesce(array_length(p_ids,1),0)>30 then raise exception 'Invalid collection order';end if;
 clause:=case when p_kind='hero' then 'shop_id is null' else 'true' end;
 perform pg_advisory_xact_lock(hashtextextended('homepage-reset:'||p_kind,0));
 execute format('select count(*) from public.%I where %s',target,clause)into expected;
 execute format('select count(*) from public.%I where %s and id=any($1)',target,clause)into matched using p_ids;
 if expected<>matched or matched<>coalesce(array_length(p_ids,1),0) then raise exception 'Saved collection changed. Reload before reordering.';end if;
 for entry in select value,ordinality from unnest(p_ids)with ordinality as x(value,ordinality) loop
  execute format('update public.%I set display_order=$1,updated_at=now() where id=$2',target)using (entry.ordinality-1)::integer,entry.value;
 end loop;
 execute format('select coalesce(jsonb_agg(to_jsonb(b) order by display_order),''[]''::jsonb) from public.%I b where %s',target,clause)into answer;
 return answer;
end $$;
revoke all on function public.reorder_homepage_collection(text,uuid[]) from public,anon;
grant execute on function public.reorder_homepage_collection(text,uuid[]) to authenticated;

-- Anonymous/customer directory reads must never select full employee rows.
do $$ declare policy record;begin
  for policy in select policyname from pg_policies where schemaname='public' and tablename='staff_members' and cmd='SELECT' loop
    execute format('drop policy %I on public.staff_members',policy.policyname);
  end loop;
end $$;
revoke all on public.staff_members from anon;
create policy staff_members_private_select on public.staff_members for select to authenticated
using(public.is_admin() or (public.get_auth_user_role()='MANAGER' and shop_id=public.current_authorized_shop_id()) or profile_user_id=auth.uid());
create table if not exists public.staff_directory(id uuid primary key,shop_id bigint not null,available boolean not null,public_data jsonb not null);
alter table public.staff_directory enable row level security;
revoke all on public.staff_directory from public,anon,authenticated;
grant select on public.staff_directory to anon,authenticated;
drop policy if exists staff_directory_public_select on public.staff_directory;
create policy staff_directory_public_select on public.staff_directory for select to anon,authenticated
using(available and exists(select 1 from public.shops b where b.id=staff_directory.shop_id and b.is_available));
create or replace function public.staff_directory_record(s public.staff_members) returns jsonb language sql immutable set search_path=public,pg_temp as $$
 select jsonb_build_object('id',s.id,'shop_id',s.shop_id,'name',s.name,'role',s.role,'photo',s.photo,'available',s.available,'specialties',s.specialties,'rating',s.rating,'next_available',s.next_available,'working_start',s.working_start,'working_end',s.working_end)
$$;
revoke all on function public.staff_directory_record(public.staff_members) from public,anon,authenticated;
create or replace function public.sync_staff_directory() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then delete from public.staff_directory where id=old.id;return old;end if;
 insert into public.staff_directory(id,shop_id,available,public_data)values(new.id,new.shop_id,new.available,public.staff_directory_record(new))
 on conflict(id)do update set shop_id=excluded.shop_id,available=excluded.available,public_data=excluded.public_data;
 return new;
end $$;
revoke all on function public.sync_staff_directory() from public,anon,authenticated;
drop trigger if exists staff_directory_sync on public.staff_members;
create trigger staff_directory_sync after insert or update or delete on public.staff_members for each row execute function public.sync_staff_directory();
insert into public.staff_directory(id,shop_id,available,public_data)select s.id,s.shop_id,s.available,public.staff_directory_record(s)from public.staff_members s
on conflict(id)do update set shop_id=excluded.shop_id,available=excluded.available,public_data=excluded.public_data;
create or replace function public.get_public_staff_directory(p_shop_id bigint)
returns setof jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select s.public_data from public.staff_directory s join public.shops b on b.id=s.shop_id
  where s.shop_id=p_shop_id and b.is_available and s.available order by s.public_data->>'name',s.id
$$;
create or replace function public.get_shop_staff_counts()
returns table(shop_id bigint,staff_count bigint) language sql stable security definer set search_path=public,pg_temp as $$
 select b.id,count(s.id) from public.shops b left join public.staff_members s on s.shop_id=b.id and (public.is_admin() or s.available)
 where b.is_available or public.is_admin() group by b.id
$$;
revoke all on function public.get_public_staff_directory(bigint),public.get_shop_staff_counts() from public;
grant execute on function public.get_public_staff_directory(bigint),public.get_shop_staff_counts() to anon,authenticated;

-- Publish only operational tables after checking that RLS is enabled.
-- Public booking/profile RPCs must be owner-executed before closing old direct writes.
do $$ declare n integer;safe boolean;policy record;begin
 select count(distinct p.proname),bool_and(p.prosecdef)into n,safe from pg_proc p join pg_namespace s on s.oid=p.pronamespace
 where s.nspname='public' and p.proname in ('create_public_appointment','create_public_store_order','upsert_current_customer_profile');
 if n<>3 or not coalesce(safe,false)then raise exception 'Verify the secure public booking/order/profile RPCs before changing direct-write grants';end if;
 for policy in select tablename,policyname from pg_policies where schemaname='public' and tablename in ('appointments','customers','store_orders','store_order_items') and cmd='INSERT' and 'anon'=any(roles) loop
  execute format('drop policy %I on public.%I',policy.policyname,policy.tablename);
 end loop;
end $$;
revoke insert on public.appointments,public.customers,public.store_orders,public.store_order_items from anon;

do $$ declare table_name text;begin
 if not exists(select 1 from pg_publication where pubname='supabase_realtime') then raise exception 'Supabase realtime publication is missing';end if;
 foreach table_name in array array['appointments','customers','staff_members','staff_directory','staff_expenses','tally_items','purchases','inventory_items','inventory_in_use','store_products','store_orders','store_order_items','store_tax_fee_configs','services','staff_attendance','styles_showcase','hero_banners','homepage_director_content','homepage_promotional_banners','homepage_salon_spaces','public_notifications'] loop
   if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=table_name and c.relrowsecurity) then raise exception 'Missing table or RLS disabled: %',table_name;end if;
   if not exists(select 1 from pg_publication_tables p where p.pubname='supabase_realtime' and p.schemaname='public' and p.tablename=table_name) then execute format('alter publication supabase_realtime add table public.%I',table_name);end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
