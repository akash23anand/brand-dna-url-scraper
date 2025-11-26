# Brand DNA URL Scraper (standalone)

Drop in a URL, crawl the site, and generate a structured “Brand DNA” object (mission, tone, values, visual identity, etc.) without relying on the main AIREA dashboard. The app runs locally with its own API and Vite-powered UI—no left nav or extra chrome.

## Quick start

```bash
cd "Brand DNA URL Scraper"
cp .env.example .env   # add your OPENAI_API_KEY
npm install
npm run dev            # starts API on :4000 and UI on :5173
```

- API: `http://localhost:4000/brand-dna`
- UI: `http://localhost:5173` (Vite proxies `/brand-dna` to the local API)

### Scripts
- `npm run dev` – run API + client together
- `npm run dev:server` – API only (`server/index.ts`)
- `npm run dev:client` – UI only (Vite)
- `npm run build` – build client for production

## Environment
Copy `.env.example` to `.env` and set:

- `OPENAI_API_KEY` (required)
- `OPENAI_BRAND_DNA_MODEL` (optional, defaults to `gpt-4o-mini`)
- `PORT` (optional, defaults to `4000`)

## What’s inside
- `server/` – Express API with the website discovery engine (axios + cheerio), Brand DNA OpenAI analysis, in-memory repository, and `/brand-dna` routes for start/progress/results/update/delete.
- `client/` – Vite + React UI that mirrors the original Brand DNA page minus the nav/overview card. Includes URL input, live progress, editable results, color/font previews, history, and a “copy prompt” helper.

## Notes
- Storage is in-memory; restart clears results (history also cached in `localStorage` for the UI).
- Crawling is single-threaded and polite (500ms delay per page) and scoped to the target domain.
- If you need to point the UI at a different API host, set `VITE_API_BASE_URL` in `client/.env` or `.env` at the project root.
