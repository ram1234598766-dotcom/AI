import { describe, expect, it } from "vitest";
import { curriculumProfileSchema } from "../../src/domain/profile";

describe("curriculum profile validation", () => {
  it("accepts a CBSE Class 11 profile for 2026–27", () => {
    const result = curriculumProfileSchema.safeParse({
      board: "CBSE", grade: "11", session: "2026–27", medium: "English",
      updatedAt: "2026-11-29T12:00:00.000Z",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.grade).toBe(11);
  });

  it("rejects grades outside the school range", () => {
    expect(curriculumProfileSchema.safeParse({
      board: "CBSE", grade: "13", session: "2026–27", medium: "English",
      updatedAt: "2026-11-29T12:00:00.000Z",
    }).success).toBe(false);
  });

  it("rejects an unsupported board", () => {
    expect(curriculumProfileSchema.safeParse({
      board: "Unknown", grade: 11, session: "2026–27", medium: "English",
      updatedAt: "2026-11-29T12:00:00.000Z",
    }).success).toBe(false);
  });
});
