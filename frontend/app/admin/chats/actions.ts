"use server";

import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { deleteConversation } from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";

export async function deleteConversationAction(id: string): Promise<ActionResult<null>> {
  const result = await runAction(() => deleteConversation(id).then(() => null), {
    fallback: "Percakapan gagal dihapus.",
    revalidate: ["/admin/chats"],
  });
  // The page of a deleted conversation no longer exists.
  if (result.success) redirect("/admin/chats");
  return result;
}
