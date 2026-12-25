# Fonts for generated images

`app/card` draws the link preview with these files. Pages load Special Gothic through
`next/font` in `app/layout.tsx`.

Both are fixed cuts of `SpecialGothic[wdth,wght].ttf` from
[google/fonts](https://github.com/google/fonts/tree/main/ofl/specialgothic), made with
`fonttools varLib.instancer`: `question` is `wdth=75 wght=700`, `answer` is
`wdth=100 wght=400`. The licence is in `OFL.txt`.
