import "dotenv/config";
import { evaluateInterview } from "../services/gemini.ts";
import { flushLangSmith } from "../services/langsmith.ts";

const cases = [
  {
    name: "short weak answer is still scored",
    transcript: [
      {
        type: "Assistant" as const,
        message: "How would you investigate a slow database query?",
      },
      {
        type: "User" as const,
        message:
          "Maybe add an index. I haven't checked the query plan or done this myself.",
      },
    ],
    verify(result: Awaited<ReturnType<typeof evaluateInterview>>) {
      if (result.insufficientEvidence) {
        throw new Error(
          "A short candidate answer was incorrectly marked insufficient.",
        );
      }
      if (result.weaknesses.length === 0) {
        throw new Error(
          "Expected feedback to identify a gap in the short answer.",
        );
      }
    },
  },
  {
    name: "detailed technical answer is evaluated",
    transcript: [
      {
        type: "Assistant" as const,
        message: "How would you investigate a slow database query?",
      },
      {
        type: "User" as const,
        message:
          "First I would reproduce it and measure latency. Then I would inspect the query plan, check whether the filters use an index, and review row counts and locks. I would test an index change against representative data and compare query plans and latency before deploying.",
      },
      {
        type: "Assistant" as const,
        message: "What trade-offs would you consider before adding the index?",
      },
      {
        type: "User" as const,
        message:
          "Indexes speed up reads but consume storage and add write overhead. I would check how frequently the table is updated, whether an existing composite index already covers the query, and measure the impact in staging.",
      },
    ],
    verify(result: Awaited<ReturnType<typeof evaluateInterview>>) {
      if (result.insufficientEvidence) {
        throw new Error(
          "A detailed candidate transcript was marked insufficient.",
        );
      }
      if (result.strengths.length === 0) {
        throw new Error(
          "Expected feedback to identify a demonstrated strength.",
        );
      }
    },
  },
];

async function main() {
  try {
    for (const testCase of cases) {
      const result = await evaluateInterview(testCase.transcript);
      testCase.verify(result);

      if (
        !Number.isInteger(result.score) ||
        result.score < 0 ||
        result.score > 10 ||
        !result.summary.trim()
      ) {
        throw new Error(`${testCase.name}: invalid evaluation result.`);
      }

      console.log(
        `PASS ${testCase.name}: ${result.score}/10; ` +
          `${result.strengths.length} strength(s), ` +
          `${result.weaknesses.length} improvement area(s).`,
      );
    }
  } finally {
    await flushLangSmith();
  }
}

main().catch((error: unknown) => {
  console.error("Interviewer evaluation tests failed:", error);
  process.exitCode = 1;
});
