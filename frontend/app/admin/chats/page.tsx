import { ConversationsList } from "@/components/admin/ConversationsList";
import { fetchConversations } from "@/lib/admin-api";
import { adminMetadata } from "@/lib/admin-nav";
import { readListParams, type RawSearchParams } from "@/lib/list-params";

export const metadata = adminMetadata("/admin/chats");

export default async function ChatsPage({ searchParams }: { searchParams: RawSearchParams }) {
  const { q, page } = await readListParams(searchParams);
  return <ConversationsList conversations={await fetchConversations({ q, page })} />;
}
