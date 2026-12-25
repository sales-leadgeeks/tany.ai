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
    <div className="card px-4 pt-5 pb-1 sm:px-7 lg:-mx-7">
      <div aria-hidden="true" className={clsx("pb-2 text-fine text-ink-2", COLUMNS)}>
        <span className="col-start-2 hidden @2xl:block">{t("site.services.duration")}</span>
        {scale ? (
          <span className="relative block h-5">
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
          <span className="hidden @2xl:block">{t("site.services.price")}</span>
        )}
      </div>
      <ul>
        {services.map((service, index) => {
          const span = scale?.spans[index];
          return (
            <li
              key={service.id}
              id={lineAnchor({ kind: "service", id: service.id })}
              className={clsx("space-y-2 border-t border-rule pt-5 pb-3 @2xl:space-y-0 @2xl:py-5", COLUMNS)}
            >
              <div className="space-y-1">
                <h3 className="q-4">
                  <span className="mark mark-target">{service.name}</span>
                </h3>
                {service.description ? <p className="max-w-[34em] text-small text-ink-2">{service.description}</p> : null}
              </div>
              <p className="text-small @2xl:pt-0.5 @2xl:text-text">
                {service.durationLabel ? (
                  <>
                    <span className="text-ink-2 @2xl:sr-only">{t("site.services.duration")} </span>
                    {service.durationLabel}
                  </>
                ) : null}
              </p>
              <div data-price="" className="@2xl:row-span-2 @2xl:pt-0.5">
                <p className="font-semibold">{format.knowledgePriceRange(service.priceRange, service.currency)}</p>
                {span ? (
                  <div aria-hidden="true" className="relative mt-2 h-2">
                    {/* Beside the axis the bar speaks for itself; on a phone the axis scrolls away. */}
                    <span className="absolute inset-x-0 top-1/2 h-px bg-rule @2xl:hidden" />
                    <span className="absolute inset-y-0 min-w-1" style={{ left: percent(span.from), width: percent(span.to - span.from) }}>
                      <span className="price-band absolute -inset-x-1 -inset-y-1 rounded-mark" />
                      <span className="absolute inset-0 rounded-mark bg-ink" />
                    </span>
                  </div>
                ) : null}
              </div>
              <AskAbout
                question={t("site.intro.askAbout", { name: service.name })}
                className="inline-flex min-h-11 items-center text-small font-semibold underline decoration-control underline-offset-4 hover:decoration-ink @2xl:col-start-1 @2xl:row-start-2 @2xl:min-h-8 @2xl:justify-self-start"
              >
                {t("site.services.ask")}
                <span className="sr-only">: {service.name}</span>
              </AskAbout>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
