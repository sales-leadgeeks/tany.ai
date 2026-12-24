import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/** False on the server and until React has taken over the page, then true. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noSubscription, () => true, () => false);
}
