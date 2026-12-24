import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DeleteConversationButton } from "@/components/admin/DeleteConversationButton";
import { ButtonLink } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { Markdown } from "@/components/chat/Markdown";
import { fetchConversation } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { isApiError } from "@/lib/api-client";
import { getI18n } from "@/lib/i18n/server";

import { deleteConversationAction } from "../actions";

export const generateMetadata = adminMetadata("/admin/chats");

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format } = await getI18n();
  const { id } = await params;
  const messages = await fetchConversation(id).catch((error) => {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ButtonLink href="/admin/chats" variant="ghost">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> {t("admin.chats.all")}
        </ButtonLink>
        <DeleteConversationButton id={id} deleteConversation={deleteConversationAction} />
      </div>
      <ol className="space-y-4">
        {messages.map((message) => (
          <li key={message.id}>
            <Card>
              <p className="text-xs text-muted-foreground">
                <time dateTime={message.createdAt}>{format.dateTime(message.createdAt)}</time> · {message.model}
              </p>
              <h2 className="mt-2 text-xs font-semibold text-muted-foreground">{t("admin.chats.visitor")}</h2>
              <p className="whitespace-pre-wrap break-words text-sm text-foreground">{message.userInput}</p>
              <h2 className="mt-4 text-xs font-semibold text-muted-foreground">{t("admin.chats.assistant")}</h2>
              <Markdown className="text-sm text-foreground" text={message.responseText} />
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}
