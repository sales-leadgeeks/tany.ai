/** The question mark of Special Gothic. Font coordinates grow upwards. */
const QUESTION_MARK =
  "M145 217 144 243Q143 278 148 304Q152 329 166 357Q181 385 209 426Q225 449 234 466Q244 483 249 500Q254 517 254 536Q254 559 247 572Q240 585 230 591Q219 597 208 597Q186 597 174 584Q161 571 158 542Q154 514 158 467L13 470Q3 550 24 606Q44 662 92 692Q139 722 210 722Q271 722 316 702Q361 683 386 644Q410 605 410 546Q410 503 400 472Q389 442 370 415Q350 388 321 353Q302 330 291 313Q280 296 275 278Q270 259 268 233L267 217ZM136 0V137H281V0Z";

type Stop = [offset: number, color: string, opacity?: number];

function Gradient({ id, stops, flat = false }: { id: string; stops: Stop[]; flat?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={flat ? 1 : 0} y2={flat ? 0 : 1}>
      {stops.map(([offset, color, opacity]) => (
        <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
      ))}
    </linearGradient>
  );
}

/**
 * The highlighter that marks what an answer is about. Light comes from above: every part has
 * a gloss on top and a darker underside. Its tip is at (8, 43) of 220 x 72.
 */
export function Marker() {
  return (
    <span aria-hidden="true" className="marker top-6 -right-3 z-10 w-34 lg:top-4 lg:-right-15 lg:w-49 short:top-4 short:-right-13 short:w-40">
      <span className="marker-shadow" />
      <svg className="marker-pen" viewBox="0 0 220 72">
        <defs>
          <Gradient id="pen-felt" stops={[[0, "#fff3a6"], [0.45, "#ffd52e"], [1, "#d97f0c"]]} />
          <Gradient id="pen-neck" stops={[[0, "#a4538f"], [0.22, "#6d2a5f"], [0.7, "#3a1234"], [1, "#210a1e"]]} />
          <Gradient id="pen-ring" stops={[[0, "#ffe3da"], [0.3, "#ff9bb0"], [0.72, "#e8557d"], [1, "#a32a58"]]} />
          <Gradient id="pen-body" stops={[[0, "#fffbd9"], [0.16, "#ffef8a"], [0.48, "#ffd42f"], [0.8, "#f6a11d"], [1, "#c9670f"]]} />
          <Gradient id="pen-cap" stops={[[0, "#ffd9e2"], [0.25, "#ff93ab"], [0.68, "#e4557f"], [1, "#94265a"]]} />
          <Gradient id="pen-label" stops={[[0, "#ffffff"], [0.6, "#fff4e2"], [1, "#f3cfae"]]} />
          <Gradient id="pen-gloss" flat stops={[[0, "#ffffff", 0.95], [0.6, "#ffffff", 0.6], [1, "#ffffff", 0.05]]} />
        </defs>
        <path fill="url(#pen-felt)" d="M8 43 19 31Q21 29 24 28.500L46 25V49L18 49.500Q10 49 8 43Z" />
        <path fill="#ffffff" opacity="0.7" d="M20 33.500 44 29V32L22 36Z" />
        <path fill="url(#pen-neck)" d="M42 24.500Q42 22 45 20.800L74 11V61L45 51.400Q42 50 42 47.600Z" />
        <path fill="#ffffff" opacity="0.4" d="M47 25 72 17V22L47 29.500Z" />
        <path fill="url(#pen-body)" d="M80 8H190Q198 8 198 16V56Q198 64 190 64H80Z" />
        <path fill="url(#pen-cap)" d="M184 8H192Q214 8 214 36T192 64H184Z" />
        <rect fill="url(#pen-ring)" x="71" y="6.500" width="13" height="59" rx="4" />
        <rect fill="url(#pen-label)" x="118" y="8" width="42" height="56" />
        <path fill="#6d2a5f" transform="translate(130.500 50) scale(0.041 -0.041)" d={QUESTION_MARK} />
        <rect fill="url(#pen-gloss)" x="90" y="13.500" width="104" height="9.500" rx="4.750" />
        <path fill="#ffffff" opacity="0.55" d="M196 15Q206 19 208 30Q203 22 194 20Z" />
        <rect fill="#ffffff" opacity="0.6" x="73.500" y="11" width="4" height="13" rx="2" />
        <path fill="#ffffff" opacity="0.32" d="M90 58.500H188Q198 58 204 51Q198 61.500 188 61.500H90Z" />
      </svg>
    </span>
  );
}
