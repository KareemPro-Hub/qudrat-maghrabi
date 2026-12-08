const verbalQuizGroups = [
  { skill: 'الخطأ السياقي', title: 'اختبارات الخطأ السياقي' },
  { skill: 'الإكمال', title: 'اختبارات الإكمال' },
]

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
