import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_course.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_home_snapshot.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';

import '../../fakes/fake_auth_repository.dart';
import '../../fakes/fake_student_home_repository.dart';
import '../../fakes/fake_student_learning_repository.dart';
import '../../widget_test.dart' show createTestApp;

const _bankWithLessons = StudentCourse(
  id: 'question-bank-course',
  title: 'بنوك الأسئلة والاختبارات',
  description: '',
  price: 249,
  currency: 'EGP',
  level: 'beginner',
  lessonsCount: 2,
  enrolledCount: 0,
  childCoursesCount: 0,
  hasAccess: false,
  progressPercent: 0,
  completedLessons: 0,
);

const _lockedLesson = CourseLesson(
  id: 'bank-lesson-1',
  courseId: 'question-bank-course',
  chapterId: 'bank-chapter',
  title: 'شرح البنك الأول',
  description: '',
  durationMinutes: 20,
  orderIndex: 1,
  isFreePreview: false,
  progress: LessonProgress.empty,
);

const _lockedBankContent = CourseLearningContent(
  courseId: 'question-bank-course',
  title: 'بنوك الأسئلة والاختبارات',
  description: '',
  price: 249,
  hasAccess: false,
  chapters: [
    CourseChapter(
      id: 'bank-chapter',
      title: 'البنك الأول',
      orderIndex: 1,
      lessons: [_lockedLesson],
    ),
  ],
  ungroupedLessons: [],
);

FakeStudentHomeRepository _homeWith(StudentCourse bank) {
  return FakeStudentHomeRepository(
    snapshot: StudentHomeSnapshot(
      bundles: const [FakeStudentHomeRepository.bundle],
      availableCourses: [FakeStudentHomeRepository.previewCourse, bank],
      myCourses: const [],
      unreadNotifications: 0,
    ),
  );
}

Future<void> _tapBank(WidgetTester tester) async {
  final card = find.byKey(const ValueKey('question-bank-course'));
  await tester.scrollUntilVisible(
    card,
    250,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pumpAndSettle();
  await tester.tap(card);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'non-subscriber browses the locked bank, plans open on a lesson',
    (tester) async {
      final learning = FakeStudentLearningRepository()
        ..content = _lockedBankContent;
      await tester.pumpWidget(
        createTestApp(
          FakeAuthRepository(
            restoredProfile: FakeAuthRepository.studentProfile,
          ),
          _homeWith(_bankWithLessons),
          learning,
        ),
      );
      await tester.pumpAndSettle();

      await _tapBank(tester);

      // نفس صفحة المحتوى بتاعة المشترك، مش الباقات.
      expect(find.text('الاشتراك والباقات'), findsNothing);
      expect(find.byKey(const Key('course-cover-hero')), findsOneWidget);
      expect(learning.loadCalls, 1);

      final contentHeading = find.text('محتوى الكورس');
      await tester.scrollUntilVisible(
        contentHeading,
        200,
        scrollable: find.byType(Scrollable).last,
      );
      expect(contentHeading, findsOneWidget);

      final lesson = find.text('شرح البنك الأول');
      await tester.scrollUntilVisible(
        lesson,
        200,
        scrollable: find.byType(Scrollable).last,
      );
      expect(find.byIcon(Icons.lock_outline_rounded), findsWidgets);

      await tester.tap(lesson);
      await tester.pumpAndSettle();
      expect(find.text('الاشتراك والباقات'), findsOneWidget);
    },
  );

  testWidgets('a paid course without any lessons yet still opens the plans', (
    tester,
  ) async {
    final learning = FakeStudentLearningRepository();
    await tester.pumpWidget(
      createTestApp(
        FakeAuthRepository(restoredProfile: FakeAuthRepository.studentProfile),
        _homeWith(FakeStudentHomeRepository.paidCourse),
        learning,
      ),
    );
    await tester.pumpAndSettle();

    await _tapBank(tester);

    expect(find.text('الاشتراك والباقات'), findsOneWidget);
    expect(learning.loadCalls, 0);
  });
}
