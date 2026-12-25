import { clsx } from "clsx";

import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeService } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";
import { createPriceScale } from "@/lib/price-scale";

import { AskAbout } from "./AskAbout";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
const COLUMNS = "@2xl:grid @2xl:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,17rem)] @2xl:gap-x-6";

/** Every service on one price scale, so that they can be compared without reading. */
export async function PriceList({ services }: { services: KnowledgeService[] }) {
  const { t, format } = await getI18n();
  const scale = createPriceScale(services.map(({ priceRange }) => priceRange));
  return (
    <div>
      <div aria-hidden="true" className={clsx("hidden pb-2 text-fine text-ink-2", COLUMNS)}>
        <span className="col-start-2">{t("site.services.duration")}</span>
        {scale ? (
          <span className="relative h-5">
            {scale.ticks.map((tick) => (
              <span
                key={tick}
                className={clsx("absolute whitespace-nowrap", tick === scale.end ? "right-0" : tick > 0 && "-translate-x-1/2")}
                style={tick === scale.end ? undefined : { left: percent(tick / scale.end) }}
              >
                {format.compact(tick)}
              </span>
            ))}
          </span>
        ) : (
          <span>{t("site.services.price")}</span>
        )}
      </div>
      <ul className="border-b border-rule">
        {services.map((service, index) => {
          const span = scale?.spans[index];
          return (
            <li
              key={service.id}
              id={lineAnchor({ kind: "service", id: service.id })}
              className={clsx("space-y-3 border-t border-rule py-5 @2xl:space-y-0", COLUMNS)}
            >
              <div className="space-y-1">
                <h3 className="text-[1.125rem] leading-snug font-semibold">
                  <span className="mark mark-target">{service.name}</span>
                </h3>
                {service.description ? <p className="max-w-[34em] text-small text-ink-2">{service.description}</p> : null}
                <AskAbout
                  question={t("site.intro.askAbout", { name: service.name })}
                  className="inline-flex min-h-11 items-center text-small font-semibold underline decoration-control underline-offset-4 hover:decoration-ink @2xl:min-h-8"
                >
                  {t("site.services.ask")}
                  <span className="sr-only">: {service.name}</span>
                </AskAbout>
              </div>
              <p className="text-small @2xl:pt-0.5 @2xl:text-text">
                {service.durationLabel ? (
                  <>
                    <span className="text-ink-2 @2xl:sr-only">{t("site.services.duration")} </span>
                    {service.durationLabel}
                  </>
                ) : null}
              </p>
              <div className="@2xl:pt-0.5">
                <p className="font-semibold">{format.knowledgePriceRange(service.priceRange, service.currency)}</p>
                {span ? (
                  <div aria-hidden="true" className="relative mt-2 h-2">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-rule" />
                    <span
                      className="absolute inset-y-0 min-w-1 rounded-mark bg-ink"
                      style={{ left: percent(span.from), width: percent(span.to - span.from) }}
                    />
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
