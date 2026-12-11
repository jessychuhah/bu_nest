# BU Nest Supabase setup

The site now uses Supabase for verified accounts, hostel/room inventory, semester bookings, friend requests, private hostel-chat access, persistent messages, and online presence. Real sign-in and booking require a Supabase project; no demo authentication or fake online users are used.

## Configure the project

1. Create a Supabase project and open its SQL Editor.
2. Run all SQL migrations in timestamp order:
   - [`supabase/migrations/20261211000000_bu_nest.sql`](./supabase/migrations/20261211000000_bu_nest.sql)
   - [`supabase/migrations/20261211210000_staff_dashboards_and_media.sql`](./supabase/migrations/20261211210000_staff_dashboards_and_media.sql)
   - [`supabase/migrations/20261211224500_student_profiles_and_room_gallery.sql`](./supabase/migrations/20261211224500_student_profiles_and_room_gallery.sql)
   - [`supabase/migrations/20261211233000_dashboards_receipts_support.sql`](./supabase/migrations/20261211233000_dashboards_receipts_support.sql)
   - [`supabase/migrations/20261212010000_profiles_rooms_and_chat.sql`](./supabase/migrations/20261212010000_profiles_rooms_and_chat.sql)
3. Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL` to the project URL.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the publishable/anon key.
   - `SUPABASE_SERVICE_ROLE_KEY` to the service-role key. This key is server-only and must never use a `NEXT_PUBLIC_` prefix.
   - The `R2_*` values for an R2 bucket and its public custom domain.
   - `RESEND_API_KEY` and `RESEND_FROM_EMAIL` for your verified Resend sender. The key is used by Supabase Auth SMTP and server-side receipt/support emails; it is never exposed to browsers.
   - `SUPPORT_EMAIL` for the admin inbox that receives public support requests.
4. In Cloudflare, create the media bucket, create an R2 API token restricted to that bucket, and connect a public custom domain to the bucket. Set that domain as `R2_PUBLIC_BASE_URL`. Keep the bucket token private. The admin-only upload API accepts JPEG, PNG, and WebP files up to 8 MB.
5. In Supabase Auth, enable email confirmations. Set the Site URL to the deployed BU Nest URL and add local/deployed URLs to the redirect allow-list.
6. Configure Supabase Auth's custom SMTP with Resend: host `smtp.resend.com`, port `465` (SSL) or `587` (STARTTLS), username `resend`, password your Resend API key, and the verified `RESEND_FROM_EMAIL`.
7. Update the Auth **Confirm signup** email template so the generated account number is included, for example:

   ```html
   <p>Your BU Nest number is <strong>{{ .Data.student_id }}</strong>.</p>
   <p><a href="{{ .ConfirmationURL }}">Verify your email</a></p>
   ```

   Configure a production SMTP sender in Supabase Auth before inviting real students.
8. Restart Next.js after changing `.env.local`.

Sign-up asks for a full name, unique chat username, bio, hostel, admission year, and optionally a room number if already assigned. The database creates BU Nest numbers in this format: `BU` + the two-digit admission year + a four-digit access sequence + the hostel's three-digit code. Grace Residence is seeded with code `333`, so its first 2026 number is `BU261233333`. Visitors are reminded to register every five minutes; room booking and chat require a registered, signed-in student.

## Real room approvals

Room numbers and sample prices are seeded for the four existing listings. Replace the sample inventory, photos, and semester rates with verified hostel data before accepting real bookings. Booking requests reserve an available room for that semester while pending. A booking is only approved by a hostel manager or secretary, and only approved residents can read that hostel's private chat.

After the relevant student has verified their email and registered, assign staff access from the SQL Editor:

```sql
insert into public.hostel_staff (user_id, hostel_id, role)
select id, 'grace', 'manager'
from public.student_profiles
where student_id = 'BU261233333'
on conflict do nothing;
```

Use the correct student number and hostel slug (`grace`, `campus`, `unistay`, or `comfort`). Staff see the approval queue on that hostel's details screen.

## Staff dashboards

Staff dashboards have separate pages and are available only to signed-in accounts with the matching role:

- Landlords use `/landlord` and are assigned the existing `manager` role for a hostel. They can view its bookings, pending/paid status, and confirm payments received in person.
- Secretaries use `/secretary` and are assigned the `secretary` role. They can register hostels and initial room inventory, invite students to register, issue and download receipts, and export student/booking reports. Hostel codes are generated automatically; the registering secretary is made landlord/manager for that new hostel only. New listings remain unpublished until an admin approves them.
- Admins use `/admin` and can view platform-wide hostel, booking, and student-account records; approve listings; change hostel and room images using R2; manage landlord/secretary access; issue receipts; and permanently delete student accounts.
- Student registration includes a unique chat username, bio, hostel, and optional current room. Students can click a profile in chat to see those details. Room booking previews use a two-photo collage; admins control both images.
- Manual receipts take the student's registered name and BU Nest number plus the amount received. The server fills in the student's email, hostel, room, semester, and receipt number, then sends the receipt through Resend. If email delivery fails, the receipt remains recorded and the dashboard reports the failure and allows a download. Receipts retain their student details if an admin later deletes that account.
- Students can open **My payment receipts** from their account menu to download their own issued receipts.
- The public Help button works without an account and sends the visitor's name, email, phone, and message to `SUPPORT_EMAIL` through Resend. Apply the support/receipt migration before using these features.

To bootstrap an administrator, first create and verify the account, then run this in the Supabase SQL Editor using that account's email:

```sql
insert into public.admin_users (user_id)
select id
from auth.users
where lower(email) = 'jessychuhah@gmail.com'
  and email_confirmed_at is not null
on conflict do nothing;
```

First create and verify the `jessychuhah@gmail.com` account using the normal BU Nest sign-up flow, then run this query. Do not use a shared default password; set a unique password and change it through Supabase Auth if needed.

Admins assign staff roles using **Landlord and secretary access** in the admin dashboard. A secretary who registers a hostel is automatically made its landlord/manager and can administer only that hostel. To bootstrap other staff before the dashboard is available, assign a verified account directly:

```sql
insert into public.hostel_staff (user_id, hostel_id, role)
select id, 'grace', 'manager'
from public.student_profiles
where student_id = 'BU261233333'
on conflict do nothing;
```

Use the correct student number, hostel ID, and role (`manager` or `secretary`). Staff API routes re-check the signed-in user and role on every request; do not grant the service-role key to staff clients.

Payment status is currently a staff-confirmed record, not a payment-gateway transaction. A receipt linked to an eligible booking marks that booking paid. Gateway payments are not enabled, so amounts and payment records must currently be entered by staff.

## Online friends and messages

Authenticated profiles can see only public profile fields in the friend directory. Realtime presence uses an authenticated private channel; each student can appear offline using the visibility control in chat. Accepting a friend request creates a private direct conversation in Inbox. Friend requests, chat messages, unread markers, and booking changes are stored in Supabase and protected by row-level security.

Chat supports categorized emoji, stickers, contact cards, polls with changeable votes, questions, and up to 8 attached files per message. Images, video, audio, PDF, text/CSV, and Office files are stored privately in R2; each file is limited to 25 MB and the total per message to 50 MB. Files are downloaded through an authenticated endpoint that verifies chat-room membership. Configure the R2 credentials before sharing files; apply the latest migration before using polls or the rich message types. Room booking is restricted by the student gender and room gender policy.

The BU-number sign-in endpoint uses the server-only service-role key to look up the account email, then verifies the password through Supabase Auth. It applies a database-backed per-IP attempt limit and never returns the email address to the browser.
