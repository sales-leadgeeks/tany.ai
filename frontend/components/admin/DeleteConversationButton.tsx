"use client";

import { useState, useTransition } from "react";

import type { ActionResult } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";

import { Button } from "./ui/button";
import { useConfirm } from "./ui/confirm";
import { StatusMessage, type Status } from "./ui/status-message";

type DeleteConversationButtonProps = {
  id: string;
  deleteConversation: (id: string) => Promise<ActionResult<null>>;
};

export function DeleteConversationButton({ id, deleteConversation }: DeleteConversationButtonProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>(null);
  const [pending, startTransition] = useTransition();

  const { confirm, dialog } = useConfirm();

  const handleClick = async () => {
    const yes = await confirm({ title: t("admin.chats.confirmDelete"), description: t("common.cannotUndo"), action: t("common.delete"), danger: true });
    if (!yes) return;
    startTransition(async () => {
      const result = await deleteConversation(id);
      // On success the action redirects to the list.
      if (result && !result.success) setStatus({ type: "error", message: result.error });
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {dialog}
      <StatusMessage status={status} />
      <Button variant="danger" onClick={handleClick} pending={pending}>
        {pending ? t("admin.chats.deleting") : t("admin.chats.delete")}
      </Button>
    </div>
  );
}
