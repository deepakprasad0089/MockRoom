import z from "zod";

export  const PreInterviewBody = z.object(
    {
        resume: z.file()
    .mime("application/pdf")
 
}
    
)