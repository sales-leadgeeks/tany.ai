"use client";

import type { ComponentProps } from "react";

import { useHydrated } from "@/lib/use-hydrated";

/**
 * A form whose submit handler runs in the browser. Until React has taken over the
 * page its fields are locked: anything typed earlier would be lost, and the
 * browser itself would send the values as part of the address.
 */
export function Form({ children, ...props }: ComponentProps<"form">) {
  const hydrated = useHydrated();
  return (
    <form method="post" noValidate {...props}>
      <fieldset disabled={!hydrated} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
