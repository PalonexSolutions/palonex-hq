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

## Official artwork

| Source filename in the repository | Usage |
| --- | --- |
| `public/brand/palonex-logo.png` (806 × 993, transparent PNG) | Original gold logo-only asset in the header, homepage hero and browser icon. |
| `public/brand/palonex-name-slogan.png` (602 × 227, opaque artwork) | Original gold wordmark on its dark navy plate. The hero and footer use a CSS viewport around the wordmark above the slogan. The original PNG and its colours are unchanged. |

Both originals were introduced in commit `98168fd`. The separate Windows asset collection is outside this workspace. The repository filenames are the available source names.

## Themes

The root layout applies the saved `palonex-theme` preference or the OS preference before paint, with dark as fallback. The toggle persists the explicit choice. CSS resolves semantic colours and native controls with `color-scheme` and `light-dark()`.
