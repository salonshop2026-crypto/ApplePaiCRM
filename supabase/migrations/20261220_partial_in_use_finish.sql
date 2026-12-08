begin;

-- Finish only the selected number of opened units. Keep the rest of the batch
-- visible to staff, managers and admins in the same branch.
create or replace function public.finish_inventory_in_use_units(
  p_request_id uuid,
  p_shop_id bigint,
  p_record_id uuid,
  p_quantity numeric,
  p_expected_quantity numeric
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  previous public.inventory_operation_requests%rowtype;
  product public.inventory_items%rowtype;
  batch public.inventory_in_use%rowtype;
  payload jsonb;
  result jsonb;
  material_id uuid;
begin
  if auth.uid() is null or p_request_id is null or p_record_id is null or p_shop_id is null then
    raise exception 'Authenticated inventory request is required';
  end if;
  if not coalesce(public.is_admin() or (
    p_shop_id = public.current_authorized_shop_id()
    and public.get_auth_user_role() in ('MANAGER', 'STAFF')
  ), false) then
    raise exception 'Not authorized for this branch';
  end if;
  perform public.inventory_quantity(p_quantity);
  if p_quantity <> trunc(p_quantity) then
    raise exception 'Enter a whole number of units to mark empty';
  end if;
  perform public.inventory_quantity(p_expected_quantity);

  perform public.lock_inventory_branches(array[p_shop_id]);
  payload := jsonb_build_object('recordId', p_record_id, 'quantity', p_quantity, 'expectedQuantity', p_expected_quantity);
  select * into previous from public.inventory_operation_requests where id = p_request_id;
  if found then
    if previous.actor <> auth.uid() or previous.shop_id <> p_shop_id
       or previous.action <> 'finish_units' or previous.payload <> payload then
      raise exception 'Request ID was already used for another inventory operation';
    end if;
    return previous.result;
  end if;

  select item_id into material_id from public.inventory_in_use where id = p_record_id and shop_id = p_shop_id;
  if not found then raise exception 'Opened-stock batch not found in this branch'; end if;
  select * into product from public.inventory_items
    where id = material_id and shop_id = p_shop_id and not is_archived for update;
  if not found then raise exception 'Product not found in this branch'; end if;
  if product.stock_review_required then raise exception 'Historical stock needs an administrator physical-count review'; end if;
  select * into batch from public.inventory_in_use where id = p_record_id and shop_id = p_shop_id for update;
  if batch.closed_at is not null or batch.quantity is distinct from p_expected_quantity then
    raise exception 'Opened batch changed; reload before continuing';
  end if;
  if p_quantity > batch.quantity or p_quantity > product.in_use_stock then
    raise exception 'Opened quantity is insufficient or needs review';
  end if;

  perform set_config('gspirit.inventory_action', 'finish', true);
  perform set_config('gspirit.inventory_request', p_request_id::text, true);
  perform set_config('gspirit.inventory_note', 'Marked ' || p_quantity::text || ' in-use unit(s) empty', true);
  update public.inventory_items
    set in_use_stock = in_use_stock - p_quantity, updated_at = now()
    where id = product.id returning * into product;
  if p_quantity = batch.quantity then
    update public.inventory_in_use set closed_at = now() where id = batch.id;
  else
    update public.inventory_in_use set quantity = quantity - p_quantity where id = batch.id;
  end if;
  result := jsonb_build_object('item', to_jsonb(product), 'remainingQuantity', batch.quantity - p_quantity);
  insert into public.inventory_operation_requests(id, shop_id, action, payload, result, actor)
    values(p_request_id, p_shop_id, 'finish_units', payload, result, auth.uid());
  return result;
end $$;

revoke all on function public.finish_inventory_in_use_units(uuid, bigint, uuid, numeric, numeric) from public, anon;
grant execute on function public.finish_inventory_in_use_units(uuid, bigint, uuid, numeric, numeric) to authenticated;
notify pgrst, 'reload schema';
commit;
