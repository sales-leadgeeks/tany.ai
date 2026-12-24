"use server";

import type { ActionResult } from "@/lib/action-result";
import { updateProfile } from "@/lib/admin-api";
import { runValidatedAction } from "@/lib/server-action";
import type { Profile } from "@/lib/types/admin";
import { profileSchema, type ProfileFormValues } from "@/lib/validators";

export async function updateProfileAction(values: ProfileFormValues): Promise<ActionResult<Profile>> {
  return runValidatedAction(profileSchema, values, updateProfile, {
    fallback: "content.profile.saveFailed",
    changesKnowledge: true,
    revalidate: ["/admin/profile", "/admin"],
    message: "content.profile.saved",
  });
}
