import { BACKEND_URL } from "@/lib/config";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

interface Evaluation {
  score: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  insufficientEvidence: boolean;
}

interface TranscriptEntry {
  type: "User" | "Assistant";
  message: string;
}

interface InterviewResult {
  status: string;
  score: number;
  evaluation: Evaluation | null;
  evaluationError: string | null;
  transcript: TranscriptEntry[];
}

export function Result() {
  const { interviewId } = useParams();
  const [result, setResult] = useState<InterviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!interviewId) {
      setError("Interview ID is missing.");
      return;
    }

    const resultId = interviewId;
    const previousTitle = document.title;
    document.title = `Interview-Results-${resultId}`;
    let active = true;
    let retryTimer: number | undefined;

    async function loadResult() {
      try {
        const response = await fetch(
          `${BACKEND_URL}/api/v1/result/${encodeURIComponent(resultId)}`
        );
        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? "Interview result was not found."
              : "Could not load interview result."
          );
        }

        const data = (await response.json()) as InterviewResult;
        if (!active) return;
        setResult(data);
        setError(null);

        if (
          data.status !== "Pre" &&
          !data.evaluation &&
          !data.evaluationError
        ) {
          setRetrying(true);
          try {
            const evaluationResponse = await fetch(
              `${BACKEND_URL}/api/v1/result/${encodeURIComponent(resultId)}/evaluate`,
              { method: "POST" }
            );
            if (!evaluationResponse.ok) {
              if (evaluationResponse.status === 409) {
                retryTimer = window.setTimeout(loadResult, 1000);
                return;
              }
              const body = (await evaluationResponse.json()) as {
                message?: string;
              };
              throw new Error(body.message ?? "Gemini evaluation failed.");
            }
            const body = (await evaluationResponse.json()) as {
              evaluation: Evaluation;
            };
            if (!active) return;
            setResult({
              ...data,
              status: "Done",
              score: body.evaluation.score,
              evaluation: body.evaluation,
              evaluationError: null,
            });
          } catch (evaluationError) {
            if (active) {
              setResult({
                ...data,
                status: "Done",
                evaluationError:
                  evaluationError instanceof Error
                    ? evaluationError.message
                    : "Gemini evaluation failed.",
              });
            }
          } finally {
            if (active) setRetrying(false);
          }
        } else if (data.status !== "Done") {
          retryTimer = window.setTimeout(loadResult, 2000);
        }
      } catch (loadError) {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load interview result."
        );
      }
    }

    void loadResult();
    return () => {
      active = false;
      document.title = previousTitle;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [interviewId]);

  if (error) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-5xl bg-stone-50 p-6 text-slate-900">
        <h1 className="text-2xl font-bold">Interview result</h1>
        <p role="alert" className="mt-4 text-red-700">{error}</p>
        <Link className="mt-6 inline-block underline" to="/">Start over</Link>
      </main>
    );
  }

  if (!result) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-5xl bg-stone-50 p-6 text-slate-900">
        <h1 className="text-2xl font-bold">Preparing your evaluation</h1>
        <p className="mt-3">Loading your saved interview transcript...</p>
      </main>
    );
  }

  const evaluationPending =
    result.status !== "Pre" &&
    !result.evaluation &&
    !result.evaluationError;

  async function retryEvaluation() {
    if (!interviewId || retrying) return;

    setRetrying(true);
    setRetryMessage(null);
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/v1/result/${encodeURIComponent(interviewId)}/evaluate`,
        { method: "POST" }
      );
      if (!response.ok) {
        const body = (await response.json()) as { message?: string };
        throw new Error(body.message ?? "AI evaluation could not be completed.");
      }

      const body = (await response.json()) as { evaluation: Evaluation };
      setResult((current) =>
        current
          ? {
              ...current,
              score: body.evaluation.score,
              evaluation: body.evaluation,
              evaluationError: null,
            }
          : current
      );
    } catch (retryError) {
      setRetryMessage(
        retryError instanceof Error
          ? retryError.message
          : "AI evaluation could not be completed."
      );
    } finally {
      setRetrying(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl space-y-6 bg-stone-50 p-6 text-slate-900">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Interview feedback</h1>
          <p className="mt-2 text-gray-600">
            The AI evaluated your saved answers from this interview.
          </p>
        </div>
        <button
          className="no-print rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium transition hover:bg-stone-100"
          onClick={() => window.print()}
          disabled={evaluationPending}
        >
          Save result as PDF
        </button>
      </header>

      {evaluationPending ? (
        <section aria-live="polite" className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-xl font-semibold">Evaluation in progress</h2>
          <p className="mt-2">
            {retrying
              ? "Your saved transcript is being sent to Gemini for scoring."
              : "Your transcript is saved. Connecting to Gemini for evaluation..."}
          </p>
        </section>
      ) : result.evaluationError ? (
        <section role="alert" className="rounded-xl border border-red-200 bg-white p-5">
          <h2 className="text-xl font-semibold">Evaluation unavailable</h2>
          <p className="mt-2">{result.evaluationError}</p>
          {retryMessage && <p className="mt-2">{retryMessage}</p>}
          <button
            className="mt-4 rounded-lg border border-stone-300 bg-white px-4 py-2 text-slate-800 hover:bg-stone-100"
            onClick={retryEvaluation}
            disabled={retrying}
          >
            {retrying ? "Retrying..." : "Retry AI evaluation"}
          </button>
        </section>
      ) : result.evaluation ? (
        <>
          {result.evaluation.insufficientEvidence ? (
            <section className="rounded-xl border border-amber-200 bg-white p-5">
              <h2 className="text-xl font-semibold">Not enough evidence to score</h2>
              <p className="mt-2">{result.evaluation.summary}</p>
            </section>
          ) : (
            <section className="rounded-xl border border-stone-200 bg-white p-5">
              <p className="text-sm font-medium uppercase tracking-wide text-gray-600">
                Overall score
              </p>
              <p className="mt-1 text-5xl font-bold">
                {result.evaluation.score}
                <span className="text-2xl font-medium text-slate-500"> / 10</span>
              </p>
              <p className="mt-4">{result.evaluation.summary}</p>
            </section>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-stone-200 bg-white p-5">
              <h2 className="text-xl font-semibold">Strengths</h2>
              {result.evaluation.strengths.length > 0 ? (
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  {result.evaluation.strengths.map((strength, index) => (
                    <li key={`${index}-${strength}`}>{strength}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-gray-600">No specific strengths could be confirmed from this transcript.</p>
              )}
            </section>

            <section className="rounded-xl border border-stone-200 bg-white p-5">
              <h2 className="text-xl font-semibold">Areas to improve</h2>
              {result.evaluation.weaknesses.length > 0 ? (
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  {result.evaluation.weaknesses.map((weakness, index) => (
                    <li key={`${index}-${weakness}`}>{weakness}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-gray-600">No major improvement areas were identified.</p>
              )}
            </section>
          </div>
        </>
      ) : (
        <section role="alert" className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-xl font-semibold">No evaluation available</h2>
          <p className="mt-2">
            The interview ended, but no AI evaluation was saved.
          </p>
        </section>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-xl font-semibold">
          Interview conversation
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Review each question alongside your answer.
        </p>
        <ol className="mt-5 space-y-5">
          {result.transcript.map((entry, index) => (
            <li
              key={`${index}-${entry.type}`}
              className={`flex ${entry.type === "User" ? "justify-end" : "justify-start"}`}
            >
              <article
                className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  entry.type === "User"
                    ? "rounded-br-sm bg-slate-800 text-white"
                    : "rounded-bl-sm bg-stone-100 text-slate-900"
                }`}
              >
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-75">
                  {entry.type === "User" ? "User" : "Interviewer"}
                </p>
                <p className="whitespace-pre-wrap">{entry.message}</p>
              </article>
            </li>
          ))}
          {result.transcript.length === 0 && (
            <li className="text-gray-600">No transcript was saved.</li>
          )}
        </ol>
      </section>

      <Link className="no-print inline-block underline" to="/">Start another interview</Link>
    </main>
  );
}
