import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_result_screen.dart';

import 'fakes/fake_student_quiz_repository.dart';

void main() {
  for (final total in [10, 11]) {
    testWidgets('Result uses attempt total of $total for its pass mark', (
      tester,
    ) async {
      const quiz = StudentQuiz(
        id: 'q',
        title: 'القسم الأول',
        description: '',
        courseId: 'course',
        courseTitle: 'الأقسام الذهبية',
        totalMarks: 10,
        passMarks: 6,
        questionCount: 11,
        attemptCount: 1,
      );
      final result = QuizAttemptResult(
        id: 'r',
        quizId: quiz.id,
        score: total,
        totalMarks: total,
        passed: true,
        answers: const {},
        takenAt: DateTime.utc(2026),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: QuizResultScreen(
            quiz: quiz,
            result: result,
            repository: FakeStudentQuizRepository(),
            watermark: '',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('درجة النجاح: 6 من $total'), findsOneWidget);
    });
  }
}
