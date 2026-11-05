import type { Doc } from "../_generated/dataModel";

/**
 * How users appear to *other* users. Neighbours see "Priya S." and a
 * Trusted Lender badge — never an email address or full surname.
 */
export function publicName(user: (Pick<Doc<"users">, "name"> & { status?: Doc<"users">["status"] }) | null | undefined): string {
  if (!user) return "A neighbour";
  if (user.status === "left") return "Former neighbour";
  const parts = user.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A neighbour";
  const first = parts[0];
  const lastInitial = parts.length > 1 ? ` ${parts[parts.length - 1][0].toUpperCase()}.` : "";
  return `${first}${lastInitial}`;
}

export function firstName(user: Pick<Doc<"users">, "name"> | null | undefined): string {
  return user?.name.trim().split(/\s+/)[0] || "neighbour";
}

/** p••••a@example.com — enough for an admin to recognise, not to harvest. */
export function maskEmail(email: string | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.split("@");
  if (!domain) return "•••";
  const head = local.slice(0, 1);
  const tail = local.length > 2 ? local.slice(-1) : "";
  return `${head}••••${tail}@${domain}`;
}
