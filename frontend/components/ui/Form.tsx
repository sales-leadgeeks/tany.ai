"use client";

import type { ComponentProps } from "react";
import { clsx } from "clsx";

import { useHydrated } from "@/lib/use-hydrated";

/**
 * A form whose submit handler runs in the browser. Until React has taken over the
 * page its fields are locked: anything typed earlier would be lost, and the
 * browser itself would send the values as part of the address.
 */
export function Form({ children, className, ...props }: ComponentProps<"form">) {
  const hydrated = useHydrated();
  return (
    <form method="post" noValidate {...props}>
      {/* The classes arrange the fields, so they belong to what contains them. */}
      <fieldset disabled={!hydrated} className={clsx("min-w-0", className)}>
        {children}
      </fieldset>
    </form>
  );
}
