alter table public.student_profiles
  add column if not exists username text,
  add column if not exists bio text not null default '',
  add column if not exists room_number text;

update public.student_profiles
set username = left(
  coalesce(
    nullif(trim(both '_' from regexp_replace(lower(full_name), '[^a-z0-9]+', '_', 'g')), ''),
    'student'
  ),
  19
) || '_' || right(student_id, 4)
where username is null;

alter table public.student_profiles
  alter column username set not null,
  add constraint student_profiles_username_format
    check (username ~ '^[a-z0-9_]{3,24}$');

create unique index if not exists student_profiles_username_unique
  on public.student_profiles (username);

create or replace function public.normalize_bu_nest_registration()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_username text;
  v_bio text;
  v_room_number text;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3–24 characters using letters, numbers, or underscores';
  end if;

  v_bio := left(btrim(coalesce(new.raw_user_meta_data ->> 'bio', '')), 500);
  v_room_number := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'room_number', '')), 40), '');
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'username', v_username,
    'bio', v_bio,
    'room_number', v_room_number
  );
  return new;
end;
$$;

create trigger bu_nest_normalize_registration
  before insert on auth.users
  for each row execute function public.normalize_bu_nest_registration();

create or replace function public.create_bu_nest_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.student_profiles (
    id, student_id, full_name, hostel_id, admission_year, username, bio, room_number
  )
  values (
    new.id,
    new.raw_user_meta_data ->> 'student_id',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'hostel_id',
    (new.raw_user_meta_data ->> 'admission_year')::integer,
    new.raw_user_meta_data ->> 'username',
    coalesce(new.raw_user_meta_data ->> 'bio', ''),
    nullif(new.raw_user_meta_data ->> 'room_number', '')
  );
  return new;
end;
$$;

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
    profile.admission_year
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
  where hostel.is_verified;

alter table public.rooms
  add column if not exists image_url_secondary text not null default '/images/hostel%20display.jpeg';

drop function public.available_rooms(text, text);

create or replace function public.available_rooms(p_hostel_id text, p_semester_code text)
returns table (
  id uuid,
  room_number text,
  room_type text,
  price_per_semester integer,
  image_url text,
  image_url_secondary text,
  image_position text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    room.id,
    room.room_number,
    room.room_type,
    room.price_per_semester,
    room.image_url,
    room.image_url_secondary,
    room.image_position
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

revoke all on function public.normalize_bu_nest_registration() from public, anon, authenticated;
revoke all on function public.create_bu_nest_profile() from public, anon, authenticated;
revoke all on function public.available_rooms(text, text) from public;
grant execute on function public.available_rooms(text, text) to anon, authenticated;
