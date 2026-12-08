begin;

-- The public catalog remains visible after a customer signs in. CRM accounts
-- continue to use their existing role and shop policies for operational reads.
create policy authenticated_customer_read_public_services
  on public.services for select to authenticated
  using (
    case when is_active and coalesce(public.get_auth_user_role(), 'CUSTOMER') = 'CUSTOMER'
      then shop_id = public.resolve_public_catalog_shop_id()
      else false
    end
  );

commit;
