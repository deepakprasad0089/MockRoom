# MockRoom

MockRoom is an AI-powered mock interview app. Upload a resume, practice a live
interview, and review an AI-generated report with your transcript and feedback.



## Architecture

```text
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│   Candidate     │──────▶│ React Frontend  │──────▶│ Express Backend │
│                 │◀──────│ Resume,         │◀──────│ REST API +      │
└─────────────────┘       │ Interview,      │       │ WebSocket API   │
                          │ Report          │       └────────┬────────┘
                          └─────────────────┘                │
                                            ┌────────────────┴────────────┐
                                            ↕                             ↕
                                   ┌─────────────────┐          ┌─────────────────┐
                                   │   PostgreSQL    │          │  Google Gemini  │
                                   │ Interview data, │          │ Live interview │
                                   │ transcript,     │          │ + evaluation   │
                                   │ evaluation      │          └─────────────────┘
                                   └─────────────────┘
```

**How data flows**

1. The frontend uploads a PDF resume over REST. The backend extracts its text,
   stores it with a new interview in PostgreSQL, and returns the interview ID.
2. The frontend opens a WebSocket interview. The backend loads the resume from
   PostgreSQL and starts a live Gemini session.
3. During the interview, candidate audio and controls travel from the frontend
   through the backend to Gemini. Gemini's audio responses travel back through
   the backend to the frontend. The backend saves recognized candidate and
   interviewer transcript turns to PostgreSQL.
4. When the interview ends, the backend marks it complete. The frontend requests
   the report over REST. If evaluation is not yet available, the backend loads
   the saved transcript, requests an evaluation from Gemini, saves the score
   and feedback in PostgreSQL, and returns the evaluation.

   
The frontend is in [`apps/frontend`](./apps/frontend), and the backend is in
[`apps/backend`](./apps/backend). The backend uses PostgreSQL to store interview
data and Gemini for the live interview and evaluation.

## Demo

Add your screenshots to `docs/images/` and use the matching filenames below.

### Frontend

<!-- Replace this placeholder with a screenshot of the resume upload / landing screen. -->
![MockRoom frontend demo](docs/images/front_view.png)

### Inside an interview

<!-- Replace this placeholder with a screenshot of an active interview. -->
![MockRoom interview demo](docs/images/interview_room.png)

### Interview report

<!-- Replace this placeholder with a screenshot of the completed interview report. -->
![MockRoom report demo](docs/images/result.png)

## Getting started

Install dependencies from the repository root:

```bash
bun install
```

Configure the backend environment in `apps/backend/.env`:

```env
DATABASE_URL=your_postgresql_connection_string
GEMINI_API_KEY=your_gemini_api_key
```

Start the frontend and backend in separate terminals from their app directories.
Run the frontend from `apps/frontend`:

```bash
bun run dev
```

Run the backend from `apps/backend`:

```bash
bun run index.ts
```
