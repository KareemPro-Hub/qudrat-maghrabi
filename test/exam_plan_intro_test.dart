import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/app/qudrat_maghrabi_app.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan_screen.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/data/whats_new_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes/fake_account_repository.dart';
import 'fakes/fake_auth_repository.dart';
import 'fakes/fake_student_home_repository.dart';
import 'fakes/fake_student_learning_repository.dart';
import 'fakes/fake_student_quiz_repository.dart';

class _NoExamPlan implements ExamPlanRepository {
  @override
  Future<ExamPlan?> load() async => null;

  @override
  Future<void> save(ExamPlan plan) async {}
}

QudratMaghrabiApp _app(FakeAuthRepository auth) => QudratMaghrabiApp(
  authRepository: auth,
  accountRepository: FakeAccountRepository(),
  studentHomeRepository: FakeStudentHomeRepository(),
  studentLearningRepository: FakeStudentLearningRepository(),
  studentQuizRepository: FakeStudentQuizRepository(),
  examPlanRepository: _NoExamPlan(),
  whatsNewService: const WhatsNewService(currentVersion: '1.1.11'),
);

void main() {
  setUp(
    () => SharedPreferences.setMockInitialValues({
      'remember_me': true,
      'whats_new_seen_version': '1.1.10',
    }),
  );

  testWidgets(
    'English countdown opens the native exam plan from an existing session',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(360, 670));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final auth = FakeAuthRepository(
        restoredProfile: FakeAuthRepository.studentProfile,
      );
      await tester.pumpWidget(_app(auth));
      await tester.pumpAndSettle();

      expect(find.text('18'), findsOneWidget);
      expect(find.text('١٨'), findsNothing);
      final button = find.byKey(const Key('exam-plan-intro-start'));
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(find.byType(ExamPlanScreen), findsOneWidget);
      expect(auth.signInCalls, 0);
      expect(auth.signOutCalls, 0);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'start before sign-in opens the plan after login and shows the card once',
    (tester) async {
      final auth = FakeAuthRepository();
      await tester.pumpWidget(_app(auth));
      await tester.pumpAndSettle();
      final button = find.byKey(const Key('exam-plan-intro-start'));
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const Key('email-input')),
        'student@example.com',
      );
      await tester.enterText(
        find.byKey(const Key('password-input')),
        'test-password',
      );
      final login = find.text('تسجيل الدخول');
      await tester.ensureVisible(login);
      await tester.tap(login);
      await tester.pumpAndSettle();
      expect(find.byType(ExamPlanScreen), findsOneWidget);
      expect(auth.signInCalls, 1);

      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
      await tester.pumpWidget(_app(FakeAuthRepository()));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('exam-plan-intro-title')), findsNothing);
      expect(find.byKey(const Key('email-input')), findsOneWidget);
    },
  );
}
