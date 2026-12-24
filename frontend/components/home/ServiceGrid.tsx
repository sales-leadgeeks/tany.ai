import { Code2, type LucideIcon, Palette, PenTool, Rocket, Sparkles } from "lucide-react";

import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeService } from "@/lib/knowledge";

import { Tags } from "./Tags";

const ICONS: LucideIcon[] = [Sparkles, Code2, Rocket, PenTool, Palette];

export async function ServiceGrid({ services }: { services: KnowledgeService[] }) {
  const { t, format } = await getI18n();
  return (
    <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {services.map((service, index) => {
        const Icon = ICONS[index % ICONS.length];
        return (
          <li key={service.id} className="reveal">
            <article
              data-pointer-effect="tilt"
              className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card/80 p-6 shadow-sm transition-colors hover:border-ring/60"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-link">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-semibold">{service.name}</h3>
              </div>
              {service.description ? (
                <p className="flex-1 text-sm leading-relaxed text-foreground/80">{service.description}</p>
              ) : null}
              <Tags
                items={[
                  service.durationLabel && t("site.duration", { duration: service.durationLabel }),
                  format.knowledgePriceRange(service.priceRange, service.currency),
                ]}
              />
            </article>
          </li>
        );
      })}
    </ul>
  );
}
