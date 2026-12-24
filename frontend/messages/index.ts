import "server-only";

import type { Locale } from "@/lib/i18n/config";

import enAdmin from "./en/admin.json";
import enChat from "./en/chat.json";
import enCommon from "./en/common.json";
import enContent from "./en/content.json";
import enErrors from "./en/errors.json";
import enInsights from "./en/insights.json";
import enLogin from "./en/login.json";
import enSite from "./en/site.json";
import idAdmin from "./id/admin.json";
import idChat from "./id/chat.json";
import idCommon from "./id/common.json";
import idContent from "./id/content.json";
import idErrors from "./id/errors.json";
import idInsights from "./id/insights.json";
import idLogin from "./id/login.json";
import idSite from "./id/site.json";

const id = {
  admin: idAdmin,
  chat: idChat,
  common: idCommon,
  content: idContent,
  errors: idErrors,
  insights: idInsights,
  login: idLogin,
  site: idSite,
};

/** The Indonesian texts define which messages exist; the type check compares the others. */
export type Messages = typeof id;

const en: Messages = {
  admin: enAdmin,
  chat: enChat,
  common: enCommon,
  content: enContent,
  errors: enErrors,
  insights: enInsights,
  login: enLogin,
  site: enSite,
};

export const MESSAGES: Record<Locale, Messages> = { id, en };
