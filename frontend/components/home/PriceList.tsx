import type { CSSProperties } from "react";
import { clsx } from "clsx";
import { Tag } from "lucide-react";

import { buttonClass } from "@/components/admin/ui/button";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeService } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";
import { createPriceScale, type PriceScale, type PriceSpan } from "@/lib/price-scale";

import { AskAbout } from "./AskAbout";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
const COLUMNS = "@xl:grid @xl:grid-cols-[minmax(0,1fr)_5.5rem_13.25rem] @3xl:grid-cols-[minmax(0,1fr)_6rem_15rem] @xl:gap-x-6";

/**
 * Every service on one price scale. The one that the owner put first is large, the others
 * lie in the well below it. Without a common scale there are no tubes.
 */
export async function PriceList({ services }: { services: KnowledgeService[] }) {
  const { t, format } = await getI18n();
  const scale = createPriceScale(services.map(({ priceRange }) => priceRange));
  const [first, ...others] = services;
  const price = (service: KnowledgeService) => format.knowledgePriceRange(service.priceRange, service.currency);
  // "IDR 5.000.000 – 20.000.000": the currency is small beside the amounts.
  const [, currency, amounts] = /^(\D*)(.*)$/.exec(price(first)) ?? [];

  return (
    <div style={{ "--i": 1 } as CSSProperties} className="ls-card land p-2.5 sm:p-3">
      <div id={lineAnchor({ kind: "service", id: first.id })} className="space-y-6 px-3.5 pt-5 pb-6 sm:px-6 sm:pt-6 sm:pb-8">
        <div className="flex items-start gap-4 sm:gap-5">
          <span aria-hidden="true" className="ls-icon shrink-0">
            <Tag className="h-6 w-6" strokeWidth={2.25} />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 className="q-page">
              <span className="mark mark-target">{first.name}</span>
            </h3>
            {first.description ? <p className="max-w-[34em] text-ink-2">{first.description}</p> : null}
            {first.durationLabel ? (
              <p className="text-small @xl:hidden">
                <span className="text-ink-2">{t("site.services.duration")} </span>
                {first.durationLabel}
              </p>
            ) : null}
          </div>
          {first.durationLabel ? (
            <p className="hidden shrink-0 text-right @xl:block">
              <span className="block text-fine text-ink-2">{t("site.services.duration")}</span>
              <span className="q-4">{first.durationLabel}</span>
            </p>
          ) : null}
        </div>
        <div className="grid items-center gap-x-6 gap-y-4 @xl:grid-cols-[minmax(0,1fr)_auto]">
            <p className="ls-ink question text-[clamp(1.75rem,7.6cqw,2.125rem)] @sm:text-[clamp(2.125rem,7.2cqw,3.75rem)] leading-none">
              {amounts ? <span className="mr-[0.3em] text-[0.42em]">{currency.trim()}</span> : currency}
              <span data-count="">{amounts}</span>
            </p>
            <AskAbout question={t("site.intro.askAbout", { name: first.name })} className={buttonClass({ variant: "pill", className: "order-last mt-2 justify-self-start @xl:order-none @xl:mt-0" })}>
              {t("site.services.ask")}
              <span className="sr-only">: {first.name}</span>
            </AskAbout>
          {scale?.spans[0] ? (
            <div aria-hidden="true" className="space-y-1.5 @xl:col-span-2">
              <Tube span={scale.spans[0]} />
              <Ticks scale={scale} format={format.compact} />
            </div>
          ) : null}
        </div>
      </div>
      {others.length ? (
        <ul className="ls-well divide-y divide-rule px-3.5 sm:px-6">
          {others.map((service, index) => {
            const span = scale?.spans[index + 1];
            return (
              <li key={service.id} id={lineAnchor({ kind: "service", id: service.id })} className={clsx("space-y-2 pt-5 pb-3 @xl:space-y-0 @xl:py-5", COLUMNS)}>
                <div className="space-y-1">
                  <h3 className="q-4">
                    <span className="mark mark-target">{service.name}</span>
                  </h3>
                  {service.description ? <p className="max-w-[34em] text-small text-ink-2">{service.description}</p> : null}
                </div>
                <p className="text-small @xl:pt-0.5 @xl:text-text">
                  {service.durationLabel ? (
                    <>
                      <span className="text-ink-2 @xl:sr-only">{t("site.services.duration")} </span>
                      {service.durationLabel}
                    </>
                  ) : null}
                </p>
                <div className="space-y-2.5 @xl:row-span-2 @xl:pt-0.5">
                  <p className="font-semibold">{price(service)}</p>
                  {span ? <Tube span={span} /> : null}
                </div>
                <AskAbout
                  question={t("site.intro.askAbout", { name: service.name })}
                  className="inline-flex min-h-11 items-center text-small font-semibold underline decoration-control underline-offset-4 hover:decoration-ink @xl:col-start-1 @xl:row-start-2 @xl:min-h-8 @xl:justify-self-start"
                >
                  {t("site.services.ask")}
                  <span className="sr-only">: {service.name}</span>
                </AskAbout>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/** From the lowest to the highest price on the common scale. The marker fills it when an answer names the line. */
function Tube({ span }: { span: PriceSpan }) {
  const place = { marginLeft: percent(span.from), width: percent(span.to - span.from) };
  return (
    <div aria-hidden="true" className="ls-tube grid">
      <i className="min-w-2.5 [grid-area:1/1]" style={place} />
      <b className="price-band min-w-2.5 [grid-area:1/1]" style={place} />
    </div>
  );
}

function Ticks({ scale, format }: { scale: PriceScale; format: (value: number) => string }) {
  return (
    <div className="relative h-5 text-fine text-ink-2">
      {scale.ticks.map((tick) => (
        <span
          key={tick}
          className={clsx("absolute whitespace-nowrap", tick === scale.end ? "right-0" : tick > 0 && "-translate-x-1/2")}
          style={tick === scale.end ? undefined : { left: percent(tick / scale.end) }}
        >
          {format(tick)}
        </span>
      ))}
    </div>
  );
}
