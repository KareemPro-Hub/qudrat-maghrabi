import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan_intro_screen.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/data/whats_new_service.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/features/account/data/account_repository.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/auth_repository.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/biometric_lock_service.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/remember_me_service.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/account_role.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/auth_profile.dart';
import 'package:qudrat_maghrabi_app/features/auth/presentation/login_screen.dart';
import 'package:qudrat_maghrabi_app/features/auth/presentation/reset_password_screen.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/data/golden_live_repository.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_repository.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/notification_repository.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/push_notification_service.dart';
import 'package:qudrat_maghrabi_app/features/student_home/data/student_home_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_home/presentation/student_home_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/data/student_learning_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_practice_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/data/subscription_repository.dart';

class AuthGate extends StatefulWidget {
  const AuthGate({
    required this.authRepository,
    required this.accountRepository,
    required this.studentHomeRepository,
    required this.studentLearningRepository,
    required this.studentQuizRepository,
    required this.goldenLiveRepository,
    this.privateTutoringRepository,
    this.examPlanRepository,
    this.practiceRepository,
    this.pointsRepository,
    required this.subscriptionRepository,
    required this.notificationRepository,
    this.biometricLock,
    this.rememberMe,
    this.pushNotificationService,
    this.whatsNewService = const WhatsNewService(),
    super.key,
  });

  final AuthRepository authRepository;
  final AccountRepository accountRepository;
  final StudentHomeRepository studentHomeRepository;
  final StudentLearningRepository studentLearningRepository;
  final StudentQuizRepository studentQuizRepository;
  final GoldenLiveRepository? goldenLiveRepository;
  final PrivateTutoringRepository? privateTutoringRepository;
  final ExamPlanRepository? examPlanRepository;
  final StudentPracticeRepository? practiceRepository;
  final StudentPointsRepository? pointsRepository;
  final SubscriptionRepository subscriptionRepository;
  final NotificationRepository notificationRepository;
  final BiometricLockService? biometricLock;
  final RememberMeService? rememberMe;
  final PushNotificationService? pushNotificationService;
  final WhatsNewService whatsNewService;

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> with WidgetsBindingObserver {
  AuthProfile? _profile;
  bool _restoringSession = true;
  bool _sessionNeedsRetry = false;
  bool _showExamPlanIntro = false;
  bool _openExamPlanAfterLogin = false;
  late final _introAvailability = widget.examPlanRepository == null
      ? Future.value(false)
      : widget.whatsNewService.shouldShowExamPlanIntro();
  bool _passwordRecoveryPending = false;
  // قفل البصمة بيتفعّل عند فتح التطبيق على جلسة محفوظة فقط، مش بعد تسجيل
  // دخول جديد لأن الطالب يكون أكّد هويته بكلمة المرور لسه.
  bool _locked = false;
  bool _unlocking = false;
  StreamSubscription<void>? _passwordRecoverySubscription;
  late final BiometricLockService _biometricLock =
      widget.biometricLock ?? BiometricLockService();
  late final RememberMeService _rememberMe =
      widget.rememberMe ?? RememberMeService();
  late final PushNotificationService _pushNotifications =
      widget.pushNotificationService ?? PushNotificationService();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _passwordRecoverySubscription = widget.authRepository.passwordRecoveryEvents
        .listen((_) {
          if (!mounted) return;
          // شاشة "عيّن كلمة مرور جديدة" بتتعرض كجسم AuthGate نفسه (الصفحة
          // الأولى)، بينما "نسيت كلمة المرور" و"إنشاء حساب" بيتفتحوا كصفحات
          // فوقها. من غير إغلاق الصفحات دي، الطالب بيرجع من رابط البريد
          // ويلاقي نفسه لسه على شاشة "راجع بريدك الإلكتروني" وشاشة كلمة
          // المرور الجديدة مغطّاة تحتها، فيفتكر إن الرابط مش شغال.
          Navigator.maybeOf(context)?.popUntil((route) => route.isFirst);
          setState(() {
            _passwordRecoveryPending = true;
            _restoringSession = false;
            _sessionNeedsRetry = false;
            _profile = null;
          });
        });
    unawaited(_prepareExamPlanIntro());
    unawaited(_restoreSession());
  }

  Future<void> _prepareExamPlanIntro() async {
    final show = await _introAvailability;
    if (mounted && show) setState(() => _showExamPlanIntro = true);
  }

  void _finishExamPlanIntro({required bool start}) {
    if (!_showExamPlanIntro) return;
    setState(() {
      _showExamPlanIntro = false;
      _openExamPlanAfterLogin = start;
    });
    unawaited(widget.whatsNewService.markExamPlanIntroSeen());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _sessionNeedsRetry) {
      unawaited(_retrySession());
    }
  }

  Future<void> _retrySession() async {
    if (_restoringSession || !_sessionNeedsRetry) return;
    setState(() {
      _restoringSession = true;
      _sessionNeedsRetry = false;
    });
    await _restoreSession();
  }

  Future<void> _restoreSession() async {
    // Only an explicit "do not remember me" choice should clear a saved
    // session at launch. Restore failures can be retried without signing out.
    final remember = await _rememberMe.isEnabled();
    AuthProfile? profile;
    try {
      if (remember) {
        profile = await widget.authRepository.restoreSession();
      } else if (widget.authRepository.hasStoredSession) {
        await widget.authRepository.signOut();
      }
    } catch (_) {
      // The saved session is still usable after a temporary failure.
    }
    if (!mounted || _passwordRecoveryPending) return;
    final canRetry =
        remember && profile == null && widget.authRepository.hasStoredSession;
    final locked =
        (profile != null || canRetry) && await _biometricLock.isEnabled();
    if (!mounted || _passwordRecoveryPending) return;
    setState(() {
      _profile = profile;
      _locked = locked;
      _sessionNeedsRetry = canRetry && !locked;
      _restoringSession = false;
    });
    if (_locked && profile != null) unawaited(_unlock());
  }

  Future<void> _unlock() async {
    if (_unlocking) return;
    setState(() => _unlocking = true);
    final unlocked = await _biometricLock.authenticate();
    if (!mounted) return;
    if (unlocked && _profile == null) {
      // الجلسة محفوظة لكن ملف الطالب ما اتحمّلش، فنعيد المحاولة بعد التأكيد.
      AuthProfile? profile;
      try {
        profile = await widget.authRepository.restoreSession();
      } catch (_) {
        profile = null;
      }
      if (!mounted) return;
      setState(() {
        _unlocking = false;
        _profile = profile;
        if (profile != null || !widget.authRepository.hasStoredSession) {
          _locked = false;
        }
      });
      return;
    }
    setState(() {
      _unlocking = false;
      if (unlocked) _locked = false;
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _passwordRecoverySubscription?.cancel();
    super.dispose();
  }

  Future<void> _signOut() async {
    _sessionNeedsRetry = false;
    // فشل نداء الخروج (نت مقطوع) مكانش المفروض يمنع الخروج من الواجهة نفسها.
    try {
      await _pushNotifications.unregisterCurrentDevice(
        repository: widget.notificationRepository,
      );
    } catch (_) {}
    try {
      await widget.authRepository.signOut();
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _profile = null;
      _locked = false;
      _sessionNeedsRetry = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_passwordRecoveryPending) {
      return ResetPasswordScreen(
        authRepository: widget.authRepository,
        onCompleted: () {
          if (!mounted) return;
          setState(() {
            _passwordRecoveryPending = false;
            _profile = null;
            _restoringSession = false;
          });
        },
        onCancelled: () async {
          // الشاشة دي PopScope(canPop: false)، فلو نداء الخروج رمى استثناء كان
          // الزرار ما بيعملش حاجة والمستخدم يفضل محبوس فيها.
          try {
            await widget.authRepository.signOut();
          } catch (_) {}
          if (!mounted) return;
          setState(() {
            _passwordRecoveryPending = false;
            _profile = null;
            _restoringSession = false;
          });
        },
      );
    }

    if (_restoringSession) {
      return const _SessionLoadingScreen();
    }

    if (_locked) {
      return _BiometricLockScreen(
        busy: _unlocking,
        onUnlock: _unlock,
        onSignOut: _signOut,
      );
    }

    if (_sessionNeedsRetry) {
      return _SessionRetryScreen(onRetry: _retrySession, onSignOut: _signOut);
    }

    final profile = _profile;
    if (_showExamPlanIntro &&
        (profile == null || profile.role == AccountRole.student)) {
      return ExamPlanIntroScreen(
        onStart: () => _finishExamPlanIntro(start: true),
        onDismiss: () => _finishExamPlanIntro(start: false),
      );
    }
    if (profile == null) {
      return LoginScreen(
        authRepository: widget.authRepository,
        rememberMe: _rememberMe,
        onSignedIn: (signedInProfile) {
          setState(() => _profile = signedInProfile);
        },
      );
    }

    if (profile.role == AccountRole.student) {
      return StudentHomeScreen(
        profile: profile,
        repository: widget.studentHomeRepository,
        learningRepository: widget.studentLearningRepository,
        quizRepository: widget.studentQuizRepository,
        goldenLiveRepository: widget.goldenLiveRepository,
        privateTutoringRepository: widget.privateTutoringRepository,
        examPlanRepository: widget.examPlanRepository,
        practiceRepository: widget.practiceRepository,
        pointsRepository: widget.pointsRepository,
        openExamPlanOnStart: _openExamPlanAfterLogin,
        onExamPlanOpened: () => _openExamPlanAfterLogin = false,
        subscriptionRepository: widget.subscriptionRepository,
        notificationRepository: widget.notificationRepository,
        pushNotificationService: _pushNotifications,
        whatsNewService: widget.whatsNewService,
        accountRepository: widget.accountRepository,
        onProfileUpdated: (updatedProfile) {
          setState(() => _profile = updatedProfile);
        },
        onAccountDeleted: () async {
          if (!mounted) return;
          setState(() => _profile = null);
        },
        onSignOut: _signOut,
      );
    }

    return _StudentOnlyScreen(onSignOut: _signOut);
  }
}

class _BiometricLockScreen extends StatelessWidget {
  const _BiometricLockScreen({
    required this.busy,
    required this.onUnlock,
    required this.onSignOut,
  });

  final bool busy;
  final Future<void> Function() onUnlock;
  final Future<void> Function() onSignOut;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Image.asset('assets/brand/qudrat_maghrabi_logo.png', width: 128),
              const SizedBox(height: 28),
              Icon(Icons.fingerprint_rounded, color: QmColors.accent, size: 58),
              const SizedBox(height: 14),
              const Text(
                'التطبيق مقفول',
                textAlign: TextAlign.center,
                style: TextStyle(fontWeight: FontWeight.w900, fontSize: 20),
              ),
              const SizedBox(height: 8),
              const Text(
                'أكّد هويتك بالبصمة لفتح حسابك',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 24),
              FilledButton(
                key: const Key('biometric-unlock-button'),
                onPressed: busy ? null : onUnlock,
                child: Text(busy ? 'جارٍ التحقق...' : 'فتح بالبصمة'),
              ),
              const SizedBox(height: 6),
              TextButton(
                key: const Key('biometric-signout-button'),
                onPressed: busy ? null : onSignOut,
                child: const Text('تسجيل الخروج'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StudentOnlyScreen extends StatelessWidget {
  const _StudentOnlyScreen({required this.onSignOut});

  final Future<void> Function() onSignOut;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.school_rounded, color: QmColors.pink, size: 52),
              const SizedBox(height: 16),
              const Text(
                'هذه المنصة مخصّصة لحسابات الطلاب فقط',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: onSignOut,
                child: const Text('تسجيل الخروج'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SessionRetryScreen extends StatelessWidget {
  const _SessionRetryScreen({required this.onRetry, required this.onSignOut});

  final Future<void> Function() onRetry;
  final Future<void> Function() onSignOut;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'تعذّر استعادة جلستك مؤقتًا',
                  style: Theme.of(context).textTheme.titleLarge,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                const Text(
                  'تحقّق من الاتصال وحاول مرة أخرى للمتابعة بحسابك.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: onRetry,
                  child: const Text('إعادة المحاولة'),
                ),
                TextButton(
                  onPressed: onSignOut,
                  child: const Text('تسجيل الخروج'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SessionLoadingScreen extends StatelessWidget {
  const _SessionLoadingScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image.asset('assets/brand/qudrat_maghrabi_logo.png', width: 138),
            const SizedBox(height: 24),
            const CircularProgressIndicator(color: QmColors.pink),
          ],
        ),
      ),
    );
  }
}
