"use client";

import { useState, useTransition } from "react";

import type { ActionResult } from "@/lib/action-result";

import { Button } from "./ui/button";
import { StatusMessage, type Status } from "./ui/status-message";

type DeleteConversationButtonProps = {
  id: string;
  deleteConversation: (id: string) => Promise<ActionResult<null>>;
};

export function DeleteConversationButton({ id, deleteConversation }: DeleteConversationButtonProps) {
  const [status, setStatus] = useState<Status>(null);
  const [pending, startTransition] = useTransition();

  const handleClick = () => {
    if (!window.confirm("Hapus percakapan ini beserta semua pesannya?")) return;
    startTransition(async () => {
      const result = await deleteConversation(id);
      // On success the action redirects to the list.
      if (result && !result.success) setStatus({ type: "error", message: result.error });
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <StatusMessage status={status} />
      <Button variant="danger" onClick={handleClick} disabled={pending}>
        {pending ? "Menghapus…" : "Hapus percakapan"}
      </Button>
    </div>
  );
}
