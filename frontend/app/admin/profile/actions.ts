"use server";

import type { ActionResult } from "@/lib/action-result";
import { updateProfile } from "@/lib/admin-api";
import { runValidatedAction } from "@/lib/server-action";
import type { Profile } from "@/lib/types/admin";
import { profileSchema, type ProfileFormValues } from "@/lib/validators";

export async function updateProfileAction(values: ProfileFormValues): Promise<ActionResult<Profile>> {
  return runValidatedAction(profileSchema, values, "Periksa kembali data yang diisi.", updateProfile, {
    fallback: "Profil gagal disimpan.",
    changesKnowledge: true,
    revalidate: ["/admin/profile", "/admin"],
    message: "Profil tersimpan.",
  });
}
