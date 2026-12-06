# Hero-Log

**Catalog your comic collection, stop buying duplicates, and find what you're missing, with AI that understands comics.**

[**Live app →**](https://herologapp-b9f8cc091dd2.herokuapp.com) · [Portfolio](https://explosivedesigns.net/douglasangram) · [Design system (Figma)](https://www.figma.com/design/U6a6OWPsukX6kIF2gi1eJk/Hero-Log?node-id=0-1&t=FxBg1vyQqedOwKmJ-1) · [UX case study (Behance)](https://www.behance.net/gallery/125258243/Hero-Log) · [Search eval](api/evals/search/README.md)

Try it without an account: your guest collection is saved in this browser. Sign up to use it on any device, and your guest collection moves to your account.

<table>
  <tr>
    <td><a href="https://www.youtube.com/watch?v=9yco8SxGfII"><img src="https://img.youtube.com/vi/9yco8SxGfII/hqdefault.jpg" alt="Watch the Hero-Log demo, part 1" width="400"></a></td>
    <td><a href="https://www.youtube.com/watch?v=lETu4CB1gTk"><img src="https://img.youtube.com/vi/lETu4CB1gTk/hqdefault.jpg" alt="Watch the Hero-Log demo, part 2" width="400"></a></td>
  </tr>
  <tr>
    <td align="center">▶ Demo, part 1</td>
    <td align="center">▶ Demo, part 2</td>
  </tr>
</table>

[![Tests](https://github.com/dtangram/heroLog-heroku/actions/workflows/test.yml/badge.svg)](https://github.com/dtangram/heroLog-heroku/actions/workflows/test.yml)

---

## The problem

Collectors who own hundreds of comics can't remember every issue they have. At a convention, that means buying a second copy of something already on the shelf. Notebooks and spreadsheets are slow to keep up to date and hard to check on a phone. Existing catalog apps tend to offer more than a collector needs, so many go back to paper.

Hero-Log is built for long-time collectors (see the [project proposal](docs/ProjectProposal.md) for user profiles and competitor research). It makes three jobs fast:

1. **Add a comic in seconds.** Photograph the cover and AI fills in the title, issue, year and creators.
2. **Check before you buy.** Search your own collection by meaning, not just exact titles ("dark 90s Batman").
3. **Know what's next.** See the gaps in your runs and the issues a storyline still needs.

## Features

| | |
|---|---|
| **Cover scan** | Upload a cover photo; Claude reads it and fills in the form. Cover art comes from ComicVine when available. |
| **Semantic search ("My Collection")** | Each comic gets an AI-written description, turned into an embedding and stored in Postgres with pgvector. Searches match on meaning, ranked by similarity. |
| **All Comics / Find Missing** | Ask for a storyline ("Knightfall saga") and get its issues grouped as Main story, Tie-in and Related, with the ones you don't own marked. Results stream in as they arrive. |
| **Collection Insights** | Totals, top series, gaps in your runs and recommendations, also streamed. |
| **Buy, sell and trade** | Wish list, sale listings and messaging between collectors, by subscription tier. |
| **Guest mode** | Build and search a collection without signing up. It's saved in that browser only; signing up moves it to your account so it works on any device. |
| **Search Quality page (admin)** | Eval results and live search metrics: latency, cache hit rate, tokens and cost per model and prompt version. |

## Architecture

```mermaid
flowchart LR
  U[React + TypeScript SPA<br/>Redux Toolkit] -->|REST + SSE streams| A[Express API<br/>TypeScript]
  A --> P[(Postgres<br/>Sequelize)]
  A --> V[(Postgres + pgvector<br/>comic embeddings)]
  A --> C[Claude<br/>cover scan · descriptions · search · insights]
  A --> O[OpenAI<br/>text-embedding-3-small]
  A --> CV[ComicVine<br/>cover art]
  A --> S3[AWS S3<br/>uploads]
  A --> M[SendGrid<br/>email]
```

One Heroku app serves both: the React build is copied into the API's `dist` and served by Express.

### How semantic search works

1. When a comic is added, Claude writes a 2–3 sentence description of its tone, era and themes.
2. OpenAI turns the description into a 1,536-dimension embedding, stored in pgvector.
3. A search is embedded the same way and ranked by cosine distance (`embedding <=> query`). Results are labeled Best, Strong or Good match by similarity.
4. Enrichment runs as a background job with progress and cancel endpoints, and keeps embeddings in step when a comic is edited or deleted.

### How storyline search works

Claude returns a structured list of issues in three groups. The answer is validated with Zod, cached by query, model and prompt version, and streamed to the browser with server-sent events. Every call records model, prompt version, latency, tokens, result count and outcome, which feed the Search Quality page.

## Measuring AI quality

Prompt and model changes are scored against test searches with known answers ([details](api/evals/search/README.md)). Each run is saved in `api/evals/search/results/` and compared with the previous one.

**Latest run: `claude-haiku-5-5`, prompt v2, 6 cases × 3 runs**

| Measure | Result |
|---|---|
| Recall (expected issues returned) | 84% |
| Grouping accuracy | 90% |
| Same group across runs | 84% |
| Made-up or wrong-storyline issues | 0 |
| Unusable replies | 1 of 18 |
| Failed requests | 0 |

**Live traffic, last 30 days** (from the Search Quality page)

| Searches | Served from cache | Median time | p95 time | Tokens per answer | Errors | Cost |
|---|---|---|---|---|---|---|
| 13 | 54% | 26.3 s | 32.2 s | 6,243 | 0 | $0.02 |

![Search Quality page: eval results and live search metrics](docs/search-quality.png)

Uncached storyline searches are slow (about 26 s), which is why results stream in and repeat searches come from the cache. Next steps are in the roadmap below.

## Engineering practices

- **TypeScript** across the frontend and API, with **Zod** checking AI replies and request bodies.
- **72 test files** (Jest, React Testing Library, ts-jest), including route, middleware, service, eval-scoring and accessibility tests. **GitHub Actions** runs the API tests against a real Postgres service and the frontend tests on every push and pull request.
- **End-to-end tests (Playwright)** in desktop Chrome and iPhone Safari (WebKit) cover the flows a visitor actually uses: the duplicate warning, cover upload and scan (including the 1MB and file-type limits), streamed storyline search, and a guest who signs up keeping their collection. They run against the real API and a fresh Postgres database; the AI and S3 calls are mocked in the browser, so runs are fast, free and repeatable.
- **Security:** JWT auth with Google sign-in, ownership middleware on every per-user route, admin-only routes, Helmet and rate limiting.
- **Cost control:** search caching keyed on prompt version and model, per-call token tracking, and a smaller model (Haiku) for the high-volume features.

## Run it locally

Requirements: Node 18+, Postgres 14+ with the `pgvector` extension.

```bash
git clone https://github.com/dtangram/heroLog-heroku.git
cd heroLog-heroku
npm run install:all
cp api/.env.example api/.env       # then fill in the keys below
npm run migrate && npm run seed
npm run dev                     # API on :5000, React on :3000
```

| Variable | Used for |
|---|---|
| `DATABASE_URL` | Main Postgres database |
| `STACKHERO_POSTGRESQL_HOST`, `_PORT`, `_ADMIN_PASSWORD` | pgvector database |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `GOOGLE_CLIENT_ID` | Sign-in |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | AI features |
| `COMIC_VINE_API_KEY` | Cover art |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | Uploads |
| `SENDGRID_API_KEY`, `FROM_EMAIL` | Password-reset email |
| `ADMIN_USER_IDS` | Who can see Search Quality |
| `CORS_ORIGINS`, `FRONTEND_URL` | Allowed origins and links in email |

```bash
npm test --prefix api            # API tests
npm run test:ci --prefix reactjs # frontend tests
npm run eval:search --prefix api # search eval (uses API tokens)
```

End-to-end tests need an empty Postgres database of their own. Playwright runs the migrations and starts the API and React app for you:

```bash
createdb herolog_e2e
(cd e2e && npm ci && npx playwright install chromium webkit)
E2E_DATABASE_URL=postgres://postgres@localhost:5432/herolog_e2e npm run test:e2e
npm run report --prefix e2e      # HTML report with traces and video of any failure
```

## Repository layout

```
api/            Express + TypeScript API
  app/routes/       endpoints (search, aiScanner, collectionInsights, …)
  app/services/     search cache, metrics, evals, insights, covers
  app/middleware/   auth, ownership, admin
  evals/search/     eval cases, runner and saved results
  db/               Sequelize migrations and seeders
reactjs/        React + TypeScript frontend
e2e/            Playwright end-to-end tests
docs/           proposal, style tile, user profiles
```

## Decisions and tradeoffs

- **pgvector instead of a separate vector database.** Collections are small, and keeping embeddings in Postgres avoids another service to run and pay for.
- **AI-written descriptions before embedding.** A title and issue number say little about tone or era. A short description gives the embedding something to match "dark 90s Batman" against.
- **Generated lists for storylines, embeddings for your own collection.** Storyline questions need knowledge beyond the user's data; your-collection questions should only return what you own.
- **Eval before shipping prompt changes.** Prompt version is part of the cache key and the metrics, so a change can be compared on quality, speed and cost.

## Roadmap

- Grow the eval set to 30+ cases, including typos, made-up issues and non-storyline searches, and add recall@k / MRR for My Collection search.
- Check AI-listed issues and creator credits against ComicVine, and label AI-written text in the interface.
- Hybrid keyword + vector search so exact queries like "Batman #497" rank first.
- Bring storyline search time down (smaller structured answers, precomputed popular storylines).
- Move enrichment to a smaller current model with the Batch API.

## Design

The [design system is in Figma](https://www.figma.com/design/U6a6OWPsukX6kIF2gi1eJk/Hero-Log?node-id=0-1&t=FxBg1vyQqedOwKmJ-1):

- **Foundations:** color, type, spacing, radius and shadow tokens as Figma variables, with each variable's CSS name (`var(--surface-card)`) attached.
- **Contrast audit:** every text and background pair checked against WCAG 2.2, including the white-on-green failure found and fixed in the app.
- **Components:** Button, Badge, Result Card, Stat Tile and 5 more, with variants and auto layout.
- **Mobile screens:** the live app at phone size, including the duplicate check.

The original UX case study (research, personas, wireframes and the 2021 style tile) is on [Behance](https://www.behance.net/gallery/125258243/Hero-Log). More of my design work: [behance.net/exdesigner](https://www.behance.net/exdesigner).

## Author

**Douglas Angram** · Full-stack developer and UX designer

[LinkedIn](https://www.linkedin.com/in/dtdesignerdev/) · [Portfolio](https://explosivedesigns.net/douglasangram/)