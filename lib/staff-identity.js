export const staffRankTitles = {
  1: "Board of Directors / Chairperson",
  2: "Chief Executive Officer / Managing Director",
  3: "Chief Operating Officer",
  4: "Chief Financial Officer",
  5: "Chief Technology Officer / Chief Information Officer",
  6: "Chief Marketing Officer",
  7: "Chief Human Resources Officer",
  8: "Vice President / General Manager",
  9: "Department Director",
  10: "Department / Team Manager",
};

const staffRoleCodes = {
  admin: "A",
  manager: "L",
  secretary: "S",
};

export function yearsOfService(startedAt) {
  if (!startedAt) return 0;
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return 0;
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  if (now.getMonth() < start.getMonth()
    || (now.getMonth() === start.getMonth() && now.getDate() < start.getDate())) years -= 1;
  return Math.min(99, Math.max(0, years));
}

export function formatStaffIdentityCode({ personNumber, role, startedAt, status, suffix }) {
  const roleCode = staffRoleCodes[role];
  const personId = Number(personNumber);
  const suffixNumber = Number(suffix);
  const statusCode = status === "approved" ? "A" : "P";
  if (!roleCode || !Number.isInteger(personId) || personId < 1 || personId > 999
    || !Number.isInteger(suffixNumber) || suffixNumber < 0 || suffixNumber > 999) {
    return "";
  }
  return `BU${String(personId).padStart(3, "0")}${roleCode}${String(yearsOfService(startedAt)).padStart(2, "0")}${statusCode}${String(suffixNumber).padStart(3, "0")}`;
}
