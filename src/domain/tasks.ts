export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  completed: boolean;
  createdAt: string;
}

export function toggleTask(tasks: StudyTask[], taskId: string, completed: boolean): StudyTask[] {
  return tasks.map((task) => task.id === taskId ? { ...task, completed } : task);
}

export function pendingTasks(tasks: StudyTask[]): StudyTask[] {
  return tasks.filter((task) => !task.completed);
}

export function sortTasks(tasks: StudyTask[]): StudyTask[] {
  return [...tasks].sort((a, b) => {
    const dateA = a.dueDate || "9999-12-31";
    const dateB = b.dueDate || "9999-12-31";
    return dateA.localeCompare(dateB) || a.createdAt.localeCompare(b.createdAt);
  });
}
