import { buttonClass } from "@/components/admin/ui/button";
import { getI18n } from "@/lib/i18n/server";

/**
 * On a phone the conversation is above the lists. This bar stays at the bottom while
 * they are in view, where the question field was before, and leads back to it. Its track
 * begins so far down that the bar appears when that field has left the screen.
 */
export async function AskBar() {
  const { t } = await getI18n();
  return (
    <div className="pointer-events-none absolute -inset-x-5 top-[72dvh] bottom-0 z-20 flex flex-col justify-end sm:-inset-x-8 lg:hidden">
      <a href="#question" className="pointer-events-auto sticky bottom-0 bg-ask px-5 py-3 -outline-offset-2 sm:px-8">
        <span className="flex items-center justify-between gap-3 rounded-card border border-ink bg-ask-field p-1.5 pl-4.5 [--control-radius:0.9375rem]">
          <span className="truncate text-ink-2">{t("chat.input.placeholder")}</span>
          <span className={buttonClass({ className: "min-w-18" })}>{t("chat.input.send")}</span>
        </span>
      </a>
    </div>
  );
}
