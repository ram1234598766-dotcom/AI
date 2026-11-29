import { z } from "zod";

export const curriculumProfileSchema = z.object({
  board: z.enum(["CBSE", "CISCE / ICSE", "State Board", "Other"]),
  grade: z.coerce.number().int().min(1).max(12),
  session: z.string().regex(/^\d{4}–\d{2}$/u, "Choose an academic session such as 2026–27."),
  medium: z.enum(["English", "Hindi", "Other"]),
  updatedAt: z.string().datetime(),
});

export type CurriculumProfile = z.infer<typeof curriculumProfileSchema>;

export function validateCurriculumProfile(input: unknown) {
  return curriculumProfileSchema.safeParse(input);
}
