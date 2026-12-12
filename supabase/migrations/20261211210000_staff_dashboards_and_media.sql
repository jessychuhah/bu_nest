create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users, public.hostel_staff to service_role;

alter table public.hostels
  alter column id set default gen_random_uuid()::text;

create sequence public.hostel_code_sequence start with 337;
grant usage, select on sequence public.hostel_code_sequence to service_role;

select setval(
  'public.hostel_code_sequence',
  greatest(coalesce((select max(code::integer) from public.hostels), 336), 336),
  true
);

alter table public.hostels
  alter column code set default nextval('public.hostel_code_sequence')::text,
  add column if not exists description text not null default '',
  add column if not exists contact_phone text not null default '',
  add column if not exists facilities text[] not null default '{}';

alter table public.semester_bookings
  add column if not exists payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid')),
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references auth.users(id) on delete set null;

create index if not exists semester_bookings_payment_status
  on public.semester_bookings (payment_status, created_at desc);

