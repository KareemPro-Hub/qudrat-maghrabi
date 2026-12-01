import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';

import 'fakes/fake_student_learning_repository.dart';
import 'fakes/fake_student_quiz_repository.dart';

class _Plans implements ExamPlanRepository {
  _Plans(this.plan);
  ExamPlan plan;

  @override
  Future<ExamPlan> load() async => plan;

  @override
  Future<void> save(ExamPlan value) async => plan = value;
}

class _PaidLessons extends FakeStudentLearningRepository {
  @override
  Future<CourseLearningContent> loadCourse({
    required String courseId,
    required String studentId,
  }) async => CourseLearningContent(
    courseId: courseId,
    title: 'Course',
    description: '',
    price: 249,
    hasAccess: true,
    chapters: [],
    ungroupedLessons: const [FakeStudentLearningRepository.sampleLesson],
  );
}

void main() {
  test(
    'matches the web dates and task distribution across year boundaries',
    () {
      expect(examToday(DateTime.utc(2026, 12, 1, 20, 59)).day, 1);
      expect(examToday(DateTime.utc(2026, 12, 1, 21)).day, 2);
      final plan = ExamPlan.fromRow({
        'starts_on': '2026-12-30',
        'exam_date': '2027-01-02',
        'track': 'combined',
        'task_ids': ['lesson:a', 'lesson:b', 'lesson:c', 'quiz:d', 'quiz:e'],
      });
      expect(List.generate(5, (index) => examDateKey(plan.taskDate(index))), [
        '2026-12-30',
        '2026-12-30',
        '2026-12-31',
        '2026-12-31',
        '2027-01-01',
      ]);
      expect(plan.toRow('student')['task_ids'], plan.taskIds);
      expect(plan.toRow('student')['track'], 'combined');
    },
  );

  testWidgets('reads a plan created on the web and edits its allowed path', (
    tester,
  ) async {
    final today = examToday();
    final repository = _Plans(
      ExamPlan(
        startsOn: today,
        examDate: today.add(const Duration(days: 3)),
        track: ExamTrack.foundation,
        taskIds: ['lesson:lesson-1'],
      ),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: ExamPlanScreen(
          repository: repository,
          learning: _PaidLessons(),
          quizzes: FakeStudentQuizRepository(),
          studentId: 'student',
          watermark: 'test',
          onSubscribe: () async {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('الأيام المتبقية · 3'), findsOneWidget);
    expect(find.text('الأعداد العشرية'), findsOneWidget);
    await tester.tap(find.text('تعديل الخطة'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('الأقسام الذهبية فقط'));
    await tester.tap(find.text('احفظ خطتي'));
    await tester.pumpAndSettle();
    expect(repository.plan.track, ExamTrack.golden);
    expect(repository.plan.taskIds, ['lesson:lesson-1']);
    expect(find.text('الأيام المتبقية · 3'), findsOneWidget);
  });
}
