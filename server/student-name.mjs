// Normalize Unicode and spacing without changing the spelling or capitalization.
// Stored and incoming data share the same two-field allowlist.
function namePart(raw) {
  if (typeof raw !== "string" || raw.length > 512 ||
      !/^[\p{L}\p{M}\p{Zs}\p{Pd}'’‘.·・ʼ\u200C\u200D]+$/u.test(raw)) return null;
  const value = raw.normalize("NFC").trim().replace(/\p{Zs}+/gu, " ");
  if (!/\p{L}/u.test(value) || Array.from(value).length > 80) return null;
  return value;
}

export function studentName(data) {
  const firstName = namePart(data?.firstName);
  const lastName = namePart(data?.lastName);
  return firstName && lastName ? { firstName, lastName } : {};
}
