-- Customer uploads are authenticated in Cloudinary first; this RPC stores only its URL.
create or replace function public.set_current_customer_photo(p_url text)
returns text language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare changed integer;
begin
  if auth.uid() is null then raise exception 'Sign in before saving a profile photo'; end if;
  if p_url is null or p_url !~ '^https://res[.]cloudinary[.]com/wnxreq2w/image/upload/' then
    raise exception 'A salon Cloudinary image URL is required';
  end if;
  update public.customers set photo=p_url,updated_at=now()
  where auth_user_id=auth.uid();
  get diagnostics changed=row_count;
  if changed=0 then raise exception 'A linked customer profile is required'; end if;
  return p_url;
end $$;
revoke all on function public.set_current_customer_photo(text) from public,anon;
grant execute on function public.set_current_customer_photo(text) to authenticated;
