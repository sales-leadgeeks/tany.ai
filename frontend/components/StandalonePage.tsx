import type { ReactNode } from "react";

import { Wordmark } from "./Wordmark";

type StandalonePageProps = { title: string; description: string; actions: ReactNode };

/** Pages that stand on their own: not found, forbidden and errors. All of it is the asker's side. */
export function StandalonePage({ title, description, actions }: StandalonePageProps) {
  return (
    <main className="flex min-h-dvh flex-col bg-ask px-5 pt-5 pb-10 sm:px-8 lg:px-14 lg:pb-14">
      <Wordmark className="q-4 mb-auto pb-10" />
      <h1 className="q-1 max-w-[9em]">{title}</h1>
      <p className="mt-5 max-w-[34em] text-lead">{description}</p>
      <div className="mt-8 flex flex-wrap gap-3">{actions}</div>
    </main>
  );
}
