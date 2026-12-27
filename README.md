# ProductSpin — 3D Product Configurator Studio

Spin, customise and **explode** real 3D products in your browser — no WebGL,
no libraries for the 3D. Every polygon is rotated, lit and painter-sorted by a
hand-written vanilla-JavaScript engine.

**Live:** https://siddhesh3586.github.io/productspin-3d-configurator/

## What you can do

- **3 products** — Aura One Headphones, Orbit Desk Lamp, Voyager Backpack —
  each modelled from primitives (torus arcs, cylinders, frustums, boxes).
- **Drag to spin** with inertia, pinch/scroll to zoom, auto-spin turntable
  with a tick-marked plinth and live angle readout.
- **Exploded view slider** — parts float apart along their assembly
  directions, like an engineering diagram.
- **Per-part colours** — 12 named shades plus any custom colour, with
  matte / gloss / metallic finishes that change the actual shading.
- **Hotspots** — numbered detail points that track the 3D surface and hide
  when they rotate to the back.
- **Live price ticket** — perforated receipt with finish, custom-shade,
  engraving, warranty and gift-wrap lines, no-cost EMI, and a build code
  hashed from your exact configuration.
- **Engraving** rendered as a plate on the product, designer presets,
  random builds, saved designs (localStorage), shareable links that encode
  the whole design, and PNG snapshot export.

Demo storefront: prices are illustrative, there is no real checkout.

## Tech

HTML + CSS + vanilla JS, GSAP for entrance motion only. Mobile-first,
accessible (focus rings, aria-pressed states, reduced-motion support).

Project #81 of 100 — built by [Siddhesh Mahadik](https://siddhesh3586.github.io/).
