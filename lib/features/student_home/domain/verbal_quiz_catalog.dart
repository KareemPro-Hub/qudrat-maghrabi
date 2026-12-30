import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';

const goldenVerbalTitle = 'الأقسام الذهبية للفظي';
final _verbalSection = RegExp(r'^القسم الذهبي [0-9]{3} - ');

bool isGoldenVerbalQuiz(StudentQuiz quiz) =>
    quiz.courseId == CourseLabels.verbalCourseId &&
    quiz.lessonId == null &&
    _verbalSection.hasMatch(quiz.title);

List<StudentQuiz> goldenVerbalQuizzes(Iterable<StudentQuiz> quizzes) =>
    quizzes.where((q) => !q.isLocked && isGoldenVerbalQuiz(q)).toList()
      ..sort((a, b) => a.title.compareTo(b.title));

const comprehensiveVerbalTitle = 'الاختبارات الشاملة';
const verbalQuizSkills = {
  'الخطأ السياقي': 'اختبارات الخطأ السياقي',
  'الإكمال': 'اختبارات الإكمال',
};
final _comprehensiveModel = RegExp(
  r'^الاختبارات الشاملة - النموذج ([1-9]|[12][0-9]|30)$',
);
final _skillModel = RegExp(r'^(.+) - النموذج ([1-9][0-9]*)$');

int? comprehensiveVerbalNumber(StudentQuiz quiz) {
  if (quiz.courseId != CourseLabels.verbalCourseId) return null;
  final number = _comprehensiveModel.firstMatch(quiz.title)?.group(1);
  return number == null ? null : int.parse(number);
}

List<({StudentQuiz quiz, int number})> comprehensiveVerbalQuizzes(
  Iterable<StudentQuiz> quizzes,
) {
  return [
    for (final quiz in quizzes)
      if (!quiz.isLocked)
        if (comprehensiveVerbalNumber(quiz) case final int number)
          (quiz: quiz, number: number),
  ]..sort((first, second) => first.number.compareTo(second.number));
}

typedef VerbalQuizItem = ({StudentQuiz quiz, String title, int? number});

Map<String, List<VerbalQuizItem>> groupVerbalQuizzes(
  Iterable<StudentQuiz> quizzes,
) {
  final groups = <String, List<VerbalQuizItem>>{
    'الاختبارات والتدريب': [],
    for (final title in verbalQuizSkills.values) title: [],
  };
  for (final quiz in quizzes) {
    if (quiz.isLocked ||
        isGoldenVerbalQuiz(quiz) ||
        comprehensiveVerbalNumber(quiz) != null) {
      continue;
    }
    final match = _skillModel.firstMatch(quiz.title);
    final title = verbalQuizSkills[match?.group(1)];
    if (title case final String group) {
      final number = int.parse(match!.group(2)!);
      groups[group]!.add((
        quiz: quiz,
        title: 'النموذج $number',
        number: number,
      ));
    } else {
      groups['الاختبارات والتدريب']!.add((
        quiz: quiz,
        title: quiz.title,
        number: null,
      ));
    }
  }
  for (final title in verbalQuizSkills.values) {
    groups[title]!.sort(
      (first, second) => first.number!.compareTo(second.number!),
    );
  }
  return groups..removeWhere((_, items) => items.isEmpty);
}
