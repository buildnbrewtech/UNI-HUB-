# AGENTS.md

Follow these rules across the entire UniiHub repository:

- Simplest code that fully works; no duplicate or dead code.
- Never drop validation, security or error handling to shorten code.
- JavaScript only. Reuse existing components and services.
- Route > controller > service > model. Modules use core only.
- Validate input; check role and ownership on the server.
- No secrets in code. Ask before adding a library.
- Run tests and build, then report changed files and results.
