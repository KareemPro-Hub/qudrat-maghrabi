export interface LessonQuiz {
  id: string
  lesson_id: string | null
  title: string
  time_limit_minutes: number | null
}

export function groupQuizzesByLesson(quizzes: LessonQuiz[]): Record<string, LessonQuiz[]> {
  const grouped: Record<string, LessonQuiz[]> = {}
  for (const quiz of quizzes) {
    if (quiz.lesson_id) (grouped[quiz.lesson_id] ??= []).push(quiz)
  }
  return grouped
}
