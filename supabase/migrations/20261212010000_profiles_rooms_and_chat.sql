alter table public.student_profiles
  add column gender text not null default 'prefer_not_to_say'
    check (gender in ('male', 'female', 'prefer_not_to_say'));

alter table public.rooms
  add column gender_policy text not null default 'mixed'
    check (gender_policy in ('male', 'female', 'mixed'));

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
  v_gender text;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3–24 characters using letters, numbers, or underscores';
  end if;

  v_gender := coalesce(new.raw_user_meta_data ->> 'gender', '');
  if v_gender not in ('male', 'female', 'prefer_not_to_say') then
    raise exception 'Choose a valid gender option';
  end if;

  v_bio := left(btrim(coalesce(new.raw_user_meta_data ->> 'bio', '')), 500);
  v_room_number := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'room_number', '')), 40), '');
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'username', v_username,
    'bio', v_bio,
    'room_number', v_room_number,
    'gender', v_gender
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
  insert into public.student_profiles (
    id, student_id, full_name, hostel_id, admission_year, username, bio, room_number, gender
  )
  values (
    new.id,
    new.raw_user_meta_data ->> 'student_id',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'hostel_id',
    (new.raw_user_meta_data ->> 'admission_year')::integer,
    new.raw_user_meta_data ->> 'username',
    coalesce(new.raw_user_meta_data ->> 'bio', ''),
    nullif(new.raw_user_meta_data ->> 'room_number', ''),
    new.raw_user_meta_data ->> 'gender'
  );
  return new;
end;
$$;

alter table public.chat_messages
  add column message_type text not null default 'text'
    check (message_type in ('text', 'attachment', 'contact', 'poll', 'question', 'sticker')),
  add column attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 8),
  add column metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  add constraint chat_message_poll_metadata_valid check (
    message_type <> 'poll'
    or case
      when jsonb_typeof(metadata -> 'options') = 'array'
        then jsonb_array_length(metadata -> 'options') between 2 and 6
      else false
    end
  );

create table public.chat_attachments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  uploader_id uuid not null references public.student_profiles(id) on delete cascade,
  storage_key text not null unique,
  original_name text not null check (length(btrim(original_name)) between 1 and 255),
  mime_type text not null check (length(mime_type) between 1 and 120),
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  created_at timestamptz not null default now()
);

alter table public.chat_attachments enable row level security;
revoke all on public.chat_attachments from anon, authenticated;
grant all on public.chat_attachments to service_role;

create table public.chat_poll_votes (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references public.student_profiles(id) on delete cascade,
  option_index integer not null check (option_index between 0 and 5),
  voted_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.chat_poll_votes enable row level security;
revoke all on public.chat_poll_votes from anon, authenticated;
grant select, insert, update on public.chat_poll_votes to authenticated;

create policy "Chat members can see poll votes"
  on public.chat_poll_votes for select to authenticated
  using (
    exists (
      select 1
      from public.chat_messages message
      where message.id = chat_poll_votes.message_id
        and message.message_type = 'poll'
        and public.can_access_chat_room(message.room_id)
    )
  );

create policy "Chat members can vote in accessible polls"
  on public.chat_poll_votes for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.chat_messages message
      where message.id = chat_poll_votes.message_id
        and message.message_type = 'poll'
        and case
          when jsonb_typeof(message.metadata -> 'options') = 'array'
            then option_index < jsonb_array_length(message.metadata -> 'options')
          else false
        end
        and public.can_access_chat_room(message.room_id)
    )
  );

create policy "Students can change their own poll vote"
  on public.chat_poll_votes for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.chat_messages message
      where message.id = chat_poll_votes.message_id
        and message.message_type = 'poll'
        and case
          when jsonb_typeof(message.metadata -> 'options') = 'array'
            then option_index < jsonb_array_length(message.metadata -> 'options')
          else false
        end
        and public.can_access_chat_room(message.room_id)
    )
  );

drop policy "Students can request their own bookings" on public.semester_bookings;
create policy "Students can request compatible room bookings"
  on public.semester_bookings for insert to authenticated
  with check (
    student_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1
      from public.rooms room
      join public.student_profiles student on student.id = auth.uid()
      where room.id = semester_bookings.room_id
        and (
          room.gender_policy = 'mixed'
          or room.gender_policy = student.gender
        )
    )
  );

drop function public.available_rooms(text, text);
create function public.available_rooms(p_hostel_id text, p_semester_code text)
returns table (
  id uuid,
  room_number text,
  room_type text,
  price_per_semester integer,
  image_url text,
  image_url_secondary text,
  image_position text,
  gender_policy text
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
    room.image_position,
    room.gender_policy
  from public.rooms room
  join public.hostels hostel on hostel.id = room.hostel_id and hostel.is_verified
  where room.hostel_id = p_hostel_id
    and room.is_active
    and p_semester_code ~ '^[0-9]{4}-S[12]$'
    and (
      room.gender_policy = 'mixed'
      or exists (
        select 1
        from public.student_profiles student
        where student.id = auth.uid()
          and student.gender = room.gender_policy
      )
    )
    and not exists (
      select 1 from public.semester_bookings booking
      where booking.room_id = room.id
        and booking.semester_code = p_semester_code
        and booking.status in ('pending', 'approved')
    )
  order by room.room_number;
$$;

grant execute on function public.available_rooms(text, text) to anon, authenticated;
grant update (full_name, username, bio, room_number, gender) on public.student_profiles to authenticated;
grant select, insert, update on public.chat_poll_votes to authenticated;

create or replace function public.can_access_chat_room_for_user(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user_id is not null and exists (
    select 1
    from public.chat_rooms room
    where room.id = p_room_id
      and (
        room.kind = 'community'
        or exists (
          select 1
          from public.semester_bookings booking
          join public.rooms booked_room on booked_room.id = booking.room_id
          where booking.student_id = p_user_id
            and booking.status = 'approved'
            and booked_room.hostel_id = room.hostel_id
        )
        or exists (
          select 1 from public.hostel_staff staff
          where staff.user_id = p_user_id and staff.hostel_id = room.hostel_id
        )
        or exists (
          select 1 from public.chat_room_members member
          where member.room_id = room.id and member.user_id = p_user_id
        )
      )
  );
$$;

revoke all on function public.can_access_chat_room_for_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_access_chat_room_for_user(uuid, uuid) to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_poll_votes'
  ) then
    alter publication supabase_realtime add table public.chat_poll_votes;
  end if;
end;
$$;
