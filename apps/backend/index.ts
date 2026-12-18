import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import { Pool } from "pg";
import { z } from "zod";
import {
  connectGemini,
  evaluateInterview,
  type InterviewEvaluation,
} from "./src/services/gemini.ts";
import {
  flushLangSmith,
  recordCompletedInterviewTurn,
  recordLiveSessionStart,
  recordResumePrepared,
} from "./src/services/langsmith.ts";

const savedEvaluationSchema = z.object({
  score: z.number().int().min(0).max(10),
  summary: z.string(),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  insufficientEvidence: z.boolean(),
});

const app = express();
const databaseUrl = process.env.DATABASE_URL;

const frontendUrl = process.env.FRONTEND_URL?.trim().replace(/\/+$/, "");

if (process.env.NODE_ENV === "production" && !frontendUrl) {
  throw new Error("FRONTEND_URL must be set to the deployed frontend origin.");
}

const allowedFrontendOrigins = new Set([
  frontendUrl ?? "http://localhost:3000",
]);

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing in apps/backend/.env");
}

const pool = new Pool({ connectionString: databaseUrl });
const evaluationsInFlight = new Map<string, Promise<InterviewEvaluation>>();
const activeInterviews = new Set<string>();

function evaluateAndSaveInterview(interviewId: string) {
  const existingEvaluation = evaluationsInFlight.get(interviewId);
  if (existingEvaluation) return existingEvaluation;

  const evaluationPromise = (async () => {
    const transcriptResult = await pool.query<{
      type: "User" | "Assistant";
      message: string;
    }>(
      'SELECT "type", "message" FROM "Message" WHERE "interviewid" = $1 ORDER BY "createdAt", "id"',
      [interviewId],
    );
    const evaluation = await evaluateInterview(
      transcriptResult.rows,
      interviewId,
    );

    await pool.query(
      'UPDATE "Interview" SET "score" = $1, "feedback" = $2, "status" = $3 WHERE "id" = $4',
      [evaluation.score, JSON.stringify(evaluation), "Done", interviewId],
    );

    return evaluation;
  })();
  evaluationsInFlight.set(interviewId, evaluationPromise);
  void evaluationPromise.then(
    () => evaluationsInFlight.delete(interviewId),
    () => evaluationsInFlight.delete(interviewId),
  );
  return evaluationPromise;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedFrontendOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} is not allowed by CORS.`));
    },
  }),
);

app.post("/api/v1/pre-interview", upload.single("resume"), async (req, res) => {
  const resume = req.file;

  if (!resume || resume.mimetype !== "application/pdf") {
    res.status(400).json({
      message: "Please upload a PDF resume.",
    });
    return;
  }

  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: resume.buffer });

    let resumeText: string;

    try {
      const result = await parser.getText();
      resumeText = result.text.trim();
    } finally {
      await parser.destroy();
    }

    if (!resumeText) {
      res.status(422).json({
        message: "Could not extract text from the PDF.",
      });
      return;
    }

    const interviewId = crypto.randomUUID();

    await pool.query(
      'INSERT INTO "Interview" ("id", "resumedata", "status") VALUES ($1, $2::jsonb, $3)',
      [interviewId, JSON.stringify({ text: resumeText }), "Pre"],
    );
    void recordResumePrepared(interviewId, resumeText.length);

    res.json({
      message: "Resume processed successfully.",
      interviewId,
    });
  } catch (error) {
    console.error("Interview preparation failed:", error);

    res.status(500).json({
      message: "Could not process the PDF.",
    });
  }
});

app.get("/api/v1/result/:interviewId", async (req, res) => {
  try {
    const interviewResult = await pool.query<{
      status: string;
      score: number;
      feedback: string | null;
    }>(
      'SELECT "status", "score", "feedback" FROM "Interview" WHERE "id" = $1',
      [req.params.interviewId],
    );
    const interview = interviewResult.rows[0];

    if (!interview) {
      res.status(404).json({ message: "Interview not found." });
      return;
    }

    const transcriptResult = await pool.query<{
      type: "User" | "Assistant";
      message: string;
    }>(
      'SELECT "type", "message" FROM "Message" WHERE "interviewid" = $1 ORDER BY "createdAt", "id"',
      [req.params.interviewId],
    );

    let evaluation: InterviewEvaluation | null = null;
    let evaluationError: string | null = null;

    if (interview.feedback) {
      try {
        const feedback: unknown = JSON.parse(interview.feedback);
        const parsed = savedEvaluationSchema.safeParse(feedback);
        if (parsed.success) {
          evaluation = parsed.data;
        } else if (
          feedback &&
          typeof feedback === "object" &&
          "error" in feedback &&
          typeof feedback.error === "string"
        ) {
          evaluationError = feedback.error;
        }
      } catch {
        evaluationError = "Saved evaluation could not be read.";
      }
    }

    res.json({
      status: interview.status,
      score: interview.score,
      evaluation,
      evaluationError,
      transcript: transcriptResult.rows,
    });
  } catch (error) {
    console.error("Failed to load interview result:", error);
    res.status(500).json({ message: "Could not load interview result." });
  }
});

app.post("/api/v1/result/:interviewId/evaluate", async (req, res) => {
  const interviewId = req.params.interviewId;

  try {
    const interviewResult = await pool.query<{ status: string }>(
      'SELECT "status" FROM "Interview" WHERE "id" = $1',
      [interviewId],
    );
    const interview = interviewResult.rows[0];

    if (!interview) {
      res.status(404).json({ message: "Interview not found." });
      return;
    }

    if (
      interview.status === "Pre" ||
      (interview.status === "InProgress" && activeInterviews.has(interviewId))
    ) {
      res.status(409).json({ message: "Interview is not ready to evaluate." });
      return;
    }

    const evaluation = await evaluateAndSaveInterview(interviewId);
    res.json({ evaluation });
  } catch (error) {
    console.error("Interview evaluation retry failed:", error);
    try {
      await pool.query(
        'UPDATE "Interview" SET "feedback" = $1, "status" = $2 WHERE "id" = $3',
        [
          JSON.stringify({
            error: "AI evaluation failed. Please try again later.",
          }),
          "Done",
          interviewId,
        ],
      );
    } catch (saveError) {
      console.error("Failed to save interview evaluation error:", saveError);
    }

    res.status(502).json({
      message: "AI evaluation could not be completed. Please try again.",
    });
  }
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;

      res.status(status).json({ message: error.message });
      return;
    }

    next(error);
  },
);

const server = createServer(app);

const wss = new WebSocketServer({
  server,
  path: "/ws/interview",
  verifyClient: ({ origin }, callback) => {
    callback(!origin || allowedFrontendOrigins.has(origin));
  },
});

wss.on("connection", async (ws, req) => {
  console.log("Interview WebSocket connected");

  let geminiSession: Awaited<ReturnType<typeof connectGemini>> | null = null;
  let interviewId: string | null = null;
  let interviewStarted = false;
  let finishTimer: ReturnType<typeof setTimeout> | null = null;
  const transcriptBuffers: Record<"User" | "Assistant", string> = {
    User: "",
    Assistant: "",
  };
  let lastTranscriptSpeaker: "User" | "Assistant" | null = null;
  const pendingTranscriptSpeakers: Array<"User" | "Assistant"> = [];
  let transcriptWrites: Promise<void> = Promise.resolve();
  let transcriptWriteFailed = false;

  const flushTranscript = (speaker: "User" | "Assistant") => {
    const text = transcriptBuffers[speaker].trim();
    transcriptBuffers[speaker] = "";
    const pendingIndex = pendingTranscriptSpeakers.indexOf(speaker);
    if (pendingIndex !== -1) pendingTranscriptSpeakers.splice(pendingIndex, 1);
    const currentInterviewId = interviewId;
    if (!text || !currentInterviewId) return;

    transcriptWrites = transcriptWrites.then(async () => {
      if (transcriptWriteFailed) return;
      try {
        await pool.query(
          `INSERT INTO "Message" ("id", "message", "type", "createdAt", "interviewid")
             VALUES (
               $1,
               $2,
               $3,
               GREATEST(
                 clock_timestamp()::timestamp,
                 COALESCE(
                   (SELECT MAX("createdAt") + INTERVAL '1 millisecond'
                    FROM "Message" WHERE "interviewid" = $4),
                   clock_timestamp()::timestamp
                 )
               ),
               $4
             )`,
          [crypto.randomUUID(), text, speaker, currentInterviewId],
        );
        void recordCompletedInterviewTurn(currentInterviewId, speaker, text);
      } catch (error) {
        transcriptWriteFailed = true;
        console.error("Failed to save interview transcript:", error);
      }
    });
  };

  const flushPendingTranscripts = () => {
    for (const speaker of [...pendingTranscriptSpeakers]) {
      flushTranscript(speaker);
    }
    lastTranscriptSpeaker = null;
  };

  try {
    const url = new URL(req.url!, "http://localhost:3001");
    interviewId = url.searchParams.get("interviewId");

    if (!interviewId) {
      ws.close(1008, "Interview ID missing");
      return;
    }

    const interviewResult = await pool.query<{
      resumedata: { text?: string } | null;
    }>('SELECT "resumedata" FROM "Interview" WHERE "id" = $1', [interviewId]);
    const resumeText = interviewResult.rows[0]?.resumedata?.text;

    if (!resumeText) {
      ws.close(1008, "Resume not found");
      return;
    }

    geminiSession = await connectGemini(
      resumeText,
      (data, mimeType) => {
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ type: "audio", data, mimeType }));
        }
      },
      (speaker, text, finished) => {
        if (speaker === null) {
          flushPendingTranscripts();
          return;
        }

        if (lastTranscriptSpeaker && lastTranscriptSpeaker !== speaker) {
          flushTranscript(lastTranscriptSpeaker);
        }

        if (!transcriptBuffers[speaker].length && text.length) {
          pendingTranscriptSpeakers.push(speaker);
        }
        transcriptBuffers[speaker] += text;
        lastTranscriptSpeaker = speaker;
        if (finished) {
          flushTranscript(speaker);
          lastTranscriptSpeaker = null;
        }
      },
      interviewId,
    );

    if (ws.readyState !== ws.OPEN) {
      geminiSession.close();
      return;
    }

    await pool.query('UPDATE "Interview" SET "status" = $1 WHERE "id" = $2', [
      "InProgress",
      interviewId,
    ]);
    interviewStarted = true;
    activeInterviews.add(interviewId);
    void recordLiveSessionStart(interviewId);

    ws.send(
      JSON.stringify({
        type: "status",
        message: "Gemini interview session connected",
      }),
    );

    ws.on("message", (rawMessage) => {
      try {
        const message = JSON.parse(rawMessage.toString()) as {
          type?: string;
          data?: string;
          mimeType?: string;
        };

        if (message.type === "start") {
          geminiSession?.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: "Begin the interview. Introduce yourself briefly and ask me to introduce myself.",
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        } else if (message.type === "audio" && message.data) {
          geminiSession?.sendRealtimeInput({
            audio: {
              data: message.data,
              mimeType: message.mimeType ?? "audio/pcm;rate=16000",
            },
          });
        } else if (message.type === "audioStreamEnd") {
          geminiSession?.sendRealtimeInput({ audioStreamEnd: true });
        } else if (message.type === "finish") {
          geminiSession?.sendRealtimeInput({ audioStreamEnd: true });
          finishTimer = setTimeout(() => {
            if (ws.readyState === ws.OPEN) {
              ws.close(1000, "Interview ended");
            }
          }, 1500);
        }
      } catch (error) {
        console.error("Invalid interview WebSocket message:", error);
      }
    });

    console.log("Gemini interview session ready");
  } catch (error) {
    console.error("Interview connection failed:", error);

    if (ws.readyState === ws.OPEN) {
      ws.send(
        JSON.stringify({
          type: "error",
          message: "Could not start interview.",
        }),
      );

      ws.close();
    }

    geminiSession?.close();
    geminiSession = null;
  }

  ws.on("close", () => {
    if (finishTimer) clearTimeout(finishTimer);
    flushPendingTranscripts();
    void (async () => {
      if (!interviewStarted || !interviewId) {
        if (interviewId) activeInterviews.delete(interviewId);
        return;
      }

      try {
        await transcriptWrites;
        if (transcriptWriteFailed) {
          throw new Error("One or more transcript turns could not be saved.");
        }

        await pool.query(
          'UPDATE "Interview" SET "status" = $1 WHERE "id" = $2',
          ["Done", interviewId],
        );
      } catch (error) {
        console.error("Failed to finalize interview transcript:", error);
        try {
          await pool.query(
            'UPDATE "Interview" SET "feedback" = $1, "status" = $2 WHERE "id" = $3',
            [
              JSON.stringify({
                error: "Transcript could not be saved completely.",
              }),
              "Done",
              interviewId,
            ],
          );
        } catch (saveError) {
          console.error(
            "Failed to save interview evaluation error:",
            saveError,
          );
        }
      } finally {
        activeInterviews.delete(interviewId);
      }
    })();
    geminiSession?.close();
    geminiSession = null;
  });

  ws.on("error", (error) => {
    console.error("WebSocket error:", error);
  });
});

const PORT = Number(process.env.PORT ?? 3001);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend listening on port ${PORT}`);
});

server.on("close", () => {
  void pool.end();
  void flushLangSmith();
});
