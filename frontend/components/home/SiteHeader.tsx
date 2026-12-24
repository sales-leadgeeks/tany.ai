import Link from "next/link";

import { ButtonLink } from "@/components/admin/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";

export type SiteSection = { id: string; label: string };

export function SiteHeader({ name, sections }: { name: string; sections: SiteSection[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 lg:px-10">
        <Link
          href="/"
          className="min-w-0 truncate font-display text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name}
        </Link>
        <nav aria-label="Navigasi utama" className="hidden md:block">
          <SectionLinks sections={sections} className="flex gap-6 text-sm" />
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <ButtonLink href="#contact" size="sm">
            Hubungi
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}

export function SectionLinks({ sections, className }: { sections: SiteSection[]; className?: string }) {
  return (
    <ul className={className}>
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            className="font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {section.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
