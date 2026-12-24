import { ServicesManager } from "@/components/admin/ServicesManager";
import { fetchServices } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";

import {
  createServiceAction,
  deleteServiceAction,
  reorderServiceAction,
  updateServiceAction,
  toggleServiceAction,
} from "./actions";

export const metadata = adminMetadata("/admin/services");

export default async function ServicesPage() {
  return (
    <ServicesManager
      initialServices={await fetchServices()}
      createService={createServiceAction}
      updateService={updateServiceAction}
      deleteService={deleteServiceAction}
      reorderService={reorderServiceAction}
      toggleService={toggleServiceAction}
    />
  );
}
