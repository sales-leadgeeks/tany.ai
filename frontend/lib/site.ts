import "server-only";

import { headers } from "next/headers";

import { SITE_URL } from "./env";

/** Whether this installation serves several owners, each on their own domain. */
export function isMultiTenant(): boolean {
  return process.env.MULTI_TENANT === "true";
}

/**
 * The public address of the site a request is for, without a slash at the end.
 * With one owner it comes from the configuration, so that search engines see one
 * address even when the server answers under several.
 */
export async function siteOrigin(): Promise<string> {
  if (!isMultiTenant()) return SITE_URL;
  const incoming = await headers();
  const first = (name: string) => incoming.get(name)?.split(",")[0].trim();
  const host = first("x-forwarded-host") || first("host");
  return host ? `${first("x-forwarded-proto") || "http"}://${host.toLowerCase()}` : SITE_URL;
}
