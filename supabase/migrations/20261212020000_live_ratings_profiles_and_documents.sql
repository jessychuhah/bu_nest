alter table public.hostels
  add column if not exists is_archived boolean not null default false,
  alter column is_verified set default false;

alter table public.student_profiles
  add column if not exists cover_image_url text;

alter table public.admin_users
  add column if not exists rank_number smallint not null default 2
    check (rank_number between 1 and 10),
  add column if not exists assigned_at timestamptz not null default now();

alter table public.hostel_staff
  add column if not exists supervisor_user_id uuid references auth.users(id) on delete set null,
  add column if not exists is_approved boolean not null default true,
  add column if not exists assigned_at timestamptz not null default now();

update public.hostels
set is_verified = false,
    is_archived = true
where (id, name) in (
  ('grace', 'Grace Residence'),
  ('campus', 'Campus Haven'),
  ('unistay', 'UniStay Hostel'),
  ('comfort', 'Student Comfort Hostel')
);

update public.rooms
set is_active = false
where hostel_id in ('grace', 'campus', 'unistay', 'comfort');

alter table public.hostels
  alter column image_url set default '';

alter table public.rooms
  alter column image_url set default '',
  alter column image_url_secondary set default '';

update public.hostels
set image_url = ''
where is_archived;

update public.rooms
set image_url = '',
    image_url_secondary = ''
where hostel_id in (select id from public.hostels where is_archived);

create or replace view public.public_student_profiles
with (security_barrier = true)
as
select
  profile.id,
  profile.full_name,
  profile.avatar_url,
  profile.hostel_id,
  hostel.name as hostel_name,
  profile.username,
  profile.bio,
  coalesce(approved_room.room_number, profile.room_number) as room_number,
  profile.admission_year,
  profile.cover_image_url
from public.student_profiles profile
join public.hostels hostel on hostel.id = profile.hostel_id
left join lateral (
  select room.room_number
  from public.semester_bookings booking
  join public.rooms room on room.id = booking.room_id
  where booking.student_id = profile.id
    and booking.status = 'approved'
  order by booking.reviewed_at desc nulls last, booking.created_at desc
  limit 1
) approved_room on true
where hostel.is_verified and not hostel.is_archived;

grant update (avatar_url, cover_image_url) on public.student_profiles to authenticated;

create sequence if not exists public.staff_person_number_seq start with 122;

create table public.staff_identity_people (
  user_id uuid primary key references auth.users(id) on delete cascade,
  person_number smallint not null unique default nextval('public.staff_person_number_seq')
    check (person_number between 1 and 999),
  service_started_at timestamptz not null default now(),
  code_issued_at timestamptz not null default now(),
  code_expires_at timestamptz not null default (now() + interval '1 year')
);

grant usage, select on sequence public.staff_person_number_seq to service_role;

insert into public.staff_identity_people (user_id)
select staff_user_id
from (
  select user_id as staff_user_id from public.admin_users
  union
  select user_id from public.hostel_staff
) staff_users
on conflict (user_id) do nothing;

alter table public.staff_identity_people enable row level security;
revoke all on public.staff_identity_people from anon, authenticated;
grant all on public.staff_identity_people to service_role;
grant all on sequence public.staff_person_number_seq to service_role;

create table public.hostel_rating_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  hostel_id text not null references public.hostels(id) on delete restrict,
  issued_by uuid not null references auth.users(id) on delete restrict,
  issued_at timestamptz not null default now(),
  used_by uuid references public.student_profiles(id) on delete set null,
  used_at timestamptz
);

create table public.hostel_ratings (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique references public.hostel_rating_codes(code_hash) on delete restrict,
  hostel_id text not null references public.hostels(id) on delete restrict,
  student_id uuid references public.student_profiles(id) on delete set null,
  safety smallint not null check (safety between 1 and 5),
  cleanliness smallint not null check (cleanliness between 1 and 5),
  water_power smallint not null check (water_power between 1 and 5),
  internet smallint not null check (internet between 1 and 5),
  campus_access smallint not null check (campus_access between 1 and 5),
  value_for_money smallint not null check (value_for_money between 1 and 5),
  created_at timestamptz not null default now()
);

create index hostel_ratings_hostel_created
  on public.hostel_ratings (hostel_id, created_at desc);

create table public.hostel_rating_events (
  id bigint generated always as identity primary key,
  hostel_id text not null references public.hostels(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.hostel_rating_events enable row level security;
revoke all on public.hostel_rating_events from anon, authenticated;
grant select on public.hostel_rating_events to anon, authenticated;
create policy "Rating update events are public"
  on public.hostel_rating_events for select to anon, authenticated
  using (true);

create or replace function public.publish_hostel_rating_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.hostel_rating_events (hostel_id)
  values (new.hostel_id);
  return new;
end;
$$;

create trigger hostel_rating_realtime_event
  after insert on public.hostel_ratings
  for each row execute function public.publish_hostel_rating_event();

revoke all on function public.publish_hostel_rating_event() from public, anon, authenticated;

alter table public.hostel_rating_codes enable row level security;
alter table public.hostel_ratings enable row level security;
revoke all on public.hostel_rating_codes, public.hostel_ratings from anon, authenticated;
grant all on public.hostel_rating_codes, public.hostel_ratings to service_role;

create or replace function public.submit_hostel_rating(
  p_code_hash text,
  p_hostel_id text,
  p_student_id uuid,
  p_safety smallint,
  p_cleanliness smallint,
  p_water_power smallint,
  p_internet smallint,
  p_campus_access smallint,
  p_value_for_money smallint
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rating_id uuid;
begin
  update public.hostel_rating_codes
  set used_by = p_student_id,
      used_at = now()
  where code_hash = p_code_hash
    and hostel_id = p_hostel_id
    and used_at is null;

  if not found then
    raise exception 'This check-in code is invalid or has already been used';
  end if;

  insert into public.hostel_ratings (
    code_hash, hostel_id, student_id, safety, cleanliness, water_power,
    internet, campus_access, value_for_money
  )
  values (
    p_code_hash, p_hostel_id, p_student_id, p_safety, p_cleanliness, p_water_power,
    p_internet, p_campus_access, p_value_for_money
  )
  returning id into v_rating_id;

  return v_rating_id;
end;
$$;

revoke all on function public.submit_hostel_rating(text, text, uuid, smallint, smallint, smallint, smallint, smallint, smallint)
  from public, anon, authenticated;
grant execute on function public.submit_hostel_rating(text, text, uuid, smallint, smallint, smallint, smallint, smallint, smallint)
  to service_role;

create or replace view public.public_hostel_rating_summary
with (security_barrier = true)
as
select
  hostel_id,
  count(*)::integer as rating_count,
  round(avg((safety + cleanliness + water_power + internet + campus_access + value_for_money)::numeric / 6), 2) as average_rating,
  round(avg(safety)::numeric, 2) as safety_rating,
  round(avg(cleanliness)::numeric, 2) as cleanliness_rating,
  round(avg(water_power)::numeric, 2) as water_power_rating,
  round(avg(internet)::numeric, 2) as internet_rating,
  round(avg(campus_access)::numeric, 2) as campus_access_rating,
  round(avg(value_for_money)::numeric, 2) as value_for_money_rating
from public.hostel_ratings
group by hostel_id;

create or replace view public.public_hostel_rating_reviews
with (security_barrier = true)
as
select
  id,
  hostel_id,
  safety,
  cleanliness,
  water_power,
  internet,
  campus_access,
  value_for_money,
  created_at
from public.hostel_ratings;

grant select on public.public_hostel_rating_summary, public.public_hostel_rating_reviews to anon, authenticated;

create or replace view public.public_hostel_resident_counts
with (security_barrier = true)
as
select room.hostel_id, count(distinct booking.student_id)::integer as resident_count
from public.semester_bookings booking
join public.rooms room on room.id = booking.room_id
join public.hostels hostel on hostel.id = room.hostel_id
where booking.status = 'approved'
  and hostel.is_verified
  and not hostel.is_archived
group by room.hostel_id;

grant select on public.public_hostel_resident_counts to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'hostel_rating_events'
  ) then
    alter publication supabase_realtime add table public.hostel_rating_events;
  end if;
end;
$$;

alter table public.payment_receipts
  add column barcode_value text not null default (
    'BN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
  ),
  add column approved_by uuid references auth.users(id) on delete set null,
  add column approved_at timestamptz;

alter table public.payment_receipts
  add constraint payment_receipts_barcode_unique unique (barcode_value);

create table public.staff_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('report', 'analysis')),
  title text not null check (length(btrim(title)) between 1 and 160),
  content text not null check (length(content) between 1 and 2000000),
  requested_by uuid not null references auth.users(id) on delete cascade,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index staff_documents_created
  on public.staff_documents (created_at desc);

alter table public.staff_documents enable row level security;
revoke all on public.staff_documents from anon, authenticated;
grant all on public.staff_documents to service_role;
