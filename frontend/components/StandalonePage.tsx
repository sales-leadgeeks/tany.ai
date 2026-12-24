import type { ReactNode } from "react";

type StandalonePageProps = {
  /** Status code shown above the title. */
  code?: string;
  title: string;
  description: string;
  actions: ReactNode;
};

/** Layout of pages that stand on their own: not found, forbidden and errors. */
export function StandalonePage({ code, title, description, actions }: StandalonePageProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-app px-6 py-16">
      <div className="w-full max-w-md space-y-6 text-center">
        {code ? <p className="text-sm font-semibold tracking-[0.3em] text-destructive">{code}</p> : null}
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">{actions}</div>
      </div>
    </main>
  );
}
