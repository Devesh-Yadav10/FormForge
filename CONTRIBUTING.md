# Contributing to FormForge

Thanks for helping improve this project. For nontrivial changes, open an issue or discuss the proposed behavior before investing in a large implementation.

## Development and verification

- Use Node 24 and run `npm ci` from the repository root.
- Run `npm run lint`, `npm test`, `npm run coverage` and `npm run build`.
- For database changes, use a disposable PostgreSQL instance via `TEST_DATABASE_URL` and run integration tests.
- Cover rule evaluation, graph validation, version snapshots, authorization and idempotent submissions where relevant. Preserve browser-only demo behavior and rebuild it with `npm run build:demo` when affected.

## Pull requests

- Keep each pull request focused on an independent problem, and check for existing work first.
- Explain the problem, observable change, and how it was verified. Include a regression test when practical, and report any checks you could not run.
- If using AI tools, review the result personally, verify behavior, and describe material AI assistance accurately. Do not submit code you cannot explain or maintain.
- Do not commit credentials, generated files unrelated to the change, or private data.
- Respect existing licensing and third-party attribution. Check the repository's licensing status before copying or redistributing code.
