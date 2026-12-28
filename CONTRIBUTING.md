# Contributing

Thanks for helping. You don't have to write code: a source that was judged wrongly is the most useful thing you can send.

## Report a wrong result

[Open an issue](https://github.com/ShivaRajBadu/ai-citation-checker/issues/new/choose) with:

- the reference, copied as it stands in the report
- what the checker said, and what it should have said
- a link that shows the source exists, or that it doesn't

Don't attach a confidential report. If the layout is the problem, one page with other words in it is enough.

## Run it

You need Node.js 22.18 or newer.

```bash
npm install
npm run dev          # http://127.0.0.1:4330, reloads when you change something
npm test             # doesn't use the internet
npm run typecheck
npm run build
```

To see everything the checker thinks about one file:

```bash
npm run check -- examples/sample-report.pdf --all
```

## Where things are

- `lib/read/` turns a PDF or Word file into text, sources, tables and links
- `lib/check/` has one file for each kind of check, plus `visit.ts`, which refuses addresses inside a private network
- `lib/run.ts` runs every check on one report
- `lib/places.ts` finds where a result stands on its page, and `lib/draw.ts` draws the pages
- `lib/store.ts` keeps reports, decisions and shared links
- `app/` and `components/` are the screens
- `tests/pdf.ts` makes small PDF files, so a layout can be tested without a real report

## Before you open a pull request

- Add a test that fails without your change. For a source that was judged wrongly, that's one line in `tests/match.test.ts` or a few in `tests/check.test.ts`.
- Run `npm test` and `npm run typecheck`.
- Keep pull requests small. For something large, open an issue first so that nobody works for nothing.

## What it won't do

- Call something "Not found" because a catalogue was slow or a site blocked the visit. That's "Couldn't check". A real source that looks fake does more harm than a fake one that needs a look.
- Send the report, or parts of it, to an AI.
- Need an account to work.

## Good places to start

- Another catalogue, above all for books, reports and papers that aren't in English
- A results file for people who don't use the website, such as CSV
- A Docker image
- Notes that count from 1 again in every chapter

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). What you send is published under the [MIT license](LICENSE).
