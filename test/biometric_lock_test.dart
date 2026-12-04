import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/app/qudrat_maghrabi_app.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fakes/fake_account_repository.dart';
import 'fakes/fake_auth_repository.dart';
import 'fakes/fake_biometric_lock_service.dart';
import 'fakes/fake_student_home_repository.dart';
import 'fakes/fake_student_learning_repository.dart';
import 'fakes/fake_student_quiz_repository.dart';

QudratMaghrabiApp _createApp(
  FakeAuthRepository authRepository,
  FakeBiometricLockService lock,
) {
  return QudratMaghrabiApp(
    authRepository: authRepository,
    accountRepository: FakeAccountRepository(),
    studentHomeRepository: FakeStudentHomeRepository(),
    studentLearningRepository: FakeStudentLearningRepository(),
    studentQuizRepository: FakeStudentQuizRepository(),
    biometricLock: lock,
  );
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a saved session stays locked until the biometric check passes', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository(
      restoredProfile: FakeAuthRepository.studentProfile,
    );
    final lock = FakeBiometricLockService(
      enabled: true,
      authenticateResult: false,
    );

    await tester.pumpWidget(_createApp(authRepository, lock));
    await tester.pumpAndSettle();

    expect(find.text('التطبيق مقفول'), findsOneWidget);
    expect(lock.authenticateCalls, 1);

    lock.authenticateResult = true;
    await tester.tap(find.byKey(const Key('biometric-unlock-button')));
    await tester.pumpAndSettle();

    expect(find.text('التطبيق مقفول'), findsNothing);
  });

  testWidgets(
    'a temporary restore failure keeps the session and offers the biometric unlock',
    (tester) async {
      // الاستعادة فشلت مؤقتًا (نت ضعيف) لكن الجلسة لسه محفوظة على الجهاز.
      final authRepository = FakeAuthRepository()..storedSession = true;
      final lock = FakeBiometricLockService(
        enabled: true,
        authenticateResult: false,
      );

      await tester.pumpWidget(_createApp(authRepository, lock));
      await tester.pumpAndSettle();

      // المفروض ما نطلبش كلمة المرور، ونعرض البصمة بدلها.
      expect(find.text('التطبيق مقفول'), findsOneWidget);
      expect(find.byKey(const Key('biometric-unlock-button')), findsOneWidget);
      expect(authRepository.signOutCalls, 0);

      // بعد نجاح البصمة بنعيد محاولة الاستعادة ونفتح الحساب.
      lock.authenticateResult = true;
      authRepository.restoredProfile = FakeAuthRepository.studentProfile;
      await tester.tap(find.byKey(const Key('biometric-unlock-button')));
      await tester.pumpAndSettle();

      expect(find.text('التطبيق مقفول'), findsNothing);
    },
  );

  testWidgets(
    'a temporary connection failure offers retry without replacing the saved login',
    (tester) async {
      final authRepository = FakeAuthRepository()..storedSession = true;
      await tester.pumpWidget(
        _createApp(authRepository, FakeBiometricLockService()),
      );
      await tester.pumpAndSettle();

      expect(find.text('تعذّر استعادة جلستك مؤقتًا'), findsOneWidget);
      expect(find.byKey(const Key('email-input')), findsNothing);
      expect(authRepository.signOutCalls, 0);

      authRepository.restoredProfile = FakeAuthRepository.studentProfile;
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();
      expect(find.text('تعذّر استعادة جلستك مؤقتًا'), findsNothing);
      expect(find.byKey(const Key('email-input')), findsNothing);
      expect(authRepository.signInCalls, 0);
      expect(authRepository.signOutCalls, 0);
    },
  );

  testWidgets(
    'a pre-existing session survives the first launch of a new app version',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        'remember_me': true,
        'whats_new_seen_version': '1.1.10',
      });
      final authRepository = FakeAuthRepository(
        restoredProfile: FakeAuthRepository.studentProfile,
      )..storedSession = true;
      await tester.pumpWidget(
        _createApp(authRepository, FakeBiometricLockService()),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('email-input')), findsNothing);
      expect(authRepository.signInCalls, 0);
      expect(authRepository.signOutCalls, 0);
    },
  );

  testWidgets(
    'login fields identify the username and password to native autofill',
    (tester) async {
      await tester.pumpWidget(
        _createApp(FakeAuthRepository(), FakeBiometricLockService()),
      );
      await tester.pumpAndSettle();

      TextField field(String key) => tester.widget<TextField>(
        find.descendant(
          of: find.byKey(Key(key)),
          matching: find.byType(TextField),
        ),
      );
      expect(field('email-input').autofillHints, [AutofillHints.username]);
      expect(field('password-input').autofillHints, [AutofillHints.password]);
      final group = tester.widget<AutofillGroup>(find.byType(AutofillGroup));
      expect(group.onDisposeAction, AutofillContextAction.cancel);
    },
  );

  testWidgets('a failed restore without a stored session shows the login', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository();
    final lock = FakeBiometricLockService(enabled: true);

    await tester.pumpWidget(_createApp(authRepository, lock));
    await tester.pumpAndSettle();

    expect(find.text('التطبيق مقفول'), findsNothing);
    expect(lock.authenticateCalls, 0);
  });

  testWidgets('a saved session opens directly when the lock is off', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository(
      restoredProfile: FakeAuthRepository.studentProfile,
    );
    final lock = FakeBiometricLockService();

    await tester.pumpWidget(_createApp(authRepository, lock));
    await tester.pumpAndSettle();

    expect(find.text('التطبيق مقفول'), findsNothing);
    expect(lock.authenticateCalls, 0);
  });
}
