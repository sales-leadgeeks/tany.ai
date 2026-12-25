"use server";

import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { deleteConversation } from "@/lib/admin-api";
import { runAction } from "@/lib/server-action";

export async function deleteConversationAction(id: string): Promise<ActionResult<null>> {
  return runAction(() => deleteConversation(id).then(() => null), {
    fallback: "admin.chats.deleteFailed",
    revalidate: ["/admin/chats"],
    message: "admin.chats.deleted",
  });
}

/** For the page of the conversation, which no longer exists afterwards. */
export async function deleteOpenConversationAction(id: string): Promise<ActionResult<null>> {
  const result = await deleteConversationAction(id);
  if (result.success) redirect("/admin/chats");
  return result;
}
