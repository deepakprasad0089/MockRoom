
import express from "express";
import cors from "cors";
import multer from "multer";

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});



app.use(cors({ origin: "http://localhost:3000" }));

app.post("/api/v1/pre-interview", upload.single("resume"), async (req, res) => {
  const resume = req.file;

  if (!resume || resume.mimetype !== "application/pdf") {
    res.status(400).json({ message: "Please upload a PDF resume." });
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
      res.status(422).json({ message: "Could not extract text from the PDF." });
      return;
    }

    console.log("Resume text extracted successfully.");
    res.json({ message: "Resume processed successfully." });
  } catch (error) {
    console.error("PDF extraction failed:", error);
    res.status(500).json({ message: "Could not process the PDF." });
  }
});

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(status).json({ message: error.message });
    return;
  }

  next(error);
});

app.listen(3001, () => {
  console.log("Backend listening on http://localhost:3001");
});
