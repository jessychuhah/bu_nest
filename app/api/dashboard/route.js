import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../lib/server-auth";
import { formatStaffIdentityCode } from "../../../lib/staff-identity";

const noStore = { "Cache-Control": "no-store" };

async function fetchAllRows(queryFactory) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await queryFactory().range(offset, offset + 999);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < 1000) return { data: rows, error: null };
  }
}

export async function GET(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && access.assignments.length === 0) {
    return apiError("This account does not have staff dashboard access.", 403);
  }

  const isAdmin = access.isAdmin;
  const hostelIds = isAdmin
    ? null
    : [...new Set(access.assignments.map((assignment) => assignment.hostel_id))];
  const roles = access.assignments.map((assignment) => assignment.role);
  const role = isAdmin ? "admin" : roles.includes("manager") ? "landlord" : "secretary";

  let hostelsQuery = context.admin
    .from("hostels")
    .select("id, name, code, landmark, image_url, image_position, description, contact_phone, facilities, is_verified, is_archived")
    .order("name");
  if (hostelIds) hostelsQuery = hostelsQuery.in("id", hostelIds);

  const { data: hostels, error: hostelsError } = await hostelsQuery;
  if (hostelsError) {
    console.error("BU Nest dashboard hostel load failed:", hostelsError.message);
    return apiError("Couldn't load dashboard data.", 503);
  }

  const roomsResult = await fetchAllRows(() => {
    let query = context.admin.from("rooms")
      .select("id, hostel_id, room_number, room_type, gender_policy, price_per_semester, image_url, image_url_secondary, image_position")
      .order("room_number");
    if (hostelIds) query = query.in("hostel_id", hostelIds);
    return query;
  });
  if (roomsResult.error) {
    console.error("BU Nest dashboard room load failed:", roomsResult.error.message);
    return apiError("Couldn't load booking details.", 503);
  }

  const rooms = roomsResult.data || [];
  const roomIds = rooms.map((room) => room.id);
  let bookingsResult = { data: [], error: null };
  if (isAdmin || roomIds.length) {
    bookingsResult = await fetchAllRows(() => {
      let query = context.admin.from("semester_bookings")
        .select("id, student_id, room_id, semester_code, payment_plan, status, payment_status, paid_at, created_at")
        .order("created_at", { ascending: false });
      if (!isAdmin) query = query.in("room_id", roomIds);
      return query;
    });
  }
  if (bookingsResult.error) {
    console.error("BU Nest dashboard booking load failed:", bookingsResult.error.message);
    return apiError("Couldn't load bookings.", 503);
  }

  const bookings = bookingsResult.data || [];
  const studentIds = [...new Set(bookings.map((booking) => booking.student_id))];
  let studentsResult = { data: [], error: null };
  if (isAdmin) {
    studentsResult = await fetchAllRows(() => context.admin.from("student_profiles")
      .select("id, student_id, full_name, username, hostel_id, room_number, created_at")
      .order("created_at", { ascending: false }));
  } else {
    const visibleStudents = new Map();
    if (studentIds.length) {
      const bookingStudentsResult = await fetchAllRows(() => context.admin.from("student_profiles")
        .select("id, student_id, full_name, username, hostel_id, room_number, created_at")
        .in("id", studentIds));
      if (bookingStudentsResult.error) studentsResult = bookingStudentsResult;
      else (bookingStudentsResult.data || []).forEach((student) => visibleStudents.set(student.id, student));
    }
    if (roles.includes("secretary")) {
      const secretaryStudentsResult = await fetchAllRows(() => context.admin.from("student_profiles")
        .select("id, student_id, full_name, username, hostel_id, room_number, created_at")
        .in("hostel_id", hostelIds)
        .order("created_at", { ascending: false }));
      if (secretaryStudentsResult.error) studentsResult = secretaryStudentsResult;
      else (secretaryStudentsResult.data || []).forEach((student) => visibleStudents.set(student.id, student));
    }
    if (!studentsResult.error) studentsResult = { data: [...visibleStudents.values()], error: null };
  }
  if (studentsResult.error) {
    console.error("BU Nest dashboard student load failed:", studentsResult.error.message);
    return apiError("Couldn't load student details.", 503);
  }

  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const hostelById = new Map((hostels || []).map((hostel) => [hostel.id, hostel]));
  const studentById = new Map((studentsResult.data || []).map((student) => [student.id, student]));
  const visibleBookings = bookings.map((booking) => {
    const room = roomById.get(booking.room_id);
    const student = studentById.get(booking.student_id);
    return {
      ...booking,
      room: room ? { ...room, hostel: hostelById.get(room.hostel_id) || null } : null,
      student: student || null,
    };
  }).filter((booking) => isAdmin || (booking.room && hostelIds.includes(booking.room.hostel_id)));

  let staffAssignments = [];
  let adminAssignments = [];
  let identityByUser = new Map();
  if (isAdmin) {
    const adminRowsResult = await fetchAllRows(() => context.admin.from("admin_users")
      .select("user_id, rank_number, assigned_at").order("assigned_at"));
    if (adminRowsResult.error) {
      console.error("BU Nest admin identity list failed:", adminRowsResult.error.message);
      return apiError("Couldn't load administrator assignments.", 503);
    }
    const assignmentsResult = await fetchAllRows(() => context.admin.from("hostel_staff")
      .select("user_id, hostel_id, role, supervisor_user_id, is_approved, assigned_at").order("role"));
    if (assignmentsResult.error) {
      console.error("BU Nest admin staff list failed:", assignmentsResult.error.message);
      return apiError("Couldn't load hostel staff.", 503);
    }
    const allStaffIds = [...new Set([
      ...(adminRowsResult.data || []).map((assignment) => assignment.user_id),
      ...(assignmentsResult.data || []).map((assignment) => assignment.user_id),
    ])];
    if (allStaffIds.length) {
      const identityRows = await fetchAllRows(() => context.admin.from("staff_identity_people")
        .select("user_id, person_number, service_started_at")
        .in("user_id", allStaffIds));
      if (identityRows.error) {
        console.error("BU Nest admin staff identity list failed:", identityRows.error.message);
        return apiError("Couldn't load staff identity codes.", 503);
      }
      identityByUser = new Map((identityRows.data || []).map((row) => [row.user_id, row]));
    }
    adminAssignments = (adminRowsResult.data || []).map((assignment) => {
      const identity = identityByUser.get(assignment.user_id);
      return {
        ...assignment,
        student: studentById.get(assignment.user_id) || null,
        identityCode: formatStaffIdentityCode({
          personNumber: identity?.person_number,
          role: "admin",
          startedAt: identity?.service_started_at,
          status: "approved",
          suffix: assignment.rank_number,
        }),
      };
    });
    staffAssignments = (assignmentsResult.data || []).map((assignment) => ({
      ...assignment,
      student: studentById.get(assignment.user_id) || null,
      hostel: hostelById.get(assignment.hostel_id) || null,
      identityCode: formatStaffIdentityCode({
        personNumber: identityByUser.get(assignment.user_id)?.person_number,
        role: assignment.role,
        startedAt: identityByUser.get(assignment.user_id)?.service_started_at,
        status: assignment.is_approved ? "approved" : "pending",
        suffix: assignment.role === "manager"
          ? hostelById.get(assignment.hostel_id)?.code
          : adminRowsResult.data?.find((admin) => admin.user_id === assignment.supervisor_user_id)?.rank_number
            || hostelById.get(assignment.hostel_id)?.code,
      }),
    }));
  }

  const identityRole = isAdmin ? "admin" : roles.includes("manager") ? "manager" : "secretary";
  const identitySuffix = isAdmin
    ? access.adminAssignment.rank_number
    : hostelById.get(access.assignments[0]?.hostel_id)?.code;
  const staffIdentity = access.identity ? {
    code: formatStaffIdentityCode({
      personNumber: access.identity.person_number,
      role: identityRole,
      startedAt: access.identity.service_started_at,
      status: "approved",
      suffix: identitySuffix,
    }),
    expiresAt: access.identity.code_expires_at,
    rankNumber: access.adminAssignment?.rank_number || null,
  } : null;

  return NextResponse.json({
    role,
    roles: isAdmin ? ["admin"] : roles,
    canRegisterHostel: isAdmin || roles.includes("secretary"),
    hostels: hostels || [],
    rooms,
    bookings: visibleBookings,
    students: isAdmin || roles.includes("secretary") ? studentsResult.data || [] : [],
    staffAssignments,
    adminAssignments,
    staffIdentity,
  }, { headers: noStore });
}
