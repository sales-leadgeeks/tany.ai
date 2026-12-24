import { ProfileForm } from "@/components/admin/ProfileForm";
import { fetchProfile } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";

import { updateProfileAction } from "./actions";

export const metadata = adminMetadata("/admin/profile");

export default async function ProfilePage() {
  return <ProfileForm profile={await fetchProfile()} onSubmit={updateProfileAction} />;
}
