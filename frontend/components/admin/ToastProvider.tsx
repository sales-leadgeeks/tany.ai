"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, X } from "lucide-react";
import { clsx } from "clsx";

import { useI18n } from "@/lib/i18n/client";

import { Button } from "./ui/button";
import { Notice } from "./ui/status-message";

type ToastInput = {
  type: "success" | "error";
  message: string;
  /** Shown after a click, for example the names of everything that was changed. */
  details?: string[];
};
type Toast = ToastInput & { id: number };
type Push = (toast: ToastInput) => void;

const ToastContext = createContext<Push | undefined>(undefined);

/** More than this would cover the page. */
const MAX_TOASTS = 3;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const push = useCallback<Push>((toast) => {
    const id = ++counter.current;
    setToasts((current) => [...current, { ...toast, id }].slice(-MAX_TOASTS));
  }, []);
  const remove = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4">
        <div role="status" aria-live="polite" className="contents">
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onEnd={() => remove(toast.id)} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

/**
 * The line at the bottom is the clock: when its animation ends, the message goes. So the
 * time stands still by itself while the pointer or the focus is here. A click keeps the
 * message open. Errors stay until they are closed. On another page neither has a meaning.
 */
function ToastCard({ toast: { type, message, details = [] }, onEnd }: { toast: Toast; onEnd: () => void }) {
  const { t } = useI18n();
  const [kept, setKept] = useState(type === "error");
  const [open, setOpen] = useState(false);
  const hasDetails = details.length > 0;

  const pathname = usePathname();
  const [cameFrom] = useState(pathname);
  useEffect(() => {
    if (kept && pathname !== cameFrom) onEnd();
  }, [cameFrom, kept, onEnd, pathname]);

  return (
    <div className="toast pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-control border border-ink bg-sheet shadow-float">
      <div className="flex items-start">
        <button
          type="button"
          aria-expanded={hasDetails ? open : undefined}
          title={kept ? undefined : t("admin.toast.keep")}
          onClick={() => {
            setKept(true);
            if (hasDetails) setOpen(!open);
          }}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 pl-4 text-left -outline-offset-2"
        >
          <Notice tone={type}>{message}</Notice>
          {hasDetails ? (
            <ChevronDown aria-hidden="true" className={clsx("h-4 w-4 shrink-0 transition-transform duration-(--t-ui) motion-reduce:transition-none", open && "rotate-180")} />
          ) : null}
        </button>
        <Button variant="quiet" size="sm" aria-label={t("admin.toast.close")} onClick={onEnd} className="m-1.5">
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      {hasDetails ? (
        <div className="fold" data-open={open || undefined}>
          <ul className="max-h-40 overflow-y-auto px-4 pb-3 text-small break-words text-ink-2">
            {details.map((detail, index) => (
              <li key={index}>{detail}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {kept ? null : <span aria-hidden="true" onAnimationEnd={onEnd} className="toast-clock absolute inset-x-0 bottom-0 h-0.5 origin-left bg-ok" />}
    </div>
  );
}

export function useToast(): Push {
  const push = useContext(ToastContext);
  if (!push) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return push;
}
