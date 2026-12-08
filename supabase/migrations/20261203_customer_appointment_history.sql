-- Return only the signed-in customer's persisted appointment history.
-- This avoids relying on browser-supplied phone filters and remains safe even
-- when direct table reads are restricted by appointments RLS.
begin;

create or replace function public.get_current_customer_appointments()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', appointment.id,
        'customer_id', appointment.customer_id,
        'customer_name', appointment.customer_name,
        'customer_phone', appointment.customer_phone,
        'staff_member_id', appointment.staff_member_id,
        'employee_name', coalesce(staff.name, 'Salon Professional'),
        'service_ids', appointment.service_ids,
        'appointment_date', appointment.appointment_date,
        'appointment_time', appointment.appointment_time,
        'status', appointment.status,
        'total', appointment.total,
        'notes', appointment.notes,
        'shop_id', appointment.shop_id
      )
      order by appointment.appointment_date desc, appointment.appointment_time desc, appointment.id
    ),
    '[]'::jsonb
  )
  from public.appointments appointment
  inner join public.customers customer on customer.id = appointment.customer_id
  left join public.staff_members staff on staff.id = appointment.staff_member_id
  where auth.uid() is not null
    and customer.auth_user_id = auth.uid();
$$;

revoke all on function public.get_current_customer_appointments() from public;
revoke execute on function public.get_current_customer_appointments() from anon;
grant execute on function public.get_current_customer_appointments() to authenticated;

notify pgrst, 'reload schema';
commit;
