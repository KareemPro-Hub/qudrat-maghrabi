import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:qudrat_maghrabi_app/core/presentation/brand_launch_gate.dart';
import 'package:qudrat_maghrabi_app/features/app_update/data/app_update_service.dart';
import 'package:qudrat_maghrabi_app/features/app_update/presentation/app_update_gate.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_theme.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_theme_mode.dart';
import 'package:qudrat_maghrabi_app/features/account/data/account_repository.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/auth_repository.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/biometric_lock_service.dart';
import 'package:qudrat_maghrabi_app/features/auth/presentation/auth_gate.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/data/golden_live_repository.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_repository.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/notification_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_home/data/student_home_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/data/student_learning_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_practice_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/data/subscription_repository.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/data/whats_new_service.dart';

class QudratMaghrabiApp extends StatefulWidget {
  const QudratMaghrabiApp({
    required this.authRepository,
    required this.accountRepository,
    required this.studentHomeRepository,
    required this.studentLearningRepository,
    required this.studentQuizRepository,
    this.goldenLiveRepository,
    this.privateTutoringRepository,
    this.examPlanRepository,
    this.practiceRepository,
    this.pointsRepository,
    this.subscriptionRepository = const UnavailableSubscriptionRepository(),
    this.notificationRepository = const EmptyNotificationRepository(),
    this.biometricLock,
    this.appUpdateService = const AppUpdateService(),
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
  final AppUpdateService appUpdateService;
  final WhatsNewService whatsNewService;

  @override
  State<QudratMaghrabiApp> createState() => _QudratMaghrabiAppState();
}

class _QudratMaghrabiAppState extends State<QudratMaghrabiApp> {
  final _themeController = QmThemeModeController();

  @override
  void initState() {
    super.initState();
    _themeController.load();
    // قبل أي دخول: نفرّق بين التثبيت الجديد والتحديث لشاشة «الجديد في التحديث».
    widget.whatsNewService.recordLaunch();
  }

  @override
  void dispose() {
    _themeController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return QmThemeModeScope(
      controller: _themeController,
      child: ListenableBuilder(
        listenable: _themeController,
        builder: (context, _) => MaterialApp(
          debugShowCheckedModeBanner: false,
          title: 'قدرات المغربي',
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: QmTheme.light,
          darkTheme: QmTheme.dark,
          themeMode: _themeController.themeMode,
          builder: (context, child) {
            final isDark = Theme.of(context).brightness == Brightness.dark;
            QmColors.useDarkPalette = isDark;
            final overlayStyle =
                (isDark
                        ? SystemUiOverlayStyle.light
                        : SystemUiOverlayStyle.dark)
                    .copyWith(
                      statusBarColor: Colors.transparent,
                      systemNavigationBarColor: isDark
                          ? const Color(0xFF100B18)
                          : const Color(0xFFF9F7FF),
                      systemNavigationBarIconBrightness: isDark
                          ? Brightness.light
                          : Brightness.dark,
                    );
            return AnnotatedRegion<SystemUiOverlayStyle>(
              value: overlayStyle,
              child: Directionality(
                textDirection: TextDirection.rtl,
                child: child ?? const SizedBox.shrink(),
              ),
            );
          },
          home: BrandLaunchGate(
            child: AppUpdateGate(
              service: widget.appUpdateService,
              child: AuthGate(
                authRepository: widget.authRepository,
                accountRepository: widget.accountRepository,
                studentHomeRepository: widget.studentHomeRepository,
                studentLearningRepository: widget.studentLearningRepository,
                studentQuizRepository: widget.studentQuizRepository,
                goldenLiveRepository: widget.goldenLiveRepository,
                privateTutoringRepository: widget.privateTutoringRepository,
                examPlanRepository: widget.examPlanRepository,
                practiceRepository: widget.practiceRepository,
                pointsRepository: widget.pointsRepository,
                subscriptionRepository: widget.subscriptionRepository,
                notificationRepository: widget.notificationRepository,
                biometricLock: widget.biometricLock,
                whatsNewService: widget.whatsNewService,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
