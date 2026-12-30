const verbalQuizGroups = [
  { skill: 'الخطأ السياقي', title: 'اختبارات الخطأ السياقي' },
  { skill: 'الإكمال', title: 'اختبارات الإكمال' },
]

export const VERBAL_COURSE_ID = '3b39c93d-6bef-47ab-b388-f12fc758f418'
export const VERBAL_GOLDEN_TITLE = 'الأقسام الذهبية'
export function isVerbalGolden(quiz: { course_id: string; title: string; lesson_id?: string | null }) {
  return quiz.course_id === VERBAL_COURSE_ID && !quiz.lesson_id && /^القسم الذهبي [0-9]{3} - /.test(quiz.title)
}

export const READING_COMPREHENSION_CHAPTER_ID = '8a6a0962-c390-4d59-be05-42e5d1c600d1'
export const readingComprehensionPracticeIds: readonly string[] = [
  'dff10b7f-f28e-4deb-afad-c15b7c13579b', // العنوان
  '3a3f9888-90d8-440f-85ba-68d9b6561489', // الحسابي
  'dce62606-92a0-4558-aa11-2d516c994e1a', // الحكم والأمثال
  '20774735-09f6-44e4-b928-ca6c9b449d57', // العكسي
  'c0f3c91c-e11b-47e7-9db1-278b3cdcca9d', // العلاقات الطردية والعكسية، نموذج 1
]

type QuizPlacement = { id: string; lesson_id: string | null }

export function isReadingComprehensionPractice(quiz: QuizPlacement) {
  return quiz.lesson_id === null && readingComprehensionPracticeIds.includes(quiz.id)
}

export function readingComprehensionPractices<T extends QuizPlacement>(quizzes: T[]): T[] {
  const available = new Map(quizzes.filter(isReadingComprehensionPractice).map(quiz => [quiz.id, quiz]))
  return readingComprehensionPracticeIds.flatMap(id => {
    const quiz = available.get(id)
    return quiz ? [quiz] : []
  })
}

export const VERBAL_COMPREHENSIVE_QUIZZES_TITLE = 'الاختبارات الشاملة'

export function verbalComprehensiveModelNumber(quiz: { course_id: string; title: string }): number | null {
  if (quiz.course_id !== VERBAL_COURSE_ID) return null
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
