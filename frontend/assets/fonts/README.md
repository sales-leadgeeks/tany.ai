# Fonts

## For generated images

`app/card` draws the link preview with the two `ttf` files. Pages load Special Gothic through
`next/font` in `app/layout.tsx`.

Both are fixed cuts of `SpecialGothic[wdth,wght].ttf` from
[google/fonts](https://github.com/google/fonts/tree/main/ofl/specialgothic), made with
`fonttools varLib.instancer`: `question` is `wdth=75 wght=700`, `answer` is
`wdth=100 wght=400`. The licence is
in `OFL.txt`.

## For one word

`dm-serif-display-italic.woff2` is loaded by `app/page.tsx` for the word in `.accent`. It has only
the letters A to Z and the apostrophe, cut from `DMSerifDisplay-Italic.ttf` of
[google/fonts](https://github.com/google/fonts/tree/main/ofl/dmserifdisplay) with `pyftsubset`.
A word with other letters falls back to a serif of the system, so cut the file again before
using one. The licence is in `OFL-dm-serif-display.txt`.
