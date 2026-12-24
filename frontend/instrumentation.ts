import type { Instrumentation } from "next";

import { logError } from "@/lib/log";
import { requestIdOf } from "@/lib/request-id";

/** Every error the server did not handle itself: pages, actions and Route Handlers. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  logError("request_failed", error, {
    request_id: requestIdOf(new Headers(request.headers as Record<string, string>)),
    method: request.method,
    // The route instead of the address, which can hold search terms.
    route: context.routePath,
    kind: context.routeType,
  });
};
