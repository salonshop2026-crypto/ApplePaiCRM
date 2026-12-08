-- Receive purchased goods when the invoice is recorded, regardless of payment status.
-- Cancelling an unpaid purchase reverses only stock still available in its branch.
begin;

create or replace function public.receive_purchase_inventory(p_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare invoice public.purchases%rowtype; line jsonb; product public.inventory_items%rowtype;
begin
  select * into invoice from public.purchases where id=p_id for update;
  if invoice.stock_review_required then raise exception 'Historical purchase receipt needs administrator review'; end if;
  if invoice.inventory_received_at is not null then return; end if;
  if invoice.is_archived then raise exception 'Cancelled purchases cannot be received'; end if;
  invoice.items:=public.resolve_purchase_inventory_lines(invoice.shop_id,invoice.items);
  for line in select value from jsonb_array_elements(invoice.items) order by value->>'inventoryItemId' loop
    select * into product from public.inventory_items where id=(line->>'inventoryItemId')::uuid for update;
    if product.stock_review_required then raise exception 'Verify historical stock for % before receiving more',product.name; end if;
    update public.inventory_items set stock=stock+(line->>'quantity')::numeric,cost=(line->>'rate')::numeric,updated_at=now() where id=product.id;
  end loop;
  update public.purchases set items=invoice.items,inventory_received_at=now(),updated_at=now() where id=p_id;
end $$;
revoke all on function public.receive_purchase_inventory(uuid) from public,anon,authenticated;

create or replace function public.reverse_purchase_inventory(p_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare invoice public.purchases%rowtype; line jsonb; product public.inventory_items%rowtype; quantity numeric;
begin
  select * into invoice from public.purchases where id=p_id for update;
  if not found then raise exception 'Purchase not found'; end if;
  if invoice.inventory_received_at is null then return; end if;
  if invoice.stock_review_required then raise exception 'Historical purchase receipt needs administrator review'; end if;
  for line in select value from jsonb_array_elements(invoice.items) order by value->>'inventoryItemId' loop
    if nullif(line->>'inventoryItemId','') is null then raise exception 'Purchase stock link is missing'; end if;
    select * into product from public.inventory_items
      where id=(line->>'inventoryItemId')::uuid and shop_id=invoice.shop_id and not is_archived for update;
    if not found or product.stock_review_required then raise exception 'Purchase stock must be verified before cancellation'; end if;
    quantity:=(line->>'quantity')::numeric;
    if product.stock<quantity then
      raise exception 'Cannot cancel purchase: % has already been used, transferred, or sold',product.name;
    end if;
    update public.inventory_items set stock=stock-quantity,updated_at=now() where id=product.id;
  end loop;
  update public.purchases set inventory_received_at=null,updated_at=now() where id=p_id;
end $$;
revoke all on function public.reverse_purchase_inventory(uuid) from public,anon,authenticated;

create or replace function public.inventory_operation(p_request_id uuid,p_shop_id bigint,p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  previous public.inventory_operation_requests%rowtype;
  product public.inventory_items%rowtype; target public.inventory_items%rowtype;
  batch public.inventory_in_use%rowtype; invoice public.purchases%rowtype; appointment public.appointments%rowtype;
  old_usage public.appointment_material_entries%rowtype;
  line jsonb; lines jsonb; result jsonb; snapshot jsonb:='[]';
  qty numeric; delta numeric; old_qty numeric; rate numeric; total numeric; paid numeric; expected bigint;
  target_shop bigint; matches integer; material_id uuid; material_ids uuid[]; source text; remaining numeric; take numeric;
  is_staff boolean:=coalesce(public.get_auth_user_role()='STAFF',false);
  local_day date:=timezone('Asia/Kolkata',now())::date;
begin
  if auth.uid() is null or p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Authenticated inventory request is required'; end if;
  if not coalesce(public.is_admin() or (p_shop_id=public.current_authorized_shop_id() and public.get_auth_user_role() in ('MANAGER','STAFF')),false) then raise exception 'Not authorized for this branch'; end if;
  if is_staff and p_action not in ('open','return','finish','usage') then raise exception 'Staff cannot manage purchases or inventory adjustments'; end if;
  if p_action in ('review_item','review_purchase','review_usage','transfer') and not public.is_admin() then raise exception 'Administrator review or transfer permission required'; end if;
  target_shop:=case when p_action='transfer' then (p_payload->>'targetShopId')::bigint else p_shop_id end;
  perform public.lock_inventory_branches(array[p_shop_id,target_shop]);
  select * into previous from public.inventory_operation_requests where id=p_request_id;
  if found then
    if previous.actor<>auth.uid() or previous.shop_id<>p_shop_id or previous.action<>p_action or previous.payload<>p_payload then raise exception 'Request ID was already used for another inventory operation'; end if;
    return previous.result;
  end if;
  perform set_config('gspirit.inventory_action',p_action,true);
  perform set_config('gspirit.inventory_request',p_request_id::text,true);
  perform set_config('gspirit.inventory_note',coalesce(p_payload->>'note',p_payload->>'reason',p_action),true);

  if p_action='create_item' then
    qty:=public.inventory_quantity((p_payload->>'stock')::numeric,true);
    if length(trim(coalesce(p_payload->>'name','')))=0 then raise exception 'Product name is required'; end if;
    insert into public.inventory_items(id,shop_id,name,category,brand,sku,unit,stock,in_use_stock,min_threshold,price,cost,image,description,supplier)
      values(p_request_id,p_shop_id,trim(p_payload->>'name'),p_payload->>'category',p_payload->>'brand',p_payload->>'sku',
        coalesce(nullif(p_payload->>'unit',''),'pcs'),qty,0,coalesce((p_payload->>'minThreshold')::numeric,0),
        public.inventory_money(coalesce((p_payload->>'price')::numeric,0)),public.inventory_money(coalesce((p_payload->>'cost')::numeric,(p_payload->>'price')::numeric,0)),
        p_payload->>'image',p_payload->>'description',p_payload->>'supplier') returning * into product;
    result:=jsonb_build_object('item',to_jsonb(product));
  elsif p_action in ('edit_item','archive_item','review_item','open','return','finish') then
    if p_action in ('return','finish') then
      select * into batch from public.inventory_in_use where id=(p_payload->>'recordId')::uuid;
      if not found then raise exception 'Opened-stock batch not found'; end if;
      material_id:=batch.item_id;
    else material_id:=(p_payload->>'itemId')::uuid; end if;
    select * into product from public.inventory_items where id=material_id and shop_id=p_shop_id and not is_archived for update;
    if not found then raise exception 'Product not found in this branch'; end if;
    if p_action='review_item' then
      if length(trim(coalesce(p_payload->>'note','')))<10 then raise exception 'Explain the physical stock verification'; end if;
      if product.stock_version is distinct from (p_payload->>'expectedVersion')::bigint then raise exception 'Stock changed; reload before reviewing'; end if;
      qty:=public.inventory_quantity((p_payload->>'stock')::numeric,true);
      delta:=public.inventory_quantity((p_payload->>'inUseStock')::numeric,true);
      update public.inventory_in_use set closed_at=now() where item_id=product.id and closed_at is null;
      if delta>0 then insert into public.inventory_in_use(item_id,shop_id,quantity,assigned_station,opened_date,notes)
        values(product.id,p_shop_id,delta,'Verified workstation baseline',local_day,p_payload->>'note'); end if;
      update public.inventory_items set stock=qty,in_use_stock=delta,stock_review_required=false,updated_at=now() where id=product.id returning * into product;
    else
      if product.stock_review_required then raise exception 'Historical stock needs an administrator physical-count review'; end if;
      if p_action='edit_item' then
        if product.stock_version is distinct from (p_payload->>'expectedVersion')::bigint then raise exception 'Product changed; reload before editing'; end if;
        if nullif(p_payload->>'unit','') is not null and p_payload->>'unit'<>product.unit then raise exception 'Create a separate product to change its stock unit'; end if;
        qty:=public.inventory_quantity(coalesce((p_payload->>'stock')::numeric,product.stock),true);
        if qty<>product.stock and length(trim(coalesce(p_payload->>'reason','')))<10 then raise exception 'Explain the stock count adjustment'; end if;
        update public.inventory_items set name=coalesce(nullif(trim(p_payload->>'name'),''),name),
          category=coalesce(p_payload->>'category',category),brand=coalesce(p_payload->>'brand',brand),
          image=coalesce(p_payload->>'image',image),description=coalesce(p_payload->>'description',description),
          stock=qty,min_threshold=coalesce((p_payload->>'minThreshold')::numeric,min_threshold),
          price=public.inventory_money(coalesce((p_payload->>'price')::numeric,price)),
          cost=public.inventory_money(coalesce((p_payload->>'cost')::numeric,cost,0)),updated_at=now()
          where id=product.id returning * into product;
      elsif p_action='archive_item' then
        -- Archiving is a soft delete, so historical purchase, appointment and
        -- store-product references remain valid. Only a live stock balance must
        -- block removal from the branch inventory catalogue.
        if product.stock<>0 or product.in_use_stock<>0 then
          raise exception 'Only materials with zero available and in-use stock can be removed';
        end if;
        update public.inventory_items set is_archived=true where id=product.id returning * into product;
      elsif p_action='open' then
        if product.stock_version is distinct from (p_payload->>'expectedVersion')::bigint then raise exception 'Stock changed; reload before opening'; end if;
        qty:=public.inventory_quantity((p_payload->>'quantity')::numeric);
        if qty>product.stock then raise exception 'Insufficient unopened stock'; end if;
        update public.inventory_items set stock=stock-qty,in_use_stock=in_use_stock+qty,updated_at=now() where id=product.id returning * into product;
        insert into public.inventory_in_use(id,item_id,shop_id,quantity,assigned_station,opened_date,notes)
          values(p_request_id,product.id,p_shop_id,qty,coalesce(p_payload->>'station','General Station'),local_day,p_payload->>'note');
      else
        select * into batch from public.inventory_in_use where id=(p_payload->>'recordId')::uuid for update;
        if batch.closed_at is not null or batch.quantity is distinct from (p_payload->>'expectedQuantity')::numeric then raise exception 'Opened batch changed; reload before continuing'; end if;
        qty:=public.inventory_quantity(coalesce((p_payload->>'quantity')::numeric,batch.quantity));
        if qty>batch.quantity or qty>product.in_use_stock then raise exception 'Opened quantity is insufficient or needs review'; end if;
        if p_action='finish' then qty:=batch.quantity; end if;
        update public.inventory_items set stock=stock+case when p_action='return' then qty else 0 end,
          in_use_stock=in_use_stock-qty,updated_at=now() where id=product.id returning * into product;
        if qty=batch.quantity then update public.inventory_in_use set closed_at=now() where id=batch.id;
        else update public.inventory_in_use set quantity=quantity-qty where id=batch.id; end if;
      end if;
    end if;
    result:=jsonb_build_object('item',to_jsonb(product));
  elsif p_action in ('purchase_create','purchase_edit','purchase_pay','purchase_archive','review_purchase') then
    if p_action='purchase_create' then
      if length(trim(coalesce(p_payload->>'invoiceNumber','')))=0 or length(trim(coalesce(p_payload->>'supplierName','')))=0 then raise exception 'Invoice and supplier are required'; end if;
      if exists(select 1 from public.purchases where shop_id=p_shop_id and not is_archived
        and lower(trim(invoice_number))=lower(trim(p_payload->>'invoiceNumber')) and lower(trim(supplier_name))=lower(trim(p_payload->>'supplierName'))) then raise exception 'This supplier invoice is already recorded'; end if;
      lines:=public.resolve_purchase_inventory_lines(p_shop_id,p_payload->'items');
      select sum((value->>'amount')::numeric) into total from jsonb_array_elements(lines);
      paid:=public.inventory_quantity(coalesce((p_payload->>'paidAmount')::numeric,0),true);
      if round(paid,2)<>paid or paid>total then raise exception 'Invalid purchase payment amount'; end if;
      if paid>0 and coalesce(p_payload->>'paymentMode','') not in ('Cash','UPI','Card','Bank Transfer','Cheque','cash','upi','card','bank_transfer','cheque') then raise exception 'Choose a supported payment method'; end if;
      insert into public.purchases(id,shop_id,invoice_number,supplier_name,supplier_phone,supplier_email,supplier_address,purchase_date,
        items,total_amount,paid_amount,balance_amount,payment_status,payment_mode,payment_history,notes,stock_review_required)
      values(p_request_id,p_shop_id,trim(p_payload->>'invoiceNumber'),trim(p_payload->>'supplierName'),p_payload->>'supplierPhone',p_payload->>'supplierEmail',p_payload->>'supplierAddress',
        (p_payload->>'purchaseDate')::date,lines,total,paid,total-paid,case when paid>=total then 'Paid' when paid>0 then 'Partially Paid' else 'Pending' end,
        coalesce(p_payload->>'paymentMode','Cash'),case when paid>0 then jsonb_build_array(jsonb_build_object('id',p_request_id,'date',local_day,'amount',paid,'method',p_payload->>'paymentMode')) else '[]'::jsonb end,
        p_payload->>'notes',false) returning * into invoice;
      perform public.receive_purchase_inventory(invoice.id);
    else
      select * into invoice from public.purchases where id=(p_payload->>'purchaseId')::uuid and shop_id=p_shop_id and not is_archived for update;
      if not found then raise exception 'Purchase not found in this branch'; end if;
      if invoice.stock_version is distinct from (p_payload->>'expectedVersion')::bigint then raise exception 'Invoice changed; reload before continuing'; end if;
      if p_action='review_purchase' then
        if not invoice.stock_review_required or length(trim(coalesce(p_payload->>'note','')))<10 then raise exception 'A historical receipt review note is required'; end if;
        if jsonb_typeof(p_payload->'alreadyReceived') is distinct from 'boolean' then raise exception 'Confirm whether goods were already counted in stock'; end if;
        update public.purchases set stock_review_required=false,
          inventory_received_at=case when (p_payload->>'alreadyReceived')::boolean then coalesce(inventory_received_at,now()) else null end where id=invoice.id;
        perform public.receive_purchase_inventory(invoice.id);
      else
        if invoice.stock_review_required then raise exception 'Historical purchase receipt needs administrator review'; end if;
        if p_action='purchase_archive' then
          if invoice.paid_amount<>0 then raise exception 'Paid purchases require payment reconciliation before cancellation'; end if;
          perform public.reverse_purchase_inventory(invoice.id);
          update public.purchases set is_archived=true where id=invoice.id;
        elsif p_action='purchase_pay' then
          if coalesce(p_payload->>'method','') not in ('Cash','UPI','Card','Bank Transfer','Cheque','cash','upi','card','bank_transfer','cheque') then raise exception 'Choose a supported payment method'; end if;
          paid:=public.inventory_quantity((p_payload->>'amount')::numeric);
          if round(paid,2)<>paid or paid>invoice.total_amount-invoice.paid_amount then raise exception 'Purchase payment exceeds remaining balance'; end if;
          update public.purchases set paid_amount=paid_amount+paid,balance_amount=total_amount-paid_amount-paid,
            payment_status=case when paid_amount+paid=total_amount then 'Paid' else 'Partially Paid' end,
            payment_mode=p_payload->>'method',payment_history=coalesce(payment_history,'[]')||jsonb_build_array(jsonb_build_object('id',p_request_id,'date',local_day,'amount',paid,'method',p_payload->>'method','notes',p_payload->>'note'))
            where id=invoice.id;
          perform public.receive_purchase_inventory(invoice.id);
        else
          if length(trim(coalesce(p_payload->>'invoiceNumber',invoice.invoice_number,'')))=0 or length(trim(coalesce(p_payload->>'supplierName',invoice.supplier_name,'')))=0 then raise exception 'Invoice and supplier are required'; end if;
          if exists(select 1 from public.purchases p where p.shop_id=p_shop_id and not p.is_archived and p.id<>invoice.id
            and lower(trim(p.invoice_number))=lower(trim(coalesce(p_payload->>'invoiceNumber',invoice.invoice_number)))
            and lower(trim(p.supplier_name))=lower(trim(coalesce(p_payload->>'supplierName',invoice.supplier_name)))) then raise exception 'This supplier invoice is already recorded'; end if;
          lines:=case when invoice.inventory_received_at is not null and coalesce(p_payload->'items',invoice.items)=invoice.items then invoice.items
            when p_payload ? 'items' then public.resolve_purchase_inventory_lines(p_shop_id,p_payload->'items') else invoice.items end;
          select sum((value->>'amount')::numeric) into total from jsonb_array_elements(lines);
          if invoice.inventory_received_at is not null and (lines<>invoice.items or total<>invoice.total_amount) then
            if invoice.paid_amount<>0 then raise exception 'Paid purchase quantities and costs require an audited correction'; end if;
            perform public.reverse_purchase_inventory(invoice.id);
          end if;
          if total<invoice.paid_amount then raise exception 'Invoice total cannot be less than already paid'; end if;
          update public.purchases set invoice_number=coalesce(p_payload->>'invoiceNumber',invoice_number),supplier_name=coalesce(p_payload->>'supplierName',supplier_name),
            supplier_phone=coalesce(p_payload->>'supplierPhone',supplier_phone),supplier_email=coalesce(p_payload->>'supplierEmail',supplier_email),supplier_address=coalesce(p_payload->>'supplierAddress',supplier_address),
            purchase_date=coalesce((p_payload->>'purchaseDate')::date,purchase_date),items=lines,total_amount=total,balance_amount=total-paid_amount,
            payment_status=case when paid_amount>=total then 'Paid' when paid_amount>0 then 'Partially Paid' else 'Pending' end,notes=coalesce(p_payload->>'notes',notes) where id=invoice.id;
          perform public.receive_purchase_inventory(invoice.id);
        end if;
      end if;
      update public.purchases set stock_version=stock_version+1,updated_at=now() where id=invoice.id;
    end if;
    select * into invoice from public.purchases where id=invoice.id;
    result:=jsonb_build_object('purchase',to_jsonb(invoice));
  elsif p_action in ('usage','review_usage') then
    select * into appointment from public.appointments where id=(p_payload->>'appointmentId')::uuid and shop_id=p_shop_id for update;
    if not found or (is_staff and appointment.staff_member_id is distinct from public.current_staff_member_id()) then raise exception 'Appointment is not assigned to this user'; end if;
    if appointment.materials_revision is distinct from (p_payload->>'expectedVersion')::bigint then raise exception 'Material usage changed; reload before editing'; end if;
    if p_action='review_usage' then
      if not appointment.materials_review_required or length(trim(coalesce(p_payload->>'note','')))<10 then raise exception 'Historical usage review note is required'; end if;
    elsif appointment.materials_review_required then raise exception 'Historical material usage needs administrator review'; end if;
    lines:=p_payload->'items';
    if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines)>200 then raise exception 'Invalid material selection'; end if;
    if (select count(*) from jsonb_array_elements(lines))<>(select count(distinct value->>'materialId') from jsonb_array_elements(lines)) then raise exception 'Combine duplicate material selections'; end if;
    select array_agg(distinct id order by id) into material_ids from (
      select (value->>'materialId')::uuid id from jsonb_array_elements(lines)
      union select item_id from public.appointment_material_entries where appointment_id=appointment.id
    ) ids;
    foreach material_id in array coalesce(material_ids,'{}'::uuid[]) loop
      select * into product from public.inventory_items where id=material_id and shop_id=p_shop_id and not is_archived for update;
      if not found or product.stock_review_required then raise exception 'A material is unavailable or its physical stock needs review'; end if;
      select value into line from jsonb_array_elements(lines) where value->>'materialId'=material_id::text;
      qty:=case when line is null then 0 else public.inventory_quantity((line->>'quantity')::numeric) end;
      select * into old_usage from public.appointment_material_entries where appointment_id=appointment.id and item_id=material_id;
      old_qty:=coalesce(old_usage.quantity,0);
      source:=coalesce(line->>'source',old_usage.source,'available');
      if source not in ('available','in_use') then raise exception 'Choose available or opened stock'; end if;
      if old_qty>0 and qty>0 and source<>old_usage.source then raise exception 'Clear existing usage before changing its stock source'; end if;
      delta:=qty-old_qty;
      if p_action='usage' and delta<>0 then
        if appointment.status='cancelled' and delta>0 then raise exception 'Cannot add usage to a cancelled appointment'; end if;
        if source='available' then
          if delta>product.stock then raise exception 'Insufficient available material stock'; end if;
          update public.inventory_items set stock=stock-delta,updated_at=now() where id=product.id;
        else
          if delta>product.in_use_stock then raise exception 'Insufficient opened material stock'; end if;
          if delta>0 then
            remaining:=delta;
            for batch in select * from public.inventory_in_use where item_id=product.id and closed_at is null order by opened_date,id for update loop
              take:=least(remaining,batch.quantity);
              if take=batch.quantity then update public.inventory_in_use set closed_at=now() where id=batch.id;
              else update public.inventory_in_use set quantity=quantity-take where id=batch.id; end if;
              remaining:=remaining-take; exit when remaining=0;
            end loop;
            if remaining<>0 then raise exception 'Opened-stock records do not match the balance; request a physical review'; end if;
          else insert into public.inventory_in_use(item_id,shop_id,quantity,assigned_station,opened_date,notes)
            values(product.id,p_shop_id,-delta,'Appointment correction',local_day,'Corrected material usage'); end if;
          update public.inventory_items set in_use_stock=in_use_stock-delta,updated_at=now() where id=product.id;
        end if;
      end if;
      if qty=0 then delete from public.appointment_material_entries where appointment_id=appointment.id and item_id=material_id;
      else
        rate:=coalesce(old_usage.unit_cost,product.cost,0);
        insert into public.appointment_material_entries(appointment_id,item_id,quantity,source,unit_cost) values(appointment.id,material_id,qty,source,rate)
          on conflict(appointment_id,item_id) do update set quantity=excluded.quantity,source=excluded.source;
      end if;
    end loop;
    select coalesce(jsonb_agg(jsonb_build_object('id',e.item_id,'appointmentId',e.appointment_id,'materialId',e.item_id,
      'materialName',i.name,'category',i.category,'sku',i.sku,'unit',i.unit,'quantity',e.quantity,'source',e.source,
      'unitCost',e.unit_cost,'totalCost',round(e.quantity*e.unit_cost,2),'recordedAt',now(),'updatedAt',now()) order by e.item_id),'[]'::jsonb)
      into snapshot from public.appointment_material_entries e join public.inventory_items i on i.id=e.item_id where e.appointment_id=appointment.id;
    update public.appointments set materials_used=snapshot,materials_revision=materials_revision+1,materials_review_required=false,updated_at=now()
      where id=appointment.id returning * into appointment;
    result:=jsonb_build_object('materials',snapshot,'materialsRevision',appointment.materials_revision);
  elsif p_action='transfer' then
    if target_shop=p_shop_id or not exists(select 1 from public.shops where id=target_shop and is_available) then raise exception 'Choose another available branch'; end if;
    lines:=p_payload->'lines';
    if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines)=0 or jsonb_array_length(lines)>200 then raise exception 'Add valid transfer lines'; end if;
    if (select count(*) from jsonb_array_elements(lines))<>(select count(distinct value->>'itemId') from jsonb_array_elements(lines)) then raise exception 'Combine duplicate transfer lines'; end if;
    for line in select value from jsonb_array_elements(lines) order by value->>'itemId' loop
      qty:=public.inventory_quantity((line->>'quantity')::numeric);
      select * into product from public.inventory_items where id=(line->>'itemId')::uuid and shop_id=p_shop_id and not is_archived for update;
      if not found or product.stock_review_required or qty>product.stock then raise exception 'Sending stock is insufficient or needs review'; end if;
      select count(*) into matches from public.inventory_items where shop_id=target_shop and not is_archived
        and lower(trim(name))=lower(trim(product.name)) and lower(trim(coalesce(brand,'')))=lower(trim(coalesce(product.brand,''))) and unit is not distinct from product.unit;
      if matches>1 then raise exception 'Receiving product identity is ambiguous'; end if;
      if matches=0 then
        insert into public.inventory_items(shop_id,name,category,brand,sku,unit,stock,in_use_stock,min_threshold,price,cost,image,description,supplier)
          values(target_shop,product.name,product.category,product.brand,product.sku,product.unit,0,0,product.min_threshold,product.price,product.cost,product.image,product.description,product.supplier) returning * into target;
      else select * into target from public.inventory_items where shop_id=target_shop and not is_archived
        and lower(trim(name))=lower(trim(product.name)) and lower(trim(coalesce(brand,'')))=lower(trim(coalesce(product.brand,''))) and unit is not distinct from product.unit for update; end if;
      if target.stock_review_required then raise exception 'Receiving stock needs physical review'; end if;
      update public.inventory_items set stock=stock-qty,updated_at=now() where id=product.id;
      update public.inventory_items set stock=stock+qty,updated_at=now() where id=target.id;
    end loop;
    result:=jsonb_build_object('success',true);
  else raise exception 'Unknown inventory operation'; end if;

  insert into public.inventory_operation_requests(id,shop_id,action,payload,result,actor) values(p_request_id,p_shop_id,p_action,p_payload,result,auth.uid());
  return result;
end $$;
revoke all on function public.inventory_operation(uuid,bigint,text,jsonb) from public,anon;
grant execute on function public.inventory_operation(uuid,bigint,text,jsonb) to authenticated;

-- Previously recorded pending purchases were not received by the old payment gate.
-- Historical invoices needing physical stock review remain untouched.
do $$ declare purchase_id uuid; begin
  for purchase_id in
    select id from public.purchases
    where not is_archived and not stock_review_required and inventory_received_at is null
    order by shop_id,id
  loop
    perform public.lock_inventory_branches(array[(select shop_id from public.purchases where id=purchase_id)]);
    perform set_config('gspirit.inventory_action','purchase_backfill',true);
    perform set_config('gspirit.inventory_note','Receive purchased goods that were previously held behind the payment gate',true);
    perform public.receive_purchase_inventory(purchase_id);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
