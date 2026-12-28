# NLM and NCBI in numbers

One static page of counts from the databases of the U.S. National Library of Medicine (NLM), its National Center for Biotechnology Information (NCBI), ClinicalTrials.gov and NIH RePORTER. The charts are SVG that `src/charts.js` draws. The page runs without other libraries.

The buttons at the top show part of the page. `?lens=bioinfo`, `?lens=stats` and `?lens=funding` in the address do the same.

## Commands

| Command | What it does |
| --- | --- |
| `npm run serve` | Serves the page at http://127.0.0.1:8080/ |
| `npm run lint` | Runs ESLint, Stylelint and html-validate, which also reject comments |
| `npm test` | Runs the linters, the unit tests, and Playwright tests at desktop and phone widths |
| `npm run snapshot` | Rebuilds `src/snapshot.js` from the public sources in about 35 minutes |
| `npm run snapshot -- types genbank` | Rebuilds only the named sections |

## Publishing

The `Publish site` workflow deploys to https://collide2954.github.io/nlm-stats/ after every push to `master` and after each weekly snapshot. The repository's Pages source must be set to GitHub Actions.

`.github/workflows/snapshot.yml` rebuilds the data every Sunday. When a source fails, its section keeps the last values, the run shows a warning, and the page shows the range of dates.

## Files

- `src/facts.js` has the timeline, projects, people, API limits and update schedules, each with a source URL.
- `src/queries.js` has every query behind the counts.
- `src/findings.js` writes the first sentence of each section from the data.
- `src/charts.js` draws the charts.
- `scripts/snapshot.mjs` pulls the data every week. `scripts/export.mjs` writes it to `snapshot.json`, which the page links as a download.
- `og.png` is the preview picture of a shared link.

## Reading the numbers

A PubMed count is a count of records, and some records are not papers. Counts based on MeSH move when indexing changes, and indexing has been automatic since April 2022. Citation counts come from PubMed's "Cited by" links, which PubMed calls incomplete. Dollars are award amounts in NIH RePORTER. They are not appropriations. A trial is an interventional study.
