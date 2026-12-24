import { SkillsManager } from "@/components/admin/SkillsManager";
import { fetchSkills } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";

import {
  createSkillAction,
  deleteSkillAction,
  reorderSkillAction,
  updateSkillAction,
} from "./actions";

export const metadata = adminMetadata("/admin/skills");

export default async function SkillsPage() {
  return (
    <SkillsManager
      initialSkills={await fetchSkills()}
      createSkill={createSkillAction}
      updateSkill={updateSkillAction}
      deleteSkill={deleteSkillAction}
      reorderSkill={reorderSkillAction}
    />
  );
}
