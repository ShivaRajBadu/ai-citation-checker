# AI Citation Checker: find fake citations before your report goes out

[![Tests](https://github.com/ShivaRajBadu/ai-citation-checker/actions/workflows/test.yml/badge.svg)](https://github.com/ShivaRajBadu/ai-citation-checker/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1b7a4b.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/ShivaRajBadu/ai-citation-checker?color=10151c)](https://github.com/ShivaRajBadu/ai-citation-checker/releases)

AI Citation Checker is a free, open-source citation checker and reference checker for PDF and Word reports. It finds citations that don't exist, dead links, quotes that were changed, totals that don't add up, and marks that ChatGPT left in the text. Each one gets a flag on the page where it stands, with the evidence beside it, and you decide what to do.

It runs on your own computer. Your report isn't uploaded anywhere, and no AI is used to check it.

![A page of the sample report. A made-up source is marked in red, and beside it the checker says that its DOI was never registered](docs/fake-citation-found.png)

[Try it](#try-it) · [What it finds](#what-it-finds) · [How well it works](#how-well-it-works) · [What leaves your computer](#what-leaves-your-computer) · [Questions](#questions) · [Contributing](#contributing)

## Why it exists

AI tools write references that look right and lead nowhere. People call them fake references or hallucinated citations, and they have made it into reports that everybody read:

- In May 2025, a US government report on children's health [cited studies that don't exist](https://www.notus.org/health-science/make-america-healthy-again-report-citation-errors).
- In October 2025, Deloitte [agreed to refund part of its fee](https://apnews.com/article/australia-ai-errors-deloitte-ab54858680ffc4ae6555b31c8fb987f3) for a report to the Australian government that referred to research papers nobody had written.

The first of these has 522 notes. Nobody wants to look up 522 sources by hand, so this does the looking up and leaves you the ones that need a person.

## Try it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
git clone https://github.com/ShivaRajBadu/ai-citation-checker.git
cd ai-citation-checker
npm install
npm run build
npm start
```

Open http://127.0.0.1:4330 and choose "See what the checker finds". That checks [`examples/sample-report.pdf`](examples/sample-report.pdf), which has four mistakes on purpose, and takes about 20 seconds. Then drop in a report of your own. A long one takes a few minutes.

You can also check a file from the terminal:

```bash
npm run check -- examples/sample-report.pdf        # add --all to list what was confirmed too
```

## What it finds

Every page of the report is laid out with its flags, so you see at once where the trouble is:

![All 73 pages of a public report side by side. Red and yellow flags stick out where a source wasn't found or needs a look](docs/whole-report.png)

| It checks | It warns you when |
| --- | --- |
| Sources: articles, books, reports and web pages | no catalogue knows the title, the DOI was never registered, or the title belongs to other authors or another year |
| Links | the page is gone or the link now leads somewhere else. It also asks the Internet Archive for a copy |
| Quotes | the words aren't in the source. It shows the closest passage next to them |
| Totals in tables | the figures above don't add up |
| Leftovers of AI tools | marks such as `oaicite`, `turn0search1` or `utm_source=chatgpt.com` are still in the text |

For a changed quote, you see what the source really says:

![The report quotes "there may never exist valid reasons". The source says "there may exist valid reasons"](docs/changed-quote.png)

It reads reference lists, footnotes and endnotes in the common styles, such as APA, MLA, Chicago, Vancouver and legal footnotes with "Ibid." and "above n 41". The same source in ten footnotes is checked once.

Every item gets one of four results:

| Result | Meaning |
| --- | --- |
| Not found | The title isn't in the catalogues and its link doesn't show it, or a quote's words were changed |
| Needs a look | Something is there, but it doesn't fit: other authors, another year, a wrong DOI, a dead link, a wrong sum, a quote that isn't on the page |
| Couldn't check | Laws, unpublished papers, sites that block programs, catalogues that didn't answer, and notes with nothing to look up |
| Confirmed | Found with the same title, author and year, or the exact words are on the page |

You can mark each one as fine or as something to fix, add a note, and check the corrected report again. PDF pages are shown as they are. A Word file has no fixed pages, so its text is laid out in parts.

## How well it works

It was tried on two public reports that were corrected after they came out. The corrected editions show which sources their authors took out. These numbers are for articles and books:

| | US children's health report, May 2025 | Deloitte report for the Australian government, July 2025 |
| --- | --- | --- |
| Taken out by the authors | 9 | 14 |
| Of those, flagged by the checker | 8 | 12 |
| Still in the corrected edition | 278 | 15 |
| Of those, confirmed | 263 | 14 |
| Of those, wrongly called "Not found" | 0 | 0 |

The three that it didn't flag are real works.

Read these numbers with some care:

- The first run on the health report, before anything was adjusted to it, flagged the same 8 and wrongly called 3 real works "Not found". The causes were fixed. The Deloitte report was used while building, so its numbers say less.
- It's much weaker on web pages, laws and government papers. In the health report, 56 of 486 items came back as "Couldn't check", and three web pages that the authors kept were called "Not found" because their links are dead or incomplete.
- Some reports can barely be checked. In one about school meals, 46 of 58 items couldn't be, mostly because the websites block programs.
- Finding the notes was also tried on ten other public reports. The first version missed notes or sources in seven of them. The causes were fixed, and now no note number is skipped in any of the ten. A layout it has never seen can still trip it. When every chapter counts its notes from 1 again, a missing one can go unnoticed.

## What leaves your computer

The file stays with you. To check it, the program:

- looks up the titles in its source list in [PubMed](https://pubmed.ncbi.nlm.nih.gov), [OpenAlex](https://openalex.org), [Crossref](https://www.crossref.org) and [Open Library](https://openlibrary.org)
- opens the links in it, and asks the [Internet Archive](https://archive.org) about those that don't work

Nothing in the report is sent to an AI. The usage data that Next.js collects by default is turned off.

Everything is kept in `data/`: the files, pictures of their pages, the results and a week's worth of answers from catalogues and websites. Deleting a report removes its file, its pictures, its results and its shared link.

## Settings

All of them are optional. Copy `.env.example` to `.env.local` and fill in what you need. The first one matters most.

| Name | What it does |
| --- | --- |
| `OPENALEX_API_KEY` | A [free key](https://openalex.org/settings/api) raises the limit from 100 searches a day to 1,000. Two long reports can use that up. After that, titles that only OpenAlex could know are marked "Needs a look" instead of "Not found" |
| `CONTACT_EMAIL` | Sent to Crossref, which then allows three searches at once instead of one |
| `SITE_URL` | The public address, used in shared links |
| `DATA_DIR` | Another place for `data/` |

There's no sign-in. The program only listens on your own computer, and from any other address it opens shared results and nothing else. Don't put it on the internet before you've added accounts.

## Questions

### How do I check if citations from ChatGPT are real?

Save the text as a PDF or Word file, together with its list of sources, and drop it in. The checker looks up every source and opens every link. It works the same way for Gemini, Claude, Copilot and people.

### Does "Not found" mean that a citation is fake?

No. It means that the source isn't where the report says it is, and isn't in the catalogues either. Old, rare and local works can be missing from all of them. Look for it yourself before you accuse anybody.

### Does it tell me whether AI wrote a text?

No. It finds the marks that AI tools leave behind when somebody copies text out of them. It doesn't guess who wrote what.

### Does it check whether a source supports the claim?

No. It checks that the source exists and that the quoted words are in it. You still have to read it.

### Is it a plagiarism checker?

No. A plagiarism checker looks for text that was copied. This looks for sources that don't exist and quotes that don't match.

### Which languages does it read?

It was built and tested on reports in English. Others may work, but expect it to miss more.

### Can my whole team use it?

Everybody can run their own copy. A shared server needs accounts first, and those don't exist yet.

## Contributing

The most useful thing you can send is a source that was judged wrongly. [Tell us about it](https://github.com/ShivaRajBadu/ai-citation-checker/issues/new/choose) with the reference as it stands in the report, and please leave out anything confidential.

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the tests and where things are. For security problems, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The fonts in `app/fonts`, Atkinson Hyperlegible Next and Source Serif 4, are under the [SIL Open Font License](app/fonts/OFL.txt).
