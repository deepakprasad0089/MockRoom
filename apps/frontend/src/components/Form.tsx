import "../../styles/globals.css"
import { Button } from "./ui/button"
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { BACKEND_URL } from "../lib/config";


export function Form() {
  const [resume, setResume] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  async function onSubmit() {
    if (!resume) {
      toast("Please provide pdf");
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
        toast.error(`Could not prepare interview (HTTP ${response.status})`);
        return;
      }

      const { interviewId } = (await response.json()) as {
        interviewId?: string;
      };

      if (!interviewId) {
        throw new Error("Backend did not return an interview ID.");
      }

      navigate(`/interview/${interviewId}`);
    } catch (error) {
      console.error("Pre-interview request failed:", error);
      toast.error("Could not connect to the backend. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }
  return (
    <div className="h-screen w-screen flex justify-center items-center">
      <div>

    <h3 className="scroll-m-20 text-2xl font-semibold tracking-tight">
      AI Interview
    </h3>
  


      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => setResume(event.target.files?.[0] ?? null)}
      />
      <div className="p-4">
        <Button onClick={() => fileInput.current?.click()}>
          {resume ? resume.name : "Upload Resume"}
        </Button>
      </div>
      <div className="p-4">
        <Button onClick={onSubmit} disabled={isSubmitting}>
          {isSubmitting ? "Preparing..." : "Start Interview"}
        </Button>
      </div>
      </div>
    </div>
  );
}
