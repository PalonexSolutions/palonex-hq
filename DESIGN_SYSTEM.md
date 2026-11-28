# Design system

Shared values live in `app/design-tokens.css`. Global layout, navigation, forms, cards and controls live in `app/globals.css`. The homepage composes these primitives with page-specific grids in `app/home.css`.

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | Deep navy `#090D19` | Cool white `#F6F8FE` |
| Secondary surface | `#0E1424` | `#EBEFFA` |
| Card surface | `#121A2C` | `#FFFFFF` |
| Text | `#F2F5FF` | `#151D34` |
| Secondary text | `#A7B3CD` | `#4C5975` |
| Accent | `#93AFFF` | `#264FC7` |
| Emphasis | Violet `#C0B0FF` | Violet `#47329D` |
| Borders | `#27334D` | `#CFD8EB` |

- Type uses the Inter/system sans stack, a fluid heading scale and readable line lengths. Use semantic headings in visual order.
- The shared shell maxes out at 1184 CSS pixels with fluid gutters from 16 to 32 pixels. Section spacing ranges from 48 to 82 pixels and grid gaps from 14 to 22 pixels.
- At 1060 pixels the header navigation moves beneath the brand and controls. At 920 pixels the ecosystem grid drops to two columns. At 760 pixels major content grids stack. At 550 pixels the contact link moves into public navigation, and at 430 pixels the links form a three-column grid.
- Use the 16-pixel surface radius and the 9-pixel control radius. The solid cobalt primary action has white text and a separate hover color. Use the shared focus token and preserve reduced-motion preferences.
- Keep atmospheric gradients to emphasis surfaces. Use plain surfaces, dividers and spacing for most layout.

## Official artwork

Preserve `public/brand/palonex-logo.png` (806 × 993) and `public/brand/palonex-name-slogan.png` (602 × 227) with their original proportions and embedded typography. The footer lockup retains its original dark plate and official tagline “Tools that think. Steps that work.” The homepage uses a separate optimized decorative WebP.

## Themes

Every new page and component supports both themes. The root layout applies the saved `palonex-theme` preference or the OS preference before paint, with dark as fallback. The toggle persists the explicit choice. CSS resolves semantic colors and native controls with `color-scheme` and `light-dark()`.
