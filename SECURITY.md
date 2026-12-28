# Security

## Report a problem

Please don't open a public issue. Use [Report a vulnerability](https://github.com/ShivaRajBadu/ai-citation-checker/security/advisories/new) instead, which only the maintainer can read. Say what somebody could do with it and how to reproduce it.

Only the latest version gets fixes.

## What to know before you run it

- There's no sign-in. The program listens on `127.0.0.1` only. From any other address, `proxy.ts` lets people open shared results and nothing else. Don't put it on the internet without adding accounts.
- It opens the links in the reports you give it. `lib/check/visit.ts` refuses addresses inside a private network, also when a page redirects there or a name points there. A way around that is a security problem, so please report it.
- Reports are kept unencrypted in `data/`, readable only by the user who runs the program. Deleting a report in the app removes its file, its results and its shared link.
- A shared link opens the results of one report for anybody who has it. Turning it off in the app makes the old link stop working.
