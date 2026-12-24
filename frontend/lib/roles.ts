/** Runs the installation: every site, and the AI models. */
const INSTALLATION_ADMIN = "admin";
/** Manages the content and the visitors of one site. */
const TENANT_ADMIN = "tenant_admin";

function has(roles: unknown, accepted: string[]): boolean {
  return Array.isArray(roles) && roles.some((role) => accepted.includes(String(role).toLowerCase()));
}

export function canUseAdminPanel(roles: unknown): boolean {
  return has(roles, [INSTALLATION_ADMIN, TENANT_ADMIN]);
}

export function runsInstallation(roles: unknown): boolean {
  return has(roles, [INSTALLATION_ADMIN]);
}
