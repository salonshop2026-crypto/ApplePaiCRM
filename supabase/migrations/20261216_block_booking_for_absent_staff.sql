-- A saved absence closes that staff member's booking slots for that date.
-- Existing appointments remain intact for a manager to reschedule explicitly.
begin;

create or replace function public.is_staff_marked_absent(
  p_staff_id uuid, p_shop_id bigint, p_date date
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.staff_attendance attendance
    where attendance.staff_id = p_staff_id
      and attendance.shop_id = p_shop_id
      and attendance.date = p_date
      and attendance.status = 'ABSENT'
  );
$$;

revoke all on function public.is_staff_marked_absent(uuid, bigint, date) from public;
grant execute on function public.is_staff_marked_absent(uuid, bigint, date) to authenticated;

create or replace function public.get_public_booking_availability(
  p_service_ids bigint[],
  p_appointment_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  expected_count integer;
  matched_count integer;
  total_duration integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in or create an account before booking an appointment';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();
  expected_count := coalesce(array_length(p_service_ids, 1), 0);

  if expected_count = 0 or p_appointment_date is null
     or p_appointment_date < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Select valid services and a current or future appointment date';
  end if;

  select count(*), coalesce(sum(greatest(1, duration_minutes)), 0)
  into matched_count, total_duration
  from public.services
  where shop_id = target_shop_id and is_active = true and id = any(p_service_ids);

  if matched_count <> expected_count or total_duration <= 0 then
    raise exception 'One or more selected services are unavailable';
  end if;

  return jsonb_build_object(
    'shop_id', target_shop_id,
    'appointment_date', p_appointment_date,
    'duration_minutes', total_duration,
    'staff', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', staff.id,
          'name', staff.name,
          'role', staff.role,
          'photo', coalesce(staff.photo, ''),
          'is_absent', public.is_staff_marked_absent(staff.id, target_shop_id, p_appointment_date),
          'working_start', time '09:00',
          'working_end', time '00:00',
          'slots', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'time', to_char(slot.slot_start, 'HH24:MI'),
                'label', slot.slot_label,
                'available', not public.is_staff_marked_absent(staff.id, target_shop_id, p_appointment_date)
                  and slot.slot_start > (now() at time zone 'Asia/Kolkata')
                  and not exists (
                    select 1
                    from public.appointments appointment
                    where appointment.shop_id = target_shop_id
                      and appointment.staff_member_id = staff.id
                      and coalesce(appointment.status, 'scheduled') <> 'cancelled'
                      and appointment.appointment_date + appointment.appointment_time
                        < slot.slot_start + make_interval(mins => total_duration)
                      and appointment.appointment_date + appointment.appointment_time
                        + make_interval(mins => coalesce(appointment.booked_duration_minutes, 30))
                        > slot.slot_start
                  ),
                'status', case
                  when public.is_staff_marked_absent(staff.id, target_shop_id, p_appointment_date) then 'absent'
                  when slot.slot_start <= (now() at time zone 'Asia/Kolkata') then 'past'
                  when exists (
                    select 1
                    from public.appointments appointment
                    where appointment.shop_id = target_shop_id
                      and appointment.staff_member_id = staff.id
                      and coalesce(appointment.status, 'scheduled') <> 'cancelled'
                      and appointment.appointment_date + appointment.appointment_time
                        < slot.slot_start + make_interval(mins => total_duration)
                      and appointment.appointment_date + appointment.appointment_time
                        + make_interval(mins => coalesce(appointment.booked_duration_minutes, 30))
                        > slot.slot_start
                  ) then 'booked'
                  else 'available'
                end
              ) order by slot.slot_start
            )
            from (
              select p_appointment_date + canonical.start_time as slot_start, canonical.slot_label
              from (values
                (time '09:00', '9-10 AM'), (time '10:00', '10-11 AM'),
                (time '11:00', '11-12 PM'), (time '12:00', '12-1 PM'),
                (time '13:00', '1-2 PM'), (time '14:00', '2-3 PM'),
                (time '15:00', '3-4 PM'), (time '16:00', '4-5 PM'),
                (time '17:00', '5-6 PM'), (time '18:00', '6-7 PM'),
                (time '19:00', '7-8 PM'), (time '20:00', '8-9 PM'),
                (time '21:00', '9-10 PM'), (time '22:00', '10-11 PM'),
                (time '23:00', '11-12 AM')
              ) as canonical(start_time, slot_label)
            ) slot
          ), '[]'::jsonb)
        ) order by staff.name, staff.id
      )
      from public.staff_members staff
      where staff.shop_id = target_shop_id and staff.available = true
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_public_staff_appointment(
  p_service_ids bigint[],
  p_staff_member_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_appointment_date date,
  p_appointment_time time,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_shop_id bigint;
  linked_customer_id uuid;
  verified_customer_name text;
  verified_customer_phone text;
  appointment_id uuid := gen_random_uuid();
  expected_count integer;
  matched_count integer;
  service_total numeric(12,2);
  service_names text[];
  total_duration integer;
  requested_start timestamp;
  requested_end timestamp;
  conflict_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in or create an account before booking an appointment';
  end if;

  target_shop_id := public.resolve_public_catalog_shop_id();

  select customer.id, trim(customer.name), regexp_replace(coalesce(customer.phone, ''), '[^0-9]', '', 'g')
  into linked_customer_id, verified_customer_name, verified_customer_phone
  from public.customers customer
  where customer.auth_user_id = auth.uid() and customer.shop_id = target_shop_id
  limit 1;

  verified_customer_phone := right(coalesce(verified_customer_phone, ''), 10);
  if linked_customer_id is null or length(coalesce(verified_customer_name, '')) < 2
     or length(verified_customer_phone) <> 10 then
    raise exception 'Complete your verified customer profile before booking an appointment';
  end if;

  expected_count := coalesce(array_length(p_service_ids, 1), 0);
  requested_start := p_appointment_date + p_appointment_time;
  if expected_count = 0 or p_staff_member_id is null
     or p_appointment_date is null or p_appointment_time is null
     or requested_start <= (now() at time zone 'Asia/Kolkata') then
    raise exception 'Complete all booking details and choose a future time';
  end if;

  select count(*), sum(total_price), array_agg(service_name order by id),
    coalesce(sum(greatest(1, duration_minutes)), 0)
  into matched_count, service_total, service_names, total_duration
  from public.services
  where shop_id = target_shop_id and is_active = true and id = any(p_service_ids);

  if matched_count <> expected_count or total_duration <= 0 then
    raise exception 'One or more selected services are unavailable';
  end if;

  perform 1 from public.staff_members
  where id = p_staff_member_id and shop_id = target_shop_id and available = true;
  if not found then
    raise exception 'The selected staff member is no longer available';
  end if;

  if public.is_staff_marked_absent(p_staff_member_id, target_shop_id, p_appointment_date) then
    raise exception 'The selected staff member is absent on this date. Choose another professional.';
  end if;

  if extract(minute from p_appointment_time) <> 0
     or p_appointment_time < time '09:00'
     or p_appointment_time > time '23:00' then
    raise exception 'Select one of the salon''s hourly booking slots from 9 AM to 12 AM';
  end if;

  requested_end := requested_start + make_interval(mins => total_duration);
  perform pg_advisory_xact_lock(hashtextextended(
    'gspirit-booking:' || target_shop_id::text || ':' || p_staff_member_id::text, 0
  ));

  if public.is_staff_marked_absent(p_staff_member_id, target_shop_id, p_appointment_date) then
    raise exception 'The selected staff member was marked absent. Refresh availability.';
  end if;

  select appointment.id into conflict_id
  from public.appointments appointment
  where appointment.shop_id = target_shop_id
    and appointment.staff_member_id = p_staff_member_id
    and coalesce(appointment.status, 'scheduled') <> 'cancelled'
    and appointment.appointment_date + appointment.appointment_time < requested_end
    and appointment.appointment_date + appointment.appointment_time
      + make_interval(mins => coalesce(appointment.booked_duration_minutes, 30)) > requested_start
  limit 1;

  if conflict_id is not null then
    raise exception 'This slot was just booked. Refresh availability and choose another time.';
  end if;

  insert into public.appointments (
    id, shop_id, customer_id, customer_name, customer_phone, staff_member_id,
    service_ids, service_names, service_name, appointment_date, appointment_time,
    status, total, notes, booked_duration_minutes
  ) values (
    appointment_id, target_shop_id, linked_customer_id, verified_customer_name,
    verified_customer_phone, p_staff_member_id, p_service_ids, service_names,
    array_to_string(service_names, ', '), p_appointment_date, p_appointment_time,
    'scheduled', service_total,
    concat('Public Booking', case when nullif(trim(p_notes), '') is null then '' else ': ' || trim(p_notes) end),
    total_duration
  );

  return appointment_id;
end;
$$;

revoke all on function public.get_public_booking_availability(bigint[], date) from public;
revoke execute on function public.get_public_booking_availability(bigint[], date) from anon;
grant execute on function public.get_public_booking_availability(bigint[], date) to authenticated;

revoke all on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) from public;
revoke execute on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) from anon;
grant execute on function public.create_public_staff_appointment(bigint[], uuid, text, text, date, time, text) to authenticated;

-- Covers staff/admin/manager writes that bypass the public booking RPC.
create or replace function public.reject_appointment_for_absent_staff()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.staff_member_id is not null
     and coalesce(new.status, 'scheduled') <> 'cancelled'
     and public.is_staff_marked_absent(new.staff_member_id, new.shop_id, new.appointment_date) then
    raise exception 'The selected staff member is absent on this date. Choose another professional.';
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_reject_absent_staff on public.appointments;
create trigger appointments_reject_absent_staff
  before insert or update of staff_member_id, shop_id, appointment_date, appointment_time, status
  on public.appointments
  for each row execute function public.reject_appointment_for_absent_staff();

notify pgrst, 'reload schema';
commit;
