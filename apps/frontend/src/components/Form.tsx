import "../../styles/globals.css";
import { useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { BACKEND_URL } from "../lib/config";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export function Form() {
  const [resume, setResume] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  function chooseResume(file?: File) {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please choose a PDF resume.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      toast.error("The PDF must be 5 MB or smaller.");
      return;
    }
    setResume(file);
  }

  async function onSubmit() {
    if (!resume) {
      toast.error("Upload your PDF resume to continue.");
      fileInput.current?.click();
      return;
    }

    const formData = new FormData();
    formData.append("resume", resume);

    setIsSubmitting(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/v1/pre-interview`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { message?: string }
          | null;
        throw new Error(
          body?.message ?? `Could not prepare interview (HTTP ${response.status}).`
        );
      }

      const { interviewId } = (await response.json()) as {
        interviewId?: string;
      };

      if (!interviewId) {
        throw new Error("Backend did not return an interview ID.");
      }

      navigate(`/interview/${encodeURIComponent(interviewId)}`);
    } catch (error) {
      console.error("Pre-interview request failed:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not connect to the backend. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen w-full bg-stone-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col">
        <header className="flex items-center gap-3 border-b border-stone-200 pb-5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-slate-900 text-white">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-wide">
            MOCK ROOM
          </span>
        </header>

        <section className="grid flex-1 items-center gap-10 py-10 md:grid-cols-[1.05fr_0.95fr]">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-slate-500">
              A focused practice session
            </p>
            <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Prepare for your next technical interview.
            </h1>
            <p className="mt-5 text-lg leading-8 text-slate-600">
              Add your resume to begin a voice interview based on your projects
              and experience.
            </p>
          </div>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8">
            <div>
              <h2 className="text-xl font-semibold">Upload your resume</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Choose a PDF file to personalize your interview questions.
              </p>
            </div>

            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              aria-label="Choose a PDF resume"
              onChange={(event) => {
                chooseResume(event.target.files?.[0]);
                event.target.value = "";
              }}
            />

            {resume ? (
              <div className="mt-7 flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-stone-100 text-slate-700">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{resume.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    PDF · {(resume.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Remove selected resume"
                  className="rounded-lg p-2 text-slate-500 transition hover:bg-stone-100 hover:text-slate-900"
                  onClick={() => setResume(null)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={`mt-7 flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border border-dashed px-5 text-center transition ${
                  isDragging
                    ? "border-slate-500 bg-stone-100"
                    : "border-stone-300 bg-stone-50 hover:border-slate-500 hover:bg-stone-100"
                }`}
                onClick={() => fileInput.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                  chooseResume(event.dataTransfer.files[0]);
                }}
              >
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-white text-slate-700 shadow-sm">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="mt-4 font-medium">
                  Drop your resume here or{" "}
                  <span className="underline underline-offset-2">browse files</span>
                </span>
                <span className="mt-2 text-sm text-slate-500">
                  PDF format · Maximum size 5 MB
                </span>
              </button>
            )}

            <button
              type="button"
              className="mt-5 w-full rounded-lg bg-slate-900 px-5 py-3 font-medium text-white transition hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
              onClick={onSubmit}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Preparing interview..." : "Start interview"}
            </button>
            <p className="mt-4 text-center text-xs leading-5 text-slate-500">
              PDF only · Maximum file size 5 MB
            </p>
          </section>
        </section>

        <footer className="border-t border-stone-200 pt-5 text-center text-xs text-slate-500">
          Your resume is used only to prepare this practice session.
        </footer>
      </div>
    </main>
  );
}
