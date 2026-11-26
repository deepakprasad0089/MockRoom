# Backend issues

## PDF parser runtime error

Importing the installed `pdf-parse` package raised `ReferenceError: DOMMatrix is not defined` from `pdfjs-dist`. The backend now imports the parser only when a PDF is uploaded, so this should not prevent the server from starting. PDF extraction still needs verification.

## Canvas native binding installation

Installing `@napi-rs/canvas` reported `ENOSPC` while extracting its Windows package. Importing it then reported that the native binding could not be found. This may prevent `pdf-parse` from processing uploaded PDFs. After freeing disk space, reinstall dependencies from the workspace root with `bun install`.

## Backend run scripts

The backend package does not define `dev` or `start` scripts. Run it from `apps/backend` with:

```powershell
bun run index.ts
```
