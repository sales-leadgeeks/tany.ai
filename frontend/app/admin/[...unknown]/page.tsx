import { notFound } from "next/navigation";

/** A wrong address inside the panel keeps the menu; without this the public page answers. */
export default function UnknownAdminPage() {
  notFound();
}
