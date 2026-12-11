create sequence public.payment_receipt_number_seq;
grant usage, select on sequence public.payment_receipt_number_seq to service_role;

create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique default (
    'BUN-' || to_char(current_date, 'YYYY') || '-' ||
    lpad(nextval('public.payment_receipt_number_seq')::text, 6, '0')
  ),
  student_id uuid references public.student_profiles(id) on delete set null,
  student_name text not null,
  student_number text not null,
  student_email text not null,
  hostel_id text not null references public.hostels(id) on delete restrict,
  hostel_name text not null,
  room_number text,
  semester_code text,
  booking_id uuid references public.semester_bookings(id) on delete set null,
  amount_ugx bigint not null check (amount_ugx > 0),
  payment_method text not null default 'Manual',
  issued_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  email_sent_at timestamptz
);

create index payment_receipts_student_issued
  on public.payment_receipts (student_id, issued_at desc);

alter table public.payment_receipts enable row level security;
revoke all on public.payment_receipts from anon, authenticated;
grant all on public.payment_receipts to service_role;

create or replace function public.issue_payment_receipt(
  p_student_id uuid,
  p_booking_id uuid,
  p_student_name text,
  p_student_number text,
  p_student_email text,
  p_hostel_id text,
  p_hostel_name text,
  p_room_number text,
  p_semester_code text,
  p_amount_ugx bigint,
  p_issued_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_receipt_id uuid;
  v_room_price integer;
  v_payment_plan text;
  v_amount_due bigint;
  v_amount_paid bigint;
begin
  if p_booking_id is not null then
    select room.price_per_semester, booking.payment_plan
    into v_room_price, v_payment_plan
    from public.semester_bookings booking
    join public.rooms room on room.id = booking.room_id
    where booking.id = p_booking_id
      and booking.student_id = p_student_id
      and booking.status in ('pending', 'approved')
      and booking.payment_status <> 'paid'
    for update of booking;

    if not found then
      raise exception 'Booking is no longer eligible for a payment receipt';
    end if;

    v_amount_due := case
      when v_payment_plan = 'retention_50' then ceil(v_room_price::numeric / 2)::bigint
      else v_room_price::bigint
    end;
    select coalesce(sum(amount_ugx), 0)
    into v_amount_paid
    from public.payment_receipts
    where booking_id = p_booking_id;
    if p_amount_ugx > v_amount_due - v_amount_paid then
      raise exception 'Receipt amount is greater than the outstanding booking balance';
    end if;
  end if;

  insert into public.payment_receipts (
    student_id,
    student_name,
    student_number,
    student_email,
    hostel_id,
    hostel_name,
    room_number,
    semester_code,
    booking_id,
    amount_ugx,
    issued_by
  )
  values (
    p_student_id,
    p_student_name,
    p_student_number,
    p_student_email,
    p_hostel_id,
    p_hostel_name,
    p_room_number,
    p_semester_code,
    p_booking_id,
    p_amount_ugx,
    p_issued_by
  )
  returning id into v_receipt_id;

  if p_booking_id is not null then
    select coalesce(sum(amount_ugx), 0)
    into v_amount_paid
    from public.payment_receipts
    where booking_id = p_booking_id;

    update public.semester_bookings
    set payment_status = case when v_amount_paid >= v_amount_due then 'paid' else 'pending' end,
        paid_at = case when v_amount_paid >= v_amount_due then now() else null end,
        paid_by = case when v_amount_paid >= v_amount_due then p_issued_by else null end
    where id = p_booking_id;
  end if;

  return v_receipt_id;
end;
$$;

revoke all on function public.issue_payment_receipt(
  uuid, uuid, text, text, text, text, text, text, text, bigint, uuid
) from public, anon, authenticated;
grant execute on function public.issue_payment_receipt(
  uuid, uuid, text, text, text, text, text, text, text, bigint, uuid
) to service_role;

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) between 2 and 120),
  email text not null check (length(email) <= 254),
  phone text not null check (length(btrim(phone)) between 5 and 32),
  message text not null check (length(btrim(message)) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  created_at timestamptz not null default now()
);

create index support_requests_created
  on public.support_requests (created_at desc);

alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;
grant all on public.support_requests to service_role;
