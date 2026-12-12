import { NextResponse } from "next/server";
import { apiError, getRequestContext, getStaffAccess } from "../../../../lib/server-auth";

export async function POST(request) {
  const context = await getRequestContext(request);
  if (context.error) return context.error;

  const access = await getStaffAccess(context.admin, context.user.id);
  if (access.error) return access.error;
  if (!access.isAdmin && !access.assignments.some((assignment) => assignment.role === "secretary")) {
    return apiError("Only admins or hostel secretaries can register hostels.", 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Enter valid hostel details.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return apiError("Enter valid hostel details.", 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const landmark = typeof body.landmark === "string" ? body.landmark.trim() : "";
  const contactPhone = typeof body.contactPhone === "string" ? body.contactPhone.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const roomCategories = Array.isArray(body.roomCategories)
    ? body.roomCategories.map((category) => category && typeof category === "object" ? ({
      roomType: typeof category.roomType === "string" ? category.roomType.trim() : "",
      roomCount: Number(category.roomCount),
      roomPrice: Number(category.roomPrice),
      genderPolicy: category.genderPolicy,
    }) : ({ roomType: "", roomCount: NaN, roomPrice: NaN }))
    : [];
  const totalRooms = roomCategories.reduce((total, category) => total + category.roomCount, 0);
  const facilities = Array.isArray(body.facilities)
    ? body.facilities.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 20)
    : [];

  if (!name || name.length > 120 || !landmark || landmark.length > 200
    || roomCategories.length < 1 || roomCategories.length > 20 || totalRooms < 1 || totalRooms > 300
    || roomCategories.some((category) => !category.roomType || category.roomType.length > 80
      || !Number.isInteger(category.roomCount) || category.roomCount < 1
      || !Number.isInteger(category.roomPrice) || category.roomPrice < 1
      || !["male", "female", "mixed"].includes(category.genderPolicy))) {
    return apiError("Provide a name, location, and valid room types, quantities, and semester prices (up to 300 rooms).", 400);
  }

  const { data: hostel, error: hostelError } = await context.admin.from("hostels").insert({
    name,
    landmark,
    contact_phone: contactPhone,
    description,
    facilities,
    is_verified: false,
  }).select("id, name, code, landmark").single();

  if (hostelError) {
    console.error("BU Nest hostel registration failed:", hostelError.message);
    return apiError(hostelError.code === "23505" ? "A hostel with that name already exists." : "Couldn't register this hostel.", 400);
  }

  let roomNumber = 0;
  const rooms = roomCategories.flatMap((category) => Array.from({ length: category.roomCount }, () => ({
    hostel_id: hostel.id,
    room_number: String(++roomNumber),
    room_type: category.roomType,
    price_per_semester: category.roomPrice,
    gender_policy: category.genderPolicy,
    image_url: "",
  })));
  const { error: roomsError } = await context.admin.from("rooms").insert(rooms);
  if (roomsError) {
    const { error: cleanupError } = await context.admin.from("hostels").delete().eq("id", hostel.id);
    if (cleanupError) console.error("BU Nest incomplete hostel cleanup failed:", cleanupError.message);
    console.error("BU Nest initial room registration failed:", roomsError.message);
    return apiError("The hostel was created, but its rooms could not be registered. Please retry.", 503);
  }

  const { error: chatRoomError } = await context.admin.from("chat_rooms").insert({
    slug: `hostel-${hostel.id}`,
    name: `${hostel.name} Chat`,
    kind: "hostel",
    hostel_id: hostel.id,
  });
  if (chatRoomError) {
    const { error: cleanupError } = await context.admin.from("hostels").delete().eq("id", hostel.id);
    if (cleanupError) console.error("BU Nest hostel chat cleanup failed:", cleanupError.message);
    console.error("BU Nest hostel chat room creation failed:", chatRoomError.message);
    return apiError("The hostel was created, but its chat room could not be initialized. Please retry.", 503);
  }

  if (!access.isAdmin) {
    const { error: assignmentError } = await context.admin.from("hostel_staff").insert({
      user_id: context.user.id,
      hostel_id: hostel.id,
      role: "manager",
      is_approved: false,
    });
    if (assignmentError) {
      const { error: cleanupError } = await context.admin.from("hostels").delete().eq("id", hostel.id);
      if (cleanupError) console.error("BU Nest unassigned hostel cleanup failed:", cleanupError.message);
      console.error("BU Nest landlord assignment failed:", assignmentError.message);
      return apiError("Couldn't complete hostel registration and landlord assignment. Please retry.", 503);
    }
  }

  return NextResponse.json({ hostel }, { status: 201 });
}
