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
    <div className="pointer-events-none absolute -inset-x-1 top-[72dvh] bottom-0 z-20 flex flex-col justify-end lg:hidden">
      <a href="#question" className="pointer-events-auto sticky bottom-3 block rounded-[99px]">
        <span className="ls-card flex items-center justify-between gap-3 rounded-[99px] p-1.5 pl-5">
          <span className="truncate text-ink-2">{t("chat.input.placeholder")}</span>
          <span className={buttonClass({ variant: "gloss" })}>{t("chat.input.send")}</span>
        </span>
      </a>
    </div>
  );
}
