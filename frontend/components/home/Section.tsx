import type { ReactNode } from "react";

type SectionProps = {
  id: string;
  eyebrow: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
};

export function Section({ id, eyebrow, title, description, children }: SectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-24 space-y-8">
      <div className="reveal space-y-3">
        <p className="text-sm font-semibold text-link">{eyebrow}</p>
        <h2 id={headingId} className="font-display text-3xl text-foreground">
          {title}
        </h2>
        <p className="max-w-2xl text-base text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}
