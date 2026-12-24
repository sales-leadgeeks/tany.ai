const DEFAULT_PATH = "/admin";

/**
 * Accepts only paths inside the admin panel, so a `next` parameter can never send
 * someone to another site after signing in.
 */
export function safeAdminPath(value: string | null | undefined): string {
  if (!value) return DEFAULT_PATH;
  try {
    const url = new URL(value, "http://local.invalid");
    const inAdmin = url.pathname === "/admin" || url.pathname.startsWith("/admin/");
    return url.origin === "http://local.invalid" && inAdmin ? `${url.pathname}${url.search}` : DEFAULT_PATH;
  } catch {
    return DEFAULT_PATH;
  }
}
