# Search eval and cost report

All Comics and Find Missing ask Claude for a list of comics in three groups (Main story, Tie-in, Related). This folder measures how well that works and what it costs.

## Score a prompt or model change

```bash
cd api
npm run eval:search                    # every case, 3 runs each
npm run eval:search -- --runs 5        # more runs for a steadier stability score
npm run eval:search -- --case knightfall
```

The eval asks Claude directly, never the saved lists, so it uses tokens. It is not part of `npm test`. It needs `ANTHROPIC_API_KEY` in `api/.env`.

Run it before and after changing `comicPrompt`, `SEARCH_MODEL` or `SEARCH_PROMPT_VERSION` in `app/routes/search.ts`. Each full run is saved in `results/` and compared with the previous one, for example:

```
Since 2026-11-30-...-v2-claude-haiku-5-5.json:
  recall: 80% → 100%
  grouping accuracy: 97% → 100%
  must-not-appear issues found: 3 → 0
```

Keep the results in git. They're the history of how search quality changed.

### What is measured

| Measure | Meaning |
|---|---|
| Recall | Share of `mustInclude` issues that came back |
| Grouping accuracy | Of those found that name a group, the share in that group |
| Same group every run | Of the comics every run returned, the share given the same group each time |
| List overlap | How alike the lists are between runs |
| Must-not-appear | `mustExclude` issues that showed up: made up, or from another storyline |
| Non-storyline grouped | For a search that isn't a storyline, comics labelled anything but Related |
| Unusable replies / failed requests | Answers with no usable list, and requests that failed |

## Add test searches

Edit `cases.json`. Each case:

```json
{
  "id": "knightfall",
  "query": "Knightfall",
  "storyline": true,
  "mustInclude": [{ "title": "Batman #497", "group": "Main story" }],
  "mustExclude": ["Infinity Gauntlet #7"],
  "notes": "Why these are the right answers"
}
```

- `group` is optional. Leave it out when only finding the issue matters.
- `mustExclude` is for issues that don't exist or belong elsewhere. Issue numbers past the end of a limited series are good ones.
- Take expectations from reading orders you trust, and say where in `notes`.

`npm test` checks that `cases.json` is valid.

## Cost and response time of real searches

Every All Comics and Find Missing search is recorded in the `SearchCalls` table (`app/services/searchMetrics.ts`) and logged as one `search_call` line. Records are kept for 90 days, and nothing about who searched is stored.

```bash
npm run report:search                  # last 30 days
npm run report:search -- --days 7
heroku run "cd api && npm run report:search"
```

The report shows each model and prompt version's searches, the share answered from a saved list, Claude's median and 95th-percentile time, tokens per answer, and problem replies. To include an estimated cost, set the model's prices per million tokens:

```
SEARCH_INPUT_USD_PER_MTOK=...
SEARCH_OUTPUT_USD_PER_MTOK=...
```