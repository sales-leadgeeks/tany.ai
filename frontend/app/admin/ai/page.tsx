import { AISettingsForm } from "@/components/admin/AISettingsForm";
import { fetchAIOverview } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { requireInstallationAdmin } from "@/lib/auth";

import { resetAISettingsAction, saveAISettingsAction, testAIModelAction } from "./actions";

export const generateMetadata = adminMetadata("/admin/ai");

export default async function AISettingsPage() {
  await requireInstallationAdmin();
  return (
    <AISettingsForm
      overview={await fetchAIOverview()}
      save={saveAISettingsAction}
      resetToDefaults={resetAISettingsAction}
      test={testAIModelAction}
    />
  );
}
