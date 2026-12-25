import type { ReactNode } from "react";

type PageSectionProps = { id: string; question: string; children: ReactNode };

/** One question that clients ask, and the owner's answer. */
export function PageSection({ id, question, children }: PageSectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="@container space-y-8 lg:space-y-10">
      <h2 id={headingId} className="q-1 max-w-[9.5em] short:q-2">
        {question}
      </h2>
      {children}
    </section>
  );
}
