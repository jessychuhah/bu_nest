create table public.hostels (
  id text primary key,
  name text not null unique,
  code text not null unique check (code ~ '^[0-9]{3}$'),
  landmark text not null,
  rating numeric(2, 1) not null default 4.5,
  image_url text not null default '/images/hostel%20display.jpeg',
  image_position text not null default '50% 48%',
  is_verified boolean not null default true
);

insert into public.hostels (id, name, code, landmark, rating, image_position) values
  ('grace', 'Grace Residence', '333', 'Near Busitema Main Campus', 4.8, '20% 48%'),
  ('campus', 'Campus Haven', '334', 'Near Engineering Block', 4.6, '43% 48%'),
  ('unistay', 'UniStay Hostel', '335', 'Near University Library', 4.7, '68% 48%'),
  ('comfort', 'Student Comfort Hostel', '336', 'Near Main Gate', 4.5, '88% 48%')
on conflict (id) do nothing;

create table public.student_id_counters (
  hostel_id text not null references public.hostels(id) on delete cascade,
  admission_year integer not null check (admission_year between 2000 and 2099),
  last_access_number integer not null check (last_access_number between 1000 and 9999),
  primary key (hostel_id, admission_year)
);

create table public.student_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  student_id text not null unique check (student_id ~ '^BU[0-9]{9}$'),
  full_name text not null,
  hostel_id text not null references public.hostels(id),
  admission_year integer not null check (admission_year between 2000 and 2099),
  avatar_url text,
  is_online_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.hostel_staff (
  user_id uuid not null references public.student_profiles(id) on delete cascade,
  hostel_id text not null references public.hostels(id) on delete cascade,
  role text not null check (role in ('manager', 'secretary')),
  primary key (user_id, hostel_id)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  hostel_id text not null references public.hostels(id) on delete cascade,
  room_number text not null,
  room_type text not null,
  price_per_semester integer not null check (price_per_semester > 0),
  image_url text not null,
  image_position text not null default '50% 48%',
  is_active boolean not null default true,
  unique (hostel_id, room_number)
);

insert into public.rooms (hostel_id, room_number, room_type, price_per_semester, image_url, image_position) values
  ('grace', '1', 'Single Room', 450000, '/images/hostel%20display.jpeg', '20% 47%'),
  ('grace', '2', 'Double Room', 300000, '/images/hostel%20display.jpeg', '43% 47%'),
  ('grace', '3', 'Shared Room', 180000, '/images/hostel%20display.jpeg', '68% 47%'),
  ('campus', '1', 'Single Room', 420000, '/images/hostel%20display.jpeg', '43% 47%'),
  ('campus', '2', 'Double Room', 300000, '/images/hostel%20display.jpeg', '68% 47%'),
  ('unistay', '1', 'Single Room', 500000, '/images/hostel%20display.jpeg', '20% 47%'),
  ('unistay', '2', 'Shared Room', 220000, '/images/hostel%20display.jpeg', '68% 47%'),
  ('comfort', '1', 'Double Room', 320000, '/images/hostel%20display.jpeg', '43% 47%'),
  ('comfort', '2', 'Shared Room', 200000, '/images/hostel%20display.jpeg', '68% 47%')
on conflict (hostel_id, room_number) do nothing;

create table public.semester_bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  room_id uuid not null references public.rooms(id),
  semester_code text not null check (semester_code ~ '^[0-9]{4}-S[12]$'),
  payment_plan text not null check (payment_plan in ('full', 'retention_50')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index semester_bookings_one_active_room
  on public.semester_bookings (room_id, semester_code)
  where status in ('pending', 'approved');

create index semester_bookings_student_status
  on public.semester_bookings (student_id, status, created_at desc);

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.student_profiles(id) on delete cascade,
  addressee_id uuid not null references public.student_profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  kind text not null check (kind in ('community', 'hostel', 'direct')),
  hostel_id text references public.hostels(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'hostel' and hostel_id is not null) or (kind in ('community', 'direct') and hostel_id is null))
);

insert into public.chat_rooms (slug, name, kind, hostel_id) values
  ('all-students', 'All Students Chat', 'community', null),
  ('campus-community', 'Campus Community', 'community', null),
  ('new-students', 'New Students Q&A', 'community', null),
  ('hostel-grace', 'Grace Residence Chat', 'hostel', 'grace'),
  ('hostel-campus', 'Campus Haven Chat', 'hostel', 'campus'),
  ('hostel-unistay', 'UniStay Hostel Chat', 'hostel', 'unistay'),
  ('hostel-comfort', 'Student Comfort Hostel Chat', 'hostel', 'comfort')
on conflict (slug) do nothing;

create table public.chat_room_members (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references public.student_profiles(id) on delete cascade,
  primary key (room_id, user_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid not null references public.student_profiles(id) on delete cascade,
  content text not null check (length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index chat_messages_room_created
  on public.chat_messages (room_id, created_at desc);

create table public.chat_room_reads (
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references public.student_profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table public.student_login_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  attempts integer not null
);

create or replace function public.prepare_bu_nest_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hostel_id text;
  v_hostel_code text;
  v_admission_year integer;
  v_access_number integer;
  v_full_name text;
begin
  v_hostel_id := nullif(new.raw_user_meta_data ->> 'hostel_id', '');
  v_full_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_admission_year := coalesce(
    nullif(new.raw_user_meta_data ->> 'admission_year', '')::integer,
    extract(year from now())::integer
  );

  if v_full_name is null then
    raise exception 'A student name is required';
  end if;

  if v_admission_year < 2000 or v_admission_year > 2099 then
    raise exception 'Admission year must be between 2000 and 2099';
  end if;

  select code into v_hostel_code
  from public.hostels
  where id = v_hostel_id and is_verified;

  if v_hostel_code is null then
    raise exception 'Choose a verified hostel';
  end if;

  insert into public.student_id_counters (hostel_id, admission_year, last_access_number)
  values (v_hostel_id, v_admission_year, 1232)
  on conflict (hostel_id, admission_year) do nothing;

  update public.student_id_counters
  set last_access_number = last_access_number + 1
  where hostel_id = v_hostel_id
    and admission_year = v_admission_year
    and last_access_number < 9999
  returning last_access_number into v_access_number;

  if v_access_number is null then
    raise exception 'No more BU Nest access numbers are available for this hostel and year';
  end if;

  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'full_name', v_full_name,
    'hostel_id', v_hostel_id,
    'admission_year', v_admission_year,
    'student_id', 'BU' || right(v_admission_year::text, 2) || lpad(v_access_number::text, 4, '0') || v_hostel_code
  );
  return new;
end;
$$;

create or replace function public.create_bu_nest_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.student_profiles (id, student_id, full_name, hostel_id, admission_year)
  values (
    new.id,
    new.raw_user_meta_data ->> 'student_id',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'hostel_id',
    (new.raw_user_meta_data ->> 'admission_year')::integer
  );
  return new;
end;
$$;

create trigger bu_nest_prepare_user
  before insert on auth.users
  for each row execute function public.prepare_bu_nest_user();

create trigger bu_nest_create_profile
  after insert on auth.users
  for each row execute function public.create_bu_nest_profile();

create or replace function public.is_hostel_staff(p_hostel_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.hostel_staff
    where user_id = auth.uid() and hostel_id = p_hostel_id
  );
$$;

create or replace function public.send_friend_request(p_addressee_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request_id uuid;
  v_status text;
begin
  if auth.uid() is null or p_addressee_id = auth.uid() then
    raise exception 'Choose another signed-in student';
  end if;

  if not exists (select 1 from public.student_profiles where id = p_addressee_id) then
    raise exception 'Student profile not found';
  end if;

  select id, status into v_request_id, v_status
  from public.friend_requests
  where requester_id = auth.uid() and addressee_id = p_addressee_id
  for update;

  if found then
    if v_status = 'declined' then
      update public.friend_requests
      set status = 'pending', updated_at = now()
      where id = v_request_id;
    end if;
    return v_request_id;
  end if;

  select id, status into v_request_id, v_status
  from public.friend_requests
  where requester_id = p_addressee_id and addressee_id = auth.uid()
  for update;

  if found then
    if v_status = 'pending' then
      update public.friend_requests
      set status = 'accepted', updated_at = now()
      where id = v_request_id;
    end if;
    return v_request_id;
  end if;

  insert into public.friend_requests (requester_id, addressee_id)
  values (auth.uid(), p_addressee_id)
  returning id into v_request_id;
  return v_request_id;
end;
$$;

create or replace function public.create_friend_chat()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room_id uuid;
  v_first_id uuid;
  v_second_id uuid;
  v_slug text;
begin
  if new.status <> 'accepted' then
    return new;
  end if;

  v_first_id := least(new.requester_id, new.addressee_id);
  v_second_id := greatest(new.requester_id, new.addressee_id);
  v_slug := 'direct-' || v_first_id::text || '-' || v_second_id::text;

  insert into public.chat_rooms (slug, name, kind)
  values (v_slug, 'Direct message', 'direct')
  on conflict (slug) do nothing
  returning id into v_room_id;

  if v_room_id is null then
    select id into v_room_id from public.chat_rooms where slug = v_slug;
  end if;

  insert into public.chat_room_members (room_id, user_id)
  values (v_room_id, v_first_id), (v_room_id, v_second_id)
  on conflict do nothing;
  return new;
end;
$$;

create trigger bu_nest_create_chat_after_friend_accept
  after insert on public.friend_requests
  for each row execute function public.create_friend_chat();

create trigger bu_nest_create_chat_after_friend_response
  after update of status on public.friend_requests
  for each row when (new.status = 'accepted')
  execute function public.create_friend_chat();

create or replace function public.can_access_chat_room(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.chat_rooms room
    where room.id = p_room_id
      and (
        room.kind = 'community'
        or exists (
          select 1
          from public.semester_bookings booking
          join public.rooms booked_room on booked_room.id = booking.room_id
          where booking.student_id = auth.uid()
            and booking.status = 'approved'
            and booked_room.hostel_id = room.hostel_id
        )
        or exists (
          select 1 from public.hostel_staff staff
          where staff.user_id = auth.uid() and staff.hostel_id = room.hostel_id
        )
        or exists (
          select 1 from public.chat_room_members member
          where member.room_id = room.id and member.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.unread_chat_counts()
returns table (room_id uuid, unread_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select message.room_id, count(*)
  from public.chat_messages message
  where message.sender_id <> auth.uid()
    and public.can_access_chat_room(message.room_id)
    and message.created_at > coalesce(
      (
        select read_marker.last_read_at
        from public.chat_room_reads read_marker
        where read_marker.room_id = message.room_id
          and read_marker.user_id = auth.uid()
      ),
      '-infinity'::timestamptz
    )
  group by message.room_id;
$$;

create or replace function public.available_rooms(p_hostel_id text, p_semester_code text)
returns table (
  id uuid,
  room_number text,
  room_type text,
  price_per_semester integer,
  image_url text,
  image_position text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select room.id, room.room_number, room.room_type, room.price_per_semester, room.image_url, room.image_position
  from public.rooms room
  join public.hostels hostel on hostel.id = room.hostel_id and hostel.is_verified
  where room.hostel_id = p_hostel_id
    and room.is_active
    and p_semester_code ~ '^[0-9]{4}-S[12]$'
    and not exists (
      select 1 from public.semester_bookings booking
      where booking.room_id = room.id
        and booking.semester_code = p_semester_code
        and booking.status in ('pending', 'approved')
    )
  order by room.room_number;
$$;

create or replace function public.consume_student_login_attempt(p_bucket text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_attempts integer;
begin
  delete from public.student_login_limits
  where window_started_at < now() - interval '1 day';

  insert into public.student_login_limits (bucket, window_started_at, attempts)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update
  set window_started_at = case
        when student_login_limits.window_started_at < now() - interval '10 minutes' then now()
        else student_login_limits.window_started_at
      end,
      attempts = case
        when student_login_limits.window_started_at < now() - interval '10 minutes' then 1
        else student_login_limits.attempts + 1
      end
  returning attempts into v_attempts;

  return v_attempts <= 12;
end;
$$;

create or replace view public.public_student_profiles
with (security_barrier = true)
as
  select profile.id, profile.full_name, profile.avatar_url, profile.hostel_id, hostel.name as hostel_name
  from public.student_profiles profile
  join public.hostels hostel on hostel.id = profile.hostel_id
  where hostel.is_verified;

alter table public.hostels enable row level security;
alter table public.student_profiles enable row level security;
alter table public.hostel_staff enable row level security;
alter table public.rooms enable row level security;
alter table public.semester_bookings enable row level security;
alter table public.friend_requests enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_room_members enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_room_reads enable row level security;
alter table public.student_login_limits enable row level security;

create policy "Verified hostels are public"
  on public.hostels for select to anon, authenticated
  using (is_verified);

create policy "Students can view their own profile"
  on public.student_profiles for select to authenticated
  using (id = auth.uid());

create policy "Students can update their profile visibility"
  on public.student_profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "Students can view their own staff assignments"
  on public.hostel_staff for select to authenticated
  using (user_id = auth.uid());

create policy "Active rooms are public"
  on public.rooms for select to anon, authenticated
  using (is_active);

create policy "Students and hostel staff can view bookings"
  on public.semester_bookings for select to authenticated
  using (
    student_id = auth.uid()
    or exists (
      select 1 from public.rooms room
      where room.id = semester_bookings.room_id
        and public.is_hostel_staff(room.hostel_id)
    )
  );

create policy "Students can request their own bookings"
  on public.semester_bookings for insert to authenticated
  with check (student_id = auth.uid() and status = 'pending');

create policy "Hostel staff can review bookings"
  on public.semester_bookings for update to authenticated
  using (
    exists (
      select 1 from public.rooms room
      where room.id = semester_bookings.room_id
        and public.is_hostel_staff(room.hostel_id)
    )
  )
  with check (
    exists (
      select 1 from public.rooms room
      where room.id = semester_bookings.room_id
        and public.is_hostel_staff(room.hostel_id)
    )
  );

create policy "Students can view friend requests involving them"
  on public.friend_requests for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

create policy "Students can send friend requests"
  on public.friend_requests for insert to authenticated
  with check (
    requester_id = auth.uid()
    and addressee_id <> auth.uid()
    and status = 'pending'
  );

create policy "Recipients can respond to friend requests"
  on public.friend_requests for update to authenticated
  using (addressee_id = auth.uid() and status = 'pending')
  with check (addressee_id = auth.uid() and status in ('accepted', 'declined'));

create policy "Students can view accessible chat rooms"
  on public.chat_rooms for select to authenticated
  using (public.can_access_chat_room(id));

create policy "Students can view members in their direct chats"
  on public.chat_room_members for select to authenticated
  using (public.can_access_chat_room(room_id));

create policy "Students can read accessible chat messages"
  on public.chat_messages for select to authenticated
  using (public.can_access_chat_room(room_id));

create policy "Students can send accessible chat messages"
  on public.chat_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_access_chat_room(room_id)
  );

create policy "Students can read their chat read markers"
  on public.chat_room_reads for select to authenticated
  using (user_id = auth.uid());

create policy "Students can write their chat read markers"
  on public.chat_room_reads for insert to authenticated
  with check (user_id = auth.uid());

create policy "Students can update their chat read markers"
  on public.chat_room_reads for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.hostels, public.student_profiles, public.hostel_staff, public.rooms,
  public.semester_bookings, public.friend_requests, public.chat_rooms, public.chat_room_members,
  public.chat_messages, public.chat_room_reads, public.student_login_limits, public.student_id_counters
  from anon, authenticated;

grant select on public.hostels, public.rooms to anon, authenticated;
grant select on public.student_profiles, public.hostel_staff, public.semester_bookings,
  public.friend_requests, public.chat_rooms, public.chat_room_members, public.chat_messages, public.chat_room_reads
  to authenticated;
grant insert on public.semester_bookings to authenticated;
grant update (status, reviewed_at) on public.semester_bookings to authenticated;
grant insert on public.friend_requests to authenticated;
grant update (status, updated_at) on public.friend_requests to authenticated;
grant insert on public.chat_messages to authenticated;
grant insert, update (last_read_at) on public.chat_room_reads to authenticated;
grant update (is_online_visible) on public.student_profiles to authenticated;
grant select on public.public_student_profiles to authenticated;
grant execute on function public.available_rooms(text, text) to anon, authenticated;
grant execute on function public.consume_student_login_attempt(text) to service_role;
grant execute on function public.is_hostel_staff(text) to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.can_access_chat_room(uuid) to authenticated;
grant execute on function public.unread_chat_counts() to authenticated;

revoke all on public.student_login_limits from anon, authenticated;
revoke all on public.student_id_counters from anon, authenticated;
revoke update on public.student_profiles from anon, authenticated;
revoke all on function public.consume_student_login_attempt(text) from public, anon, authenticated;
revoke all on function public.prepare_bu_nest_user() from public, anon, authenticated;
revoke all on function public.create_bu_nest_profile() from public, anon, authenticated;
revoke all on function public.create_friend_chat() from public, anon, authenticated;
revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.is_hostel_staff(text) from public, anon;
revoke all on function public.can_access_chat_room(uuid) from public, anon;
revoke all on function public.unread_chat_counts() from public, anon;
revoke all on function public.available_rooms(text, text) from public;
grant execute on function public.available_rooms(text, text) to anon, authenticated;

create policy "Authenticated students can receive online presence"
  on realtime.messages for select to authenticated
  using (extension = 'presence' and topic = 'bu-nest-online');

create policy "Authenticated students can publish online presence"
  on realtime.messages for insert to authenticated
  with check (extension = 'presence' and topic = 'bu-nest-online');

do $$
declare
  v_table text;
begin
  foreach v_table in array array['chat_rooms', 'chat_messages', 'friend_requests', 'semester_bookings']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
