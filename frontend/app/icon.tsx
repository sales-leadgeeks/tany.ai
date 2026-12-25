import { ImageResponse } from "next/og";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

/** The question mark of Special Gothic on the asker's colour. An outline, so no font has to load. */
const QUESTION_MARK =
  "M145 217 144 243Q143 278 148 304Q152 329 166 357Q181 385 209 426Q225 449 234 466Q244 483 249 500Q254 517 254 536Q254 559 247 572Q240 585 230 591Q219 597 208 597Q186 597 174 584Q161 571 158 542Q154 514 158 467L13 470Q3 550 24 606Q44 662 92 692Q139 722 210 722Q271 722 316 702Q361 683 386 644Q410 605 410 546Q410 503 400 472Q389 442 370 415Q350 388 321 353Q302 330 291 313Q280 296 275 278Q270 259 268 233L267 217ZM136 0V137H281V0Z";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#f2bfc8" }}>
        {/* Font coordinates grow upwards. */}
        <svg width="30" height="52" viewBox="0 -722 420 722">
          <path d={QUESTION_MARK} transform="scale(1 -1)" fill="#191a1e" />
        </svg>
      </div>
    ),
    size,
  );
}
