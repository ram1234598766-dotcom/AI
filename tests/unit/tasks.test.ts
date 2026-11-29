import { describe, expect, it } from "vitest";
import { pendingTasks, sortTasks, toggleTask, type StudyTask } from "../../src/domain/tasks";

const sample: StudyTask[] = [
  { id: "1", title: "Revise physics", subject: "Physics", dueDate: "2026-12-02", completed: false, createdAt: "2026-11-29T10:00:00.000Z" },
  { id: "2", title: "Read chemistry", subject: "Chemistry", dueDate: "", completed: true, createdAt: "2026-11-29T11:00:00.000Z" },
  { id: "3", title: "Practice maths", subject: "Maths", dueDate: "2026-12-01", completed: false, createdAt: "2026-11-29T12:00:00.000Z" },
];

describe("study task domain helpers", () => {
  it("toggles one task without mutating the original", () => {
    const result = toggleTask(sample, "1", true);
    expect(result[0].completed).toBe(true);
    expect(sample[0].completed).toBe(false);
  });
  it("returns only incomplete tasks", () => {
    expect(pendingTasks(sample).map((task) => task.id)).toEqual(["1", "3"]);
  });
  it("sorts by due date without mutating the source array", () => {
    expect(sortTasks(sample).map((task) => task.id)).toEqual(["3", "1", "2"]);
    expect(sample.map((task) => task.id)).toEqual(["1", "2", "3"]);
  });
});
