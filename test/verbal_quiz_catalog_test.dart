import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/verbal_quiz_catalog.dart';
import 'package:qudrat_maghrabi_app/features/student_home/presentation/verbal_section_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_attempt_screen.dart';

import 'fakes/fake_student_quiz_repository.dart';

StudentQuiz _quiz(
  String title, {
  String courseId = CourseLabels.verbalCourseId,
  bool locked = false,
}) => StudentQuiz(
  id: title,
  title: title,
  description: '',
  courseId: courseId,
  courseTitle: 'بابا اللفظي',
  totalMarks: 10,
  passMarks: 6,
  questionCount: 10,
  attemptCount: 0,
  isLocked: locked,
);

void main() {
  testWidgets('verbal golden sections isolate, sort, search and open', (
    tester,
  ) async {
    final repository = FakeStudentQuizRepository()
      ..quizzes = [
        _quiz('القسم الذهبي 146 - النظام الغذائي'),
        _quiz('الاختبارات الشاملة - النموذج 1'),
        _quiz('القسم الذهبي 001 - الزلازل والسكري'),
        _quiz('القسم الذهبي 003 - مغلق', locked: true),
        _quiz('القسم الذهبي 002 - كمي', courseId: 'quantitative'),
        _quiz('اختبار التعداد'),
      ];
    final verbal = repository.quizzes.where(
      (q) => q.courseId == CourseLabels.verbalCourseId,
    );
    expect(
      groupVerbalQuizzes(verbal).values.single.single.quiz.title,
      'اختبار التعداد',
    );
    expect(comprehensiveVerbalQuizzes(verbal).length, 1);
    await tester.pumpWidget(
      MaterialApp(
        home: VerbalGoldenScreen(
          repository: repository,
          watermark: 'student',
          onSubscribe: () async {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('كمي'), findsNothing);
    expect(find.textContaining('مغلق'), findsNothing);
    expect(find.textContaining('النموذج'), findsNothing);
    expect(
      tester.getTopLeft(find.textContaining('الزلازل')).dy,
      lessThan(tester.getTopLeft(find.textContaining('الغذائي')).dy),
    );
    await tester.enterText(find.byType(TextField), '١٤٦');
    await tester.pumpAndSettle();
    expect(find.textContaining('الزلازل'), findsNothing);
    await tester.tap(find.textContaining('الغذائي'));
    await tester.pumpAndSettle();
    expect(find.byType(QuizAttemptScreen), findsOneWidget);
  });

  test(
    'separates the 30 numbered models from standalone skills and excludes locked and foreign models',
    () {
      final models = [
        for (var number = 30; number >= 1; number--)
          _quiz('الاختبارات الشاملة - النموذج $number'),
        _quiz('الاختبارات الشاملة - النموذج 9', courseId: 'quantitative'),
        _quiz('الاختبارات الشاملة - النموذج 6', locked: true),
        _quiz('الإكمال - النموذج 10'),
        _quiz('الإكمال - النموذج 2'),
        _quiz('الخطأ السياقي - النموذج 1'),
        _quiz('اختبار عود الضمير'),
      ];
      expect(
        comprehensiveVerbalQuizzes(models).map((item) => item.number),
        List.generate(30, (index) => index + 1),
      );
      final groups = groupVerbalQuizzes(
        models.where((quiz) => quiz.courseId == CourseLabels.verbalCourseId),
      );
      expect(groups['اختبارات الإكمال']?.map((item) => item.title), [
        'النموذج 2',
        'النموذج 10',
      ]);
      expect(groups['اختبارات الخطأ السياقي']?.single.number, 1);
      expect(groups['الاختبارات والتدريب']?.single.title, 'اختبار عود الضمير');
    },
  );

  testWidgets(
    'comprehensive screen shows only models in numeric order and opens the selected quiz',
    (tester) async {
      final repository = FakeStudentQuizRepository()
        ..quizzes = [
          _quiz('الاختبارات الشاملة - النموذج 30'),
          _quiz('الخطأ السياقي - النموذج 1'),
          _quiz('الاختبارات الشاملة - النموذج 10'),
          _quiz('الاختبارات الشاملة - النموذج 2'),
        ];
      await tester.pumpWidget(
        MaterialApp(
          home: VerbalComprehensiveQuizzesScreen(
            repository: repository,
            watermark: 'student',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(comprehensiveVerbalTitle), findsOneWidget);
      expect(find.text('الخطأ السياقي - النموذج 1'), findsNothing);
      expect(
        tester.getTopLeft(find.text('النموذج 2')).dy,
        lessThan(tester.getTopLeft(find.text('النموذج 10')).dy),
      );
      await tester.tap(find.text('النموذج 30'));
      await tester.pumpAndSettle();
      expect(find.text('الاختبارات الشاملة - النموذج 30'), findsOneWidget);
    },
  );

  testWidgets(
    'answer explanation is visible with the question before an answer is selected',
    (tester) async {
      final repository = _QuizWithExplanation();
      await tester.pumpWidget(
        MaterialApp(
          home: QuizAttemptScreen(
            quiz: FakeStudentQuizRepository.sampleQuiz,
            repository: repository,
            watermark: 'student',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final explanation = find.text('عرفني الإجابة الصحيحة');
      expect(explanation, findsOneWidget);
      expect(
        tester.getTopLeft(explanation).dy,
        lessThan(tester.getTopLeft(find.byType(Image)).dy),
      );
      await tester.tap(explanation);
      await tester.pumpAndSettle();
      expect(find.text('شرح الإجابة'), findsOneWidget);
      expect(repository.requestedVideo, (
        FakeStudentQuizRepository.sampleQuiz.courseId,
        'video',
      ));
      expect(repository.submitCalls, 0);

      await tester.tap(find.byIcon(Icons.close_rounded));
      await tester.pumpAndSettle();
      expect(find.textContaining('سؤال له شرح'), findsOneWidget);
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('سؤال بلا شرح'), findsOneWidget);
      expect(find.text('عرفني الإجابة الصحيحة'), findsNothing);
    },
  );
}

class _QuizWithExplanation extends FakeStudentQuizRepository {
  (String, String)? requestedVideo;

  @override
  Future<BunnyEmbedCredentials> requestExplanationVideo({
    required String courseId,
    required String videoId,
  }) async {
    requestedVideo = (courseId, videoId);
    throw const QuizFailure('تعذّر تحميل فيديو الاختبار');
  }

  @override
  Future<List<QuizQuestion>> loadQuestions({required String quizId}) async => [
    QuizQuestion(
      id: 'explanation-question',
      quizId: quizId,
      text: 'سؤال له شرح',
      options: const {'a': 'اختيار أول', 'b': 'اختيار ثانٍ'},
      marks: 1,
      orderIndex: 1,
      imageUrl: 'https://example.invalid/question.png',
      explanationVideoId: ' video ',
    ),
    QuizQuestion(
      id: 'no-explanation-question',
      quizId: quizId,
      text: 'سؤال بلا شرح',
      options: const {'a': 'اختيار أول', 'b': 'اختيار ثانٍ'},
      marks: 1,
      orderIndex: 2,
      explanationVideoId: '  ',
    ),
  ];
}
