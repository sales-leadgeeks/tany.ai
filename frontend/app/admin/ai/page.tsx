import { AISettingsForm } from "@/components/admin/AISettingsForm";
import { fetchAIOverview } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";

import { resetAISettingsAction, saveAISettingsAction, testAIModelAction } from "./actions";

export const metadata = adminMetadata("/admin/ai");

export default async function AISettingsPage() {
  return (
    <AISettingsForm
      overview={await fetchAIOverview()}
      save={saveAISettingsAction}
      resetToDefaults={resetAISettingsAction}
      test={testAIModelAction}
    />
  );
}
