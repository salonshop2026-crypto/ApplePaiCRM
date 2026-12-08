begin;

-- Customers need to browse the same published catalog after signing in to order.
-- Operational users retain their existing branch policies.
create policy authenticated_customer_read_public_store_products
  on public.store_products for select to authenticated
  using (
    case when status in ('active', 'out_of_stock')
      and coalesce(public.get_auth_user_role(), 'CUSTOMER') = 'CUSTOMER'
      then shop_id = public.resolve_public_catalog_shop_id()
      else false
    end
  );

commit;
