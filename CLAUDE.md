# Portfolio website

Parag Khalde's personal portfolio: https://pragueedevops.vercel.app/ (Vercel project `portfolio-website`; the old https://praguee.github.io/portfolio-website/ forwards here)
Audience: hiring managers and freelance clients.

## Stack

- Plain HTML, CSS and vanilla JS. No framework, no build step, no npm.
- Hosted on Vercel from the `praguee/portfolio-website` GitHub repo: `main` is production, other branches get preview links.
- `vercel.json` sets security headers, including a strict Content-Security-Policy. If you change the inline theme script in `index.html`, recompute its sha256 hash and update it in the CSP, or the script will be blocked.
- Visitors to the old `praguee.github.io` address are forwarded to Vercel by a check at the top of the inline theme script.
- `.vercelignore` keeps this file off the live site.
- Site URLs (canonical, og:url, og:image, JSON-LD) use `https://pragueedevops.vercel.app/`. Update all of them if the address changes.
- Files:
  - `index.html`: all content, meta/OG tags and JSON-LD.
  - `style.css`: design tokens at the top (dark default, light via `[data-theme="light"]`).
  - `script.js`: theme toggle, mobile menu, scroll reveals, count-ups, status-card nodes, copy email, IST clock.
  - `favicon.svg`.
  - `assets/`: `parag.webp`/`parag.jpg` (photo), `Parag_Khalde_Resume.pdf` (public copy, no phone number), `og-image.png` (1200×630 social preview).
  - `404.html` (Vercel serves it for missing pages; use absolute `/` paths in it), `robots.txt`, `sitemap.xml` (update `lastmod` on big changes), `favicon.ico`, `apple-touch-icon.png`.
- Fonts (Google Fonts): Inter Tight (UI and headings), Instrument Serif italic (accent words), JetBrains Mono (labels).
- Accent colour: lime `#c8f169` on dark, `#3a6b12` for text in light mode.

## Rules

- Email on the site (contact, JSON-LD, public résumé): **pragueedevops@gmail.com**, Parag's business and freelance address. Never the work email.
- Git author: `praguee <khaldeparag@gmail.com>`.
- **No confidential employer or client information.** Don't add internal incidents, inventory counts (tables, clusters, connectors, ingress rules, bindings), customer names or offboarding details, vulnerability details, or internal tool names. Only Parag's own outcome metrics are kept: 4.5 s failover, ~270k etcd writes/day, backup downtime from hours to ~2 min.
- Case studies stay anonymised ("a financial-market infrastructure client", "a food-tech company").
- Keep the tone professional: no "open to work" or "available for hire" badges.
- The résumé on the site is the public copy without the phone number: `~/personal/resume/Parag_Khalde_Resume_public.pdf`, copied to `assets/Parag_Khalde_Resume.pdf`. The full copy with the phone number is only for direct applications. When the résumé changes, rebuild both.

## Checking changes

- Colour tokens: dark values sit on `:root` so the page keeps its colours without JS. Avoid `color-mix()`, because iOS 15–16.1 drops it; add plain tokens per theme instead. Keep `--faint` at 4.5:1 or better on every surface.
- Never put `backdrop-filter`, `filter` or `transform` on `.nav` itself. That would make it the containing block for the fixed mobile menu. The glass effect lives on `.nav::before`.

- Respect `prefers-reduced-motion`. Keep the skip link, alt text and aria labels.
- Check dark, light and 390px mobile. Full-page headless screenshot:
  `google-chrome --headless=new --hide-scrollbars --force-dark-mode --window-size=1440,9000 --virtual-time-budget=8000 --screenshot=out.png file://$PWD/index.html`
  (Hash URLs like `#work` render blank in headless; use a tall window instead.)
