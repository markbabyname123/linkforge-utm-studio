# LinkForge UTM Studio

Live: https://linkforge-utm-studio.pages.dev/

Owned by Daniel Vahab. Free, static, no sign-up, no API keys, no external calls. Everything runs in the browser.

## Features
- Single UTM builder: utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id; channel presets
  (Google Ads, Meta Ads, X / Twitter, LinkedIn, Email Newsletter, YouTube, Podcast / QR); naming hygiene
  (lowercase, `_` or `-` separator); keeps existing query parameters and `#fragments`; likely GA4 channel estimate.
- QR code studio: client-side SVG + PNG download (colors, error correction, quiet zone, size). No QR API.
- Bulk UTM matrix: destinations x sources x mediums x campaigns x variants, up to 5,000 links, RFC 4180 CSV export.
- URL inspector: decodes UTM tags on any link and flags naming problems.
- Saved campaign sheet (localStorage): search, label, copy, QR, delete row, clear all, full or filtered CSV export.
- SEO pages: `/utm-guide/`, `/ga4-channel-mapping/`, `/bulk-utm-builder/`, `sitemap.xml`, `robots.txt`,
  WebApplication + FAQPage JSON-LD.

## Layout
`site/` is the deployable static site. `site/assets/qrcode-generator.js` bundles qrcode-generator 2.0.4
(Kazuhiko Arase, MIT). All other code and copy are original to this project.

## Deploy
- `.github/workflows/check.yml` (this repo) runs on every push: JS syntax check, JSON-LD and sitemap validation.
- `markbabyname123/civic-sites` > `.github/workflows/linkforge-deploy.yml` (which holds the Cloudflare token)
  deploys `site/` from this repo's `main` branch to the Cloudflare Pages project `linkforge-utm-studio`
  daily at 8:05 AM ET, and on demand with "Run workflow". This repo holds no secrets.

Code: MIT (see LICENSE).
