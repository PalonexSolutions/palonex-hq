# Design system

The shared tokens in `app/design-tokens.css` retain the approved black, dark navy, warm ivory and champagne-gold palette. Global layout, navigation, forms and controls live in `app/globals.css`. The homepage composes these primitives in `app/home.css`.

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | Matte black `#080808` | Warm ivory `#F3EFE5` |
| Secondary surface | Charcoal `#141414` | Warm beige `#EBE5D7` |
| Card surface | `#1B1A17` | `#FAF7EF` |
| Text | Warm ivory `#F3EFE5` | Charcoal `#24211C` |
| Secondary text | `#AAA69B` | `#61584B` |
| Accent | Champagne `#C6AD72` | Bronze `#705326` |
| Emphasis | Metallic highlight `#E8D5A0` | Deep bronze `#644820` |
| Borders | `#383127` | `#C9BB9F` |

- Use antique gold `#947641` for fine accents and the existing champagne treatment for primary actions. Use the theme-specific focus colour and preserve reduced-motion preferences.
- Type uses the Inter/system sans stack and a fluid heading scale. The shared shell maxes out at 1184 CSS pixels, with fluid gutters from 16 to 32 pixels and section spacing from 48 to 82 pixels.
- At 1060 pixels the header navigation moves beneath the logo and account controls. At 760 pixels the hero stacks. At 550 pixels the contact link moves into public navigation, and at 430 pixels the links form a three-column grid.

## Contact and platform introductions

Contact pairs the shared enquiry card with category guidance. InternHub and Connect use `PlatformIntro` for the same heading, planned status, topic list and contact action. The content grids stack below 760 CSS pixels and use the existing theme and focus tokens.

## Official artwork

Both originals in `public/brand/` are sRGB PNGs with 96 DPI metadata. The intrinsic pixel dimensions govern responsive sizing.

| Asset | Inspection | Placement |
| --- | --- | --- |
| `public/brand/palonex-logo.png` | 806 × 993. Partial and fully transparent pixels surround the metallic gold monogram. | Header monogram, homepage hero and browser icon. |
| `public/brand/palonex-name-slogan.png` | 602 × 227. Fully opaque pixels. Gold wordmark and handwritten slogan sit on a dark navy background. | Hero and footer wordmark. The shared CSS window shows source coordinates x=78–524 and y=29–111, which excludes the slogan while keeping the original wordmark intact. |

The repository contains these two originals from commit `98168fd`. The full lockup is available for placements that explicitly need the slogan. Load the header and hero artwork eagerly, and lazy-load the footer wordmark. Keep CSS height proportional and serve the original files. The dark navy backing supports the gold artwork in both themes.

## Themes

The root layout applies the saved `palonex-theme` preference or the OS preference before paint, with dark as fallback. The toggle persists the explicit choice. CSS resolves semantic colours and native controls with `color-scheme` and `light-dark()`.
