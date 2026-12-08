export const CONTEXTUAL_ERROR_QUIZZES_TITLE = 'اختبارات الخطأ السياقي'
const contextualErrorQuizPrefix = 'الخطأ السياقي - '

export function groupVerbalQuizzes<T extends { title: string }>(quizzes: T[]) {
  const general: T[] = []
  const contextualError: T[] = []

  for (const quiz of quizzes) {
    if (/^الخطأ السياقي - النموذج [1-9][0-9]*$/.test(quiz.title)) {
      contextualError.push({ ...quiz, title: quiz.title.slice(contextualErrorQuizPrefix.length) })
    } else {
      general.push(quiz)
    }
  }

  return [
    { title: null, quizzes: general },
    { title: CONTEXTUAL_ERROR_QUIZZES_TITLE, quizzes: contextualError },
  ].filter((group) => group.quizzes.length > 0)
}
