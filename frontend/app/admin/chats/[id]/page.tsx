import Link from "next/link";
import { notFound } from "next/navigation";

import { DeleteConversationButton } from "@/components/admin/DeleteConversationButton";
import { Morph } from "@/components/admin/ui/morph";
import { Markdown } from "@/components/chat/Markdown";
import { fetchConversation, fetchProjects, fetchServices, fetchSkills } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-metadata";
import { isApiError } from "@/lib/api-client";
import { getI18n } from "@/lib/i18n/server";
import { createMarker, linesOf } from "@/lib/marks";

import { deleteOpenConversationAction } from "../actions";

export const generateMetadata = adminMetadata("/admin/chats");

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, format } = await getI18n();
  const { id } = await params;
  const [messages, services, projects, skills] = await Promise.all([
    fetchConversation(id).catch((error) => {
      if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    fetchServices(),
    fetchProjects(),
    fetchSkills(),
  ]);
  const mark = createMarker(linesOf({ services, projects, skills }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/chats" className="inline-flex min-h-11 items-center text-small font-semibold underline underline-offset-4">
          {t("admin.chats.all")}
        </Link>
        <DeleteConversationButton id={id} deleteConversation={deleteOpenConversationAction} />
      </div>
      {/* The two sides of the public page: what was asked, and what was said. */}
      <ol>
        {messages.map((message, index) => (
          <li key={message.id} className="lg:grid lg:grid-cols-[20rem_minmax(0,1fr)]">
            <div className="bg-ask p-5 lg:border-t lg:border-ask-rule">
              <h2 className="sr-only">{t("admin.chats.visitor")}</h2>
              <p className="q-4 whitespace-pre-wrap lg:sticky lg:top-5">
                {index === 0 ? (
                  <Morph name={`chat-${id}`} grows={false}>
                    <span className="inline-block">{message.userInput}</span>
                  </Morph>
                ) : (
                  message.userInput
                )}
              </p>
            </div>
            <div className="space-y-3 border-rule py-5 lg:border-t lg:pl-10">
              <h2 className="sr-only">{t("admin.chats.assistant")}</h2>
              <Markdown className="max-w-[62ch]" text={message.responseText} mark={mark} linkTo={({ kind }) => `/admin/${kind}s`} />
              <p className="text-fine text-ink-2">
                {message.model}, <time dateTime={message.createdAt}>{format.dateTime(message.createdAt)}</time>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
