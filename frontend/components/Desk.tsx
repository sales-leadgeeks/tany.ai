import { clsx } from "clsx";

/** The question mark of Special Gothic. Font coordinates grow upwards. */
const QUESTION_MARK =
  "M145 217 144 243Q143 278 148 304Q152 329 166 357Q181 385 209 426Q225 449 234 466Q244 483 249 500Q254 517 254 536Q254 559 247 572Q240 585 230 591Q219 597 208 597Q186 597 174 584Q161 571 158 542Q154 514 158 467L13 470Q3 550 24 606Q44 662 92 692Q139 722 210 722Q271 722 316 702Q361 683 386 644Q410 605 410 546Q410 503 400 472Q389 442 370 415Q350 388 321 353Q302 330 291 313Q280 296 275 278Q270 259 268 233L267 217ZM136 0V137H281V0Z";

const SHADOW = { fill: "var(--paper-ink)", opacity: 0.16, transform: "translate(3 4)" } as const;
const PAPER = "var(--paper)";
const INK = "var(--paper-ink)";
const LINE = "var(--paper-line)";

type DeskProps = {
  /** "story" goes from loose to tidy while the page scrolls. The other two stand still. */
  pose?: "story" | "loose" | "tidy";
  className?: string;
};

/**
 * What a quote is made of: a folder, a price list, a calendar, an envelope, a note with a
 * question and a highlighter. Each is an element of its own, so that the browser can move
 * it without painting it again. Poses and motion are in globals.css.
 */
export function Desk({ pose = "story", className }: DeskProps) {
  return (
    <div aria-hidden="true" className={clsx("desk-room", className)}>
      <div className="desk" data-pose={pose}>
        <svg className="desk-back" viewBox="0 0 210 150">
          <path {...SHADOW} d="M0 10H74L86 24H210V150H0Z" />
          <path fill="var(--folder-back)" d="M0 10H74L86 24H210V150H0Z" />
        </svg>
        <svg className="desk-calendar" viewBox="0 0 80 86">
          <path {...SHADOW} d="M0 0H80V86H0Z" />
          <path fill={PAPER} d="M0 0H80V86H0Z" />
          <path fill={INK} d="M0 0H80V20H0Z" />
          <path fill={PAPER} d="M18 6h6v8h-6zM56 6h6v8h-6z" />
          <path fill="var(--pen)" d="M10 43h60v12H10z" />
          <path
            fill={LINE}
            d="M12 30h8v6h-8zM24 30h8v6h-8zM36 30h8v6h-8zM48 30h8v6h-8zM60 30h8v6h-8zM12 62h8v6h-8zM24 62h8v6h-8zM36 62h8v6h-8zM48 62h8v6h-8zM60 62h8v6h-8zM12 74h8v6h-8zM24 74h8v6h-8z"
          />
          <path fill={INK} d="M12 46h8v6h-8zM24 46h8v6h-8zM36 46h8v6h-8zM48 46h8v6h-8zM60 46h8v6h-8z" />
        </svg>
        <svg className="desk-envelope" viewBox="0 0 112 74">
          <path {...SHADOW} d="M0 0H112V74H0Z" />
          <path fill={PAPER} d="M0 0H112V74H0Z" />
          <path fill={LINE} d="M0 0H112L56 44Z" />
          <circle cx="56" cy="40" r="8" fill="var(--folder)" />
        </svg>
        <svg className="desk-sheet" viewBox="0 0 128 164">
          <path {...SHADOW} d="M0 0H108L128 20V164H0Z" />
          <path fill={PAPER} d="M0 0H108L128 20V164H0Z" />
          <path fill={LINE} d="M108 0L128 20H108Z" />
          <path fill={INK} d="M14 18h56v11H14z" />
          <path className="desk-stroke" fill="var(--pen)" d="M9 86h110v21H9z" />
          <path fill={LINE} d="M14 47h38v6H14zM14 70h28v6H14zM14 116h32v6H14zM14 139h40v6H14z" />
          <path fill={INK} d="M14 93h40v7H14zM74 46h40v8H74zM64 69h16v8H64zM72 92h30v8H72zM66 115h24v8H66zM62 138h12v8H62z" />
        </svg>
        <svg className="desk-front" viewBox="0 0 210 150">
          <path fill="var(--folder)" d="M0 58L210 48V150H0Z" />
          <path fill={PAPER} d="M18 108h70v26H18z" />
          <path fill={INK} d="M26 116h34v4H26z" />
          <path fill={LINE} d="M26 124h50v3H26z" />
        </svg>
        <svg className="desk-note" viewBox="0 0 64 64">
          <path {...SHADOW} d="M0 0H64V64H0Z" />
          <path fill={INK} d="M0 0H64V64H0Z" />
          <path fill={PAPER} transform="translate(18 55) scale(0.066 -0.066)" d={QUESTION_MARK} />
        </svg>
        <svg className="desk-pen" viewBox="0 0 150 24">
          <path {...SHADOW} d="M0 0H122L134 6V18L122 24H0Z" />
          <path fill="var(--pen)" d="M40 0H122L134 6V18L122 24H40Z" />
          <path fill={INK} d="M0 0H44V24H0ZM122 0L134 6V18L122 24Z" />
          <path fill="var(--pen)" d="M134 7L146 10V17H134Z" />
          <path fill={INK} opacity="0.18" d="M44 17H122V24H44Z" />
        </svg>
      </div>
    </div>
  );
}
