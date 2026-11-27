import { createHash } from "node:crypto";
import { AgentAddress, Client } from "langsmith";
import { traceable } from "langsmith/traceable";

const tracingRequested =
  process.env.LANGSMITH_TRACING?.toLowerCase() === "true";
const agentId = process.env.LANGSMITH_AGENT_ID;
const agentEnvironment = process.env.LANGSMITH_AGENT_ENVIRONMENT;
const agentAddress =
  agentId && agentEnvironment
    ? new AgentAddress(agentId, agentEnvironment)
    : undefined;
const tracingEnabled = Boolean(
  tracingRequested && process.env.LANGSMITH_API_KEY && agentAddress,
);

if (tracingRequested && !process.env.LANGSMITH_API_KEY) {
  console.warn(
    "LangSmith tracing is enabled but LANGSMITH_API_KEY is missing.",
  );
}
if (tracingRequested && !agentAddress) {
  console.warn(
    "LangSmith tracing is enabled but LANGSMITH_AGENT_ID or LANGSMITH_AGENT_ENVIRONMENT is missing.",
  );
}

function filterSafeFields(values: Record<string, unknown>) {
  const allowedFields = new Set([
    "model",
    "promptCharacters",
    "responseCharacters",
    "resumeCharacters",
    "hasText",
    "candidateTurns",
    "interviewerTurns",
    "totalTurns",
    "totalCharacters",
    "speaker",
    "message",
    "textCharacters",
    "event",
    "connected",
    "recorded",
    "thread_id",
    "operation",
    "status",
    "score",
    "strengthCount",
    "weaknessCount",
    "insufficientEvidence",
  ]);

  return Object.fromEntries(
    Object.entries(values).filter(
      ([key, value]) => allowedFields.has(key) && typeof value !== "object",
    ),
  );
}

export const langsmithClient = new Client({
  ...(process.env.LANGSMITH_API_KEY
    ? { apiKey: process.env.LANGSMITH_API_KEY }
    : {}),
  ...(process.env.LANGSMITH_ENDPOINT
    ? { apiUrl: process.env.LANGSMITH_ENDPOINT }
    : {}),
  hideInputs: filterSafeFields,
  hideOutputs: filterSafeFields,
  hideMetadata: filterSafeFields,
});

export function getTraceContext(interviewId?: string) {
  return {
    client: langsmithClient,
    address: agentAddress,
    tracingEnabled,
    metadata: getTraceMetadata(interviewId),
  };
}

export function getTraceMetadata(interviewId?: string) {
  if (!interviewId) return {};
  return {
    thread_id: createHash("sha256")
      .update(interviewId)
      .digest("hex")
      .slice(0, 32),
  };
}

export async function recordCompletedInterviewTurn(
  interviewId: string,
  speaker: "User" | "Assistant",
  message: string,
) {
  try {
    const traceTurn = traceable(
      async (_turn: { speaker: "User" | "Assistant"; message: string }) => ({
        recorded: true,
      }),
      {
        ...getTraceContext(interviewId),
        name: "interview_transcript_turn",
        run_type: "chain",
        processInputs: ({ speaker, message }) => ({
          speaker,
          message,
        }),
        processOutputs: () => ({ recorded: true }),
      },
    );
    await traceTurn({ speaker, message });
  } catch (error) {
    console.warn("LangSmith transcript tracing failed:", error);
  }
}

export async function recordResumePrepared(
  interviewId: string,
  characters: number,
) {
  try {
    const traceResume = traceable(
      async (_resume: { characters: number }) => ({ prepared: true }),
      {
        ...getTraceContext(interviewId),
        name: "resume_prepared",
        run_type: "chain",
        processInputs: ({ characters: resumeCharacters }) => ({
          totalCharacters: resumeCharacters,
        }),
        processOutputs: () => ({ prepared: true }),
      },
    );
    await traceResume({ characters });
  } catch (error) {
    console.warn("LangSmith resume tracing failed:", error);
  }
}

export async function recordLiveSessionStart(interviewId: string) {
  try {
    const traceLiveSession = traceable(
      async (_session: { connected: boolean }) => ({ connected: true }),
      {
        ...getTraceContext(interviewId),
        name: "gemini_live_session",
        run_type: "chain",
        processInputs: ({ connected }) => ({ connected }),
        processOutputs: () => ({ connected: true }),
      },
    );
    await traceLiveSession({ connected: true });
  } catch (error) {
    console.warn("LangSmith live-session tracing failed:", error);
  }
}

export async function flushLangSmith() {
  try {
    await langsmithClient.flush();
  } catch (error) {
    console.warn("LangSmith trace flush failed:", error);
  }
}
