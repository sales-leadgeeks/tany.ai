import { ProjectsManager } from "@/components/admin/ProjectsManager";
import { fetchProjects } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";

import {
  createProjectAction,
  deleteProjectAction,
  reorderProjectAction,
  updateProjectAction,
  featureProjectAction,
} from "./actions";

export const metadata = adminMetadata("/admin/projects");

export default async function ProjectsPage() {
  return (
    <ProjectsManager
      initialProjects={await fetchProjects()}
      createProject={createProjectAction}
      updateProject={updateProjectAction}
      deleteProject={deleteProjectAction}
      reorderProject={reorderProjectAction}
      featureProject={featureProjectAction}
    />
  );
}
