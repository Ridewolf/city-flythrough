---
'@ridewolf/city-flythrough': minor
---

Cache the parts of a frame that don't change. The static city is drawn once into
tiles and blitted, cars come from one glow sprite per colour instead of a `shadowBlur`
per car, and each cloud is a sprite instead of a radial gradient per blob. In Chrome on
an Apple M4 the GPU work per frame drops 12–23×, and the light theme at 1440×900 @2×
no longer drops a quarter of its frames. The picture is unchanged, except that the
centre-line dashes now scroll with the road instead of sliding along it with the camera.

The scene also stops drawing while its canvas is off screen or hidden. New options:
`cache` and `pauseWhenHidden` (both default `true`). New exports: `RasterCache`,
`defaultCanvasFactory`, `drawStaticLayer`, `snapView`; `renderFrame` takes an optional
cache as its fifth argument.
