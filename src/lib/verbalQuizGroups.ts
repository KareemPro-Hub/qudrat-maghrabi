const verbalQuizGroups = [
  { skill: 'الخطأ السياقي', title: 'اختبارات الخطأ السياقي' },
  { skill: 'الإكمال', title: 'اختبارات الإكمال' },
]

export const VERBAL_COMPREHENSIVE_QUIZZES_TITLE = 'الاختبارات الشاملة'

export function verbalComprehensiveModelNumber(quiz: { course_id: string; title: string }): number | null {
  if (quiz.course_id !== '3b39c93d-6bef-47ab-b388-f12fc758f418') return null
  const match = /^الاختبارات الشاملة - النموذج ([1-9]|[12][0-9]|30)$/.exec(quiz.title)
  return match ? Number(match[1]) : null
}

export function groupVerbalQuizzes<T extends { title: string }>(quizzes: T[]) {
  const groups: { title: string | null; quizzes: T[] }[] = [
    { title: null, quizzes: [] },
    ...verbalQuizGroups.map(({ title }) => ({ title, quizzes: [] })),
  ]

  for (const quiz of quizzes) {
    const match = /^(.+) - (النموذج [1-9][0-9]*)$/.exec(quiz.title)
    const groupIndex = match ? verbalQuizGroups.findIndex(({ skill }) => skill === match[1]) : -1
    const displayQuiz = match && groupIndex !== -1 ? { ...quiz, title: match[2] } : quiz
    groups[groupIndex + 1].quizzes.push(displayQuiz)
  }

  return groups.filter((group) => group.quizzes.length > 0)
}
