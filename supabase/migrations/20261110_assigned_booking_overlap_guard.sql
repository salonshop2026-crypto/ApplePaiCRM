-- Serialize assigned-staff booking changes and retain their booked duration.
-- Existing durations use the current catalog as a migration baseline; review
-- future legacy bookings against original booking records before rollout.
begin;
alter table public.appointments add column if not exists booked_duration_minutes integer;
update public.appointments a set booked_duration_minutes=greatest(1,least(1440,coalesce((
  select sum(greatest(0,s.duration_minutes)) from public.services s
  where s.shop_id=a.shop_id and s.id=any(a.service_ids)
),30))) where booked_duration_minutes is null;
create index if not exists appointments_branch_staff_date_idx on public.appointments(shop_id,staff_member_id,appointment_date);
create or replace function public.guard_assigned_booking_overlap()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare duration integer; begins_at timestamp; ends_at timestamp; conflict uuid; resource text;
begin
  if tg_op='UPDATE' then
    if new.shop_id is not distinct from old.shop_id and new.staff_member_id is not distinct from old.staff_member_id
      and new.appointment_date is not distinct from old.appointment_date and new.appointment_time is not distinct from old.appointment_time
      and new.service_ids is not distinct from old.service_ids and not(old.status='cancelled' and new.status<>'cancelled') then
      new.booked_duration_minutes:=old.booked_duration_minutes;return new;
    end if;
  end if;
  if tg_op='INSERT' then
    select coalesce(sum(greatest(0,s.duration_minutes)),30) into duration from public.services s where s.shop_id=new.shop_id and s.id=any(new.service_ids);
  elsif new.service_ids is distinct from old.service_ids then
    select coalesce(sum(greatest(0,s.duration_minutes)),30) into duration from public.services s where s.shop_id=new.shop_id and s.id=any(new.service_ids);
  else duration:=coalesce(old.booked_duration_minutes,30);end if;
  if duration<1 or duration>1440 then raise exception 'Appointment duration must be between 1 and 1440 minutes';end if;
  new.booked_duration_minutes:=duration;
  if new.status='cancelled' or new.staff_member_id is null then return new;end if;
  if new.appointment_date is null or new.appointment_time is null then raise exception 'Assigned appointments need a date and time';end if;
  if not exists(select 1 from public.staff_members where id=new.staff_member_id and shop_id=new.shop_id) then raise exception 'Assigned staff must belong to this branch';end if;
  -- Stable lock order also covers moving an appointment between two staff members.
  if tg_op='UPDATE' then
    for resource in select distinct value from unnest(array[
      old.shop_id::text||':'||old.staff_member_id::text,new.shop_id::text||':'||new.staff_member_id::text
    ]) value where value is not null order by value loop
      perform pg_advisory_xact_lock(hashtextextended('gspirit-booking:'||resource,0));
    end loop;
  else perform pg_advisory_xact_lock(hashtextextended('gspirit-booking:'||new.shop_id::text||':'||new.staff_member_id::text,0));end if;
  begins_at:=new.appointment_date+new.appointment_time;ends_at:=begins_at+make_interval(mins=>duration);
  select a.id into conflict from public.appointments a where a.id<>new.id and a.shop_id=new.shop_id and a.staff_member_id=new.staff_member_id
    and a.status<>'cancelled' and a.appointment_date between begins_at::date-1 and ends_at::date
    and a.appointment_date+a.appointment_time<ends_at
    and a.appointment_date+a.appointment_time+make_interval(mins=>coalesce(a.booked_duration_minutes,30))>begins_at limit 1;
  if conflict is not null then raise exception 'This staff member already has an overlapping appointment. Reload availability and choose another time.';end if;
  return new;
end $$;
drop trigger if exists assigned_booking_overlap_guard on public.appointments;
create trigger assigned_booking_overlap_guard before insert or update on public.appointments for each row execute function public.guard_assigned_booking_overlap();
notify pgrst,'reload schema';
commit;
