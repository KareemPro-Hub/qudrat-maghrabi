import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan_screen.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_gradients.dart';
import 'package:qudrat_maghrabi_app/features/account/data/account_repository.dart';
import 'package:qudrat_maghrabi_app/features/account/presentation/account_screen.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/auth_profile.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/data/golden_live_repository.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/presentation/golden_live_screen.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_repository.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_screen.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/notification_repository.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/push_notification_service.dart';
import 'package:qudrat_maghrabi_app/features/notifications/presentation/notification_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_home/data/student_home_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_course.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_home_snapshot.dart';
import 'package:qudrat_maghrabi_app/features/student_home/presentation/verbal_section_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/data/student_learning_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/presentation/course_overview_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_models.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_widgets.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/golden_simulation_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_mistakes_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_practice_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_list_screen.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/data/subscription_repository.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/domain/student_subscription.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/domain/subscription_plan.dart';
import 'package:qudrat_maghrabi_app/features/subscriptions/presentation/store_subscription_screen.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/data/whats_new_service.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/presentation/whats_new_screen.dart';

class StudentHomeScreen extends StatefulWidget {
  const StudentHomeScreen({
    required this.profile,
    required this.repository,
    required this.learningRepository,
    required this.quizRepository,
    required this.goldenLiveRepository,
    this.privateTutoringRepository,
    required this.subscriptionRepository,
    required this.notificationRepository,
    required this.accountRepository,
    required this.onProfileUpdated,
    required this.onAccountDeleted,
    required this.onSignOut,
    this.examPlanRepository,
    this.practiceRepository,
    this.pointsRepository,
    this.openExamPlanOnStart = false,
    this.onExamPlanOpened,
    this.whatsNewService = const WhatsNewService(),
    this.pushNotificationService,
    super.key,
  });

  final AuthProfile profile;
  final StudentHomeRepository repository;
  final StudentLearningRepository learningRepository;
  final StudentQuizRepository quizRepository;
  final GoldenLiveRepository? goldenLiveRepository;
  final PrivateTutoringRepository? privateTutoringRepository;
  final ExamPlanRepository? examPlanRepository;
  final StudentPracticeRepository? practiceRepository;
  final StudentPointsRepository? pointsRepository;
  final bool openExamPlanOnStart;
  final VoidCallback? onExamPlanOpened;
  final SubscriptionRepository subscriptionRepository;
  final NotificationRepository notificationRepository;
  final AccountRepository accountRepository;
  final ValueChanged<AuthProfile> onProfileUpdated;
  final Future<void> Function() onAccountDeleted;
  final Future<void> Function() onSignOut;
  final WhatsNewService whatsNewService;
  final PushNotificationService? pushNotificationService;

  @override
  State<StudentHomeScreen> createState() => _StudentHomeScreenState();
}

class _StudentHomeScreenState extends State<StudentHomeScreen> {
  final _scrollController = ScrollController();
  late Future<StudentHomeSnapshot> _snapshotFuture;
  StudentPointsSummary? _pointsSummary;
  int _selectedNavigationIndex = 0;
  bool _quantitativeCatalog = false;
  bool _paymentReminderDismissed = false;
  late final PushNotificationService _pushNotifications =
      widget.pushNotificationService ?? PushNotificationService();

  @override
  void initState() {
    super.initState();
    _snapshotFuture = _load();
    unawaited(_loadPoints());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (widget.openExamPlanOnStart) {
        widget.onExamPlanOpened?.call();
        unawaited(_openExamPlan());
      } else if (widget.examPlanRepository == null ||
          !widget.whatsNewService.isExamPlanRelease) {
        unawaited(_showWhatsNewIfNeeded());
      }
      unawaited(_syncPushNotifications());
    });
  }

  Future<void> _syncPushNotifications() async {
    await _pushNotifications.syncForStudent(
      repository: widget.notificationRepository,
      onNotificationTap: () {
        if (!mounted) return;
        unawaited(_openNotifications());
      },
    );
  }

  Future<void> _loadPoints() async {
    final repo = widget.pointsRepository;
    if (repo == null) return;
    final summary = await repo.loadSummary();
    if (!mounted) return;
    setState(() => _pointsSummary = summary);
  }

  Future<void> _openPoints() async {
    final repo = widget.pointsRepository;
    if (repo == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => StudentPointsScreen(
          repository: repo,
          initialSummary: _pointsSummary,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openPrivateTutoring() async {
    final repo = widget.privateTutoringRepository;
    if (repo == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => PrivateTutoringScreen(
          repository: repo,
          initialPhone: widget.profile.phone,
          studentEmail: widget.profile.email,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openExamPlan() async {
    final planRepository = widget.examPlanRepository;
    if (planRepository == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => ExamPlanScreen(
          repository: planRepository,
          studentId: widget.profile.id,
          learning: widget.learningRepository,
          quizzes: widget.quizRepository,
          pointsRepository: widget.pointsRepository,
          watermark: _watermarkLabel,
          onSubscribe: _showSubscriptions,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openNotifications() async {
    unawaited(_pushNotifications.clearBadge());
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => NotificationScreen(
          userId: widget.profile.id,
          repository: widget.notificationRepository,
          onOpenExamPlan: widget.examPlanRepository == null
              ? null
              : _openExamPlan,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  /// بعد التحديث، مرة واحدة لكل إصدار: شاشة مزايا الإصدار الجديد.
  Future<void> _showWhatsNewIfNeeded() async {
    final service = widget.whatsNewService;
    final highlights = await service.takePendingHighlights();
    if (!mounted || highlights.isEmpty) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => WhatsNewScreen(
          version: service.currentVersion,
          highlights: highlights,
        ),
      ),
    );
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  Future<StudentHomeSnapshot> _load() {
    return widget.repository.load(studentId: widget.profile.id);
  }

  Future<void> _refresh() async {
    final next = _load();
    setState(() {
      _snapshotFuture = next;
    });
    unawaited(_loadPoints());
    await next;
  }

  void _onNavigationTap(int index, {bool quantitativeCatalog = false}) {
    setState(() {
      _selectedNavigationIndex = index;
      _quantitativeCatalog = quantitativeCatalog;
    });
    if (index != 0) return;
    if (_scrollController.hasClients) {
      _scrollController.animateTo(
        0,
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      extendBody: false,
      body: _buildSelectedSection(),
      bottomNavigationBar: _GlassNavigationBar(
        selectedIndex: _selectedNavigationIndex,
        onTap: _onNavigationTap,
      ),
    );
  }

  Widget _buildSelectedSection() {
    if (_selectedNavigationIndex == 2) {
      final liveRepository = widget.goldenLiveRepository;
      return QuizListScreen(
        repository: widget.quizRepository,
        watermark: _watermarkLabel,
        onSubscribe: _showSubscriptions,
        onBack: () => _onNavigationTap(0),
        onOpenSimulation: widget.practiceRepository == null
            ? null
            : _openSimulation,
        onOpenLiveCourse: liveRepository == null
            ? null
            : () => Navigator.of(context).push<void>(
                MaterialPageRoute(
                  builder: (_) => GoldenLiveScreen(repository: liveRepository),
                ),
              ),
      );
    }
    if (_selectedNavigationIndex == 3) {
      return AccountScreen(
        profile: widget.profile,
        repository: widget.accountRepository,
        subscriptionRepository: widget.subscriptionRepository,
        onProfileUpdated: widget.onProfileUpdated,
        onSignOut: widget.onSignOut,
        onAccountDeleted: widget.onAccountDeleted,
        onBack: () => _onNavigationTap(0),
      );
    }

    return DecoratedBox(
      decoration: BoxDecoration(gradient: QmGradients.softBackground),
      child: SafeArea(
        bottom: false,
        child: FutureBuilder<StudentHomeSnapshot>(
          future: _snapshotFuture,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const _HomeLoadingView();
            }
            if (snapshot.hasError || !snapshot.hasData) {
              return _HomeErrorView(onRetry: _refresh);
            }
            return _selectedNavigationIndex == 1
                ? _buildCoursesContent(snapshot.data!)
                : _buildContent(snapshot.data!);
          },
        ),
      ),
    );
  }

  Widget _buildContent(StudentHomeSnapshot snapshot) {
    final firstName = widget.profile.fullName
        .trim()
        .split(RegExp(r'\s+'))
        .first;
    final nextCourse = snapshot.continueCourse ?? snapshot.recommendedCourse;
    StudentCourse? previewCourse;
    for (final course in snapshot.availableCourses) {
      if (course.hasFreePreview) {
        previewCourse = course;
        break;
      }
    }
    final otherCourses = snapshot.availableCourses
        .where((course) => course.id != previewCourse?.id)
        .toList(growable: false);

    return RefreshIndicator(
      color: QmColors.pink,
      onRefresh: _refresh,
      child: CustomScrollView(
        controller: _scrollController,
        physics: const AlwaysScrollableScrollPhysics(
          parent: BouncingScrollPhysics(),
        ),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 150),
            sliver: SliverList.list(
              children: [
                _HomeHeader(
                  firstName: firstName,
                  unreadNotifications: snapshot.unreadNotifications,
                  pointsSummary: _pointsSummary,
                  onPointsTap: widget.pointsRepository == null
                      ? null
                      : _openPoints,
                  onNotificationTap: _openNotifications,
                ),
                const SizedBox(height: 20),
                if (_pointsSummary != null) ...[
                  StudentPointsLeaderboardCard(
                    summary: _pointsSummary!,
                    onOpenDetails: _openPoints,
                  ),
                  const SizedBox(height: 20),
                ],
                if (snapshot.verbalCoverCourse != null) ...[
                  _SubjectCoversStrip(
                    quantitativeCourse: snapshot.quantitativeCoverCourse,
                    verbalCourse: snapshot.verbalCoverCourse,
                    onOpenQuantitative: () =>
                        _onNavigationTap(1, quantitativeCatalog: true),
                    onOpenVerbal: () => _openVerbalCover(snapshot),
                  ),
                  const SizedBox(height: 20),
                ],
                if (widget.examPlanRepository != null) ...[
                  OutlinedButton.icon(
                    onPressed: _openExamPlan,
                    icon: const Icon(Icons.calendar_month_outlined),
                    label: const Text('خطة اختبارك'),
                  ),
                  const SizedBox(height: 16),
                ],
                if (widget.privateTutoringRepository != null) ...[
                  PrivateTutoringBannerCard(onTap: _openPrivateTutoring),
                  const SizedBox(height: 16),
                ],
                if (widget.practiceRepository != null ||
                    snapshot.hasVerbalAccess) ...[
                  Wrap(
                    spacing: 10,
                    runSpacing: 6,
                    children: [
                      if (widget.practiceRepository != null) ...[
                        OutlinedButton.icon(
                          onPressed: _openMistakes,
                          icon: const Icon(Icons.fact_check_outlined),
                          label: const Text('أخطائي'),
                        ),
                        OutlinedButton.icon(
                          onPressed: _openSimulation,
                          icon: const Icon(Icons.timer_outlined),
                          label: const Text('تحدّي المحاكاة'),
                        ),
                      ],
                      if (snapshot.hasVerbalAccess)
                        OutlinedButton.icon(
                          onPressed: _openVerbalGolden,
                          icon: const Icon(Icons.workspace_premium_outlined),
                          label: const Text('الأقسام الذهبية للفظي'),
                        ),
                      if (snapshot.hasVerbalAccess)
                        OutlinedButton.icon(
                          onPressed: _openComprehensive,
                          icon: const Icon(Icons.assignment_outlined),
                          label: const Text('الاختبارات الشاملة'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                ],
                if (snapshot.shouldRemindPayment &&
                    !_paymentReminderDismissed) ...[
                  _PaymentReminderBanner(
                    onComplete: _showSubscriptions,
                    onDismiss: () =>
                        setState(() => _paymentReminderDismissed = true),
                  ),
                  const SizedBox(height: 20),
                ],
                if (previewCourse != null)
                  _FreeCourseSurpriseCard(
                    course: previewCourse,
                    onTap: () => _showCourseDetails(previewCourse!),
                  ),
                if (nextCourse != null &&
                    nextCourse.id != previewCourse?.id) ...[
                  const SizedBox(height: 30),
                  _SectionTitle(
                    title: snapshot.continueCourse == null
                        ? 'ابدأ رحلتك'
                        : 'تابع من حيث توقفت',
                    subtitle: snapshot.continueCourse == null
                        ? 'ابدأ بأول 3 دروس مجانية'
                        : 'أكمل خطوتك التالية نحو هدفك',
                  ),
                  const SizedBox(height: 14),
                  _ContinueCard(
                    course: nextCourse,
                    onTap: () => _showCourseDetails(nextCourse),
                  ),
                ],
                if (otherCourses.isNotEmpty) ...[
                  const SizedBox(height: 32),
                  _SectionTitle(
                    title: 'اكتشف باقي الكورسات',
                    subtitle: 'واصل رحلتك نحو هدفك',
                    trailing: otherCourses.length == 1
                        ? 'كورس واحد'
                        : '${otherCourses.length} كورسات',
                  ),
                  const SizedBox(height: 14),
                  // كورس واحد بس؟ يتعرض بارتفاع طبيعي مرن بدون قص أو تداخل؛
                  // ومن كورسين وفوق يتعرض شريط أفقي بارتفاع مريح يناسب خطوط العربي.
                  if (otherCourses.length == 1)
                    _CourseCard(
                      key: ValueKey(otherCourses.first.id),
                      course: otherCourses.first,
                      onTap: () => _openCourse(otherCourses.first),
                    )
                  else
                    SizedBox(
                      height: 392,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        physics: const BouncingScrollPhysics(),
                        padding: const EdgeInsetsDirectional.only(end: 2),
                        itemCount: otherCourses.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 14),
                        itemBuilder: (context, index) {
                          final course = otherCourses[index];
                          return SizedBox(
                            width: 286,
                            child: _CourseCard(
                              key: ValueKey(course.id),
                              course: course,
                              compactHorizontal: true,
                              onTap: () => _openCourse(course),
                            ),
                          );
                        },
                      ),
                    ),
                ],
                const SizedBox(height: 24),
                _SubscriptionStatusCard(
                  subscription: snapshot.subscription,
                  onTap: _showSubscriptions,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCoursesContent(StudentHomeSnapshot snapshot) {
    final isTablet = MediaQuery.sizeOf(context).width >= 700;
    final courses = _quantitativeCatalog
        ? snapshot.quantitativeCourses
        : snapshot.availableCourses;

    return RefreshIndicator(
      color: QmColors.pink,
      onRefresh: _refresh,
      child: CustomScrollView(
        key: const Key('courses-tab-content'),
        physics: const AlwaysScrollableScrollPhysics(
          parent: BouncingScrollPhysics(),
        ),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
            sliver: SliverToBoxAdapter(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _quantitativeCatalog ? 'بابا الكمي' : 'كل الكورسات',
                    style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      color: QmColors.textPrimary,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'ابدأ خطتك اليوم، وتقدّم بثبات نحو الـ 100٪',
                    style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                      color: QmColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 24),
                ],
              ),
            ),
          ),
          if (courses.isEmpty)
            const SliverPadding(
              padding: EdgeInsets.fromLTRB(24, 0, 24, 130),
              sliver: SliverToBoxAdapter(child: _EmptyCoursesCard()),
            )
          else if (isTablet)
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 130),
              sliver: SliverGrid(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisExtent: 540,
                  crossAxisSpacing: 24,
                  mainAxisSpacing: 20,
                ),
                delegate: SliverChildBuilderDelegate((context, index) {
                  final course = courses[index];
                  return _CourseCard(
                    key: ValueKey('catalog-${course.id}'),
                    course: course,
                    compactHorizontal: true,
                    onTap: () => _openCourse(course),
                  );
                }, childCount: courses.length),
              ),
            )
          else
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 130),
              sliver: SliverList.separated(
                itemCount: courses.length,
                separatorBuilder: (_, _) => const SizedBox(height: 18),
                itemBuilder: (context, index) {
                  final course = courses[index];
                  return _CourseCard(
                    key: ValueKey('catalog-${course.id}'),
                    course: course,
                    onTap: () => _openCourse(course),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }

  /// غير المشترك بيفتح نفس صفحة محتوى الكورس اللي بيشوفها المشترك (زي بنوك
  /// الأسئلة)، والدروس بتظهر مقفولة؛ الباقات بتظهر لما يضغط على درس مقفول.
  /// القفل الحقيقي وحماية الفيديو على مستوى الدرس والخادم، مش القائمة.
  /// الباقة المجمّعة والكورس اللي لسه مالوش دروس يفتحوا الاشتراك زي الأول.
  Future<void> _openCourse(StudentCourse course) {
    final canPreviewLockedContent = !course.isBundle && course.lessonsCount > 0;
    if (course.isGoldenSections ||
        course.hasAccess ||
        course.hasFreePreview ||
        canPreviewLockedContent) {
      return _showCourseDetails(course);
    }
    return course.isVerbal ? _showVerbalAccess() : _showSubscriptions();
  }

  Future<void> _openVerbalCover(StudentHomeSnapshot snapshot) async {
    if (snapshot.hasVerbalAccess) {
      await _openVerbalSection(snapshot);
      return;
    }
    final courses = snapshot.verbalCourses;
    final course =
        courses
            .where((course) => course.id == CourseLabels.verbalCourseId)
            .firstOrNull ??
        courses.where((course) => course.hasFreePreview).firstOrNull ??
        courses.firstOrNull;
    if (course != null) {
      await _openCourse(course);
    } else {
      await _showVerbalAccess();
    }
  }

  Future<void> _openMistakes() async {
    final repository = widget.practiceRepository;
    if (repository == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => StudentMistakesScreen(
          repository: repository,
          quizRepository: widget.quizRepository,
          watermark: _watermarkLabel,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openVerbalGolden() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => VerbalGoldenScreen(
          repository: widget.quizRepository,
          watermark: _watermarkLabel,
          onSubscribe: _showSubscriptions,
          onSimulation: widget.practiceRepository == null
              ? null
              : () => _openSimulation(verbal: true),
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openSimulation({bool verbal = false}) async {
    final repository = widget.practiceRepository;
    if (repository == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => GoldenSimulationScreen(
          verbal: verbal,
          repository: repository,
          studentId: widget.profile.id,
          onSubscribe: _showSubscriptions,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openComprehensive() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => VerbalComprehensiveQuizzesScreen(
          repository: widget.quizRepository,
          watermark: _watermarkLabel,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  Future<void> _openVerbalSection(StudentHomeSnapshot snapshot) async {
    final verbalBundleIds = snapshot.bundles
        .where((course) => course.isVerbal)
        .map((course) => course.id)
        .toSet();
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => VerbalSectionScreen(
          courses: snapshot.myVerbalCourses,
          verbalBundleIds: verbalBundleIds,
          onOpenGolden: _openVerbalGolden,
          onOpenComprehensive: _openComprehensive,
          onOpenMistakes: widget.practiceRepository == null
              ? null
              : _openMistakes,
          onOpenSimulation: widget.practiceRepository == null
              ? null
              : () => _openSimulation(verbal: true),
          studentId: widget.profile.id,
          watermark: _watermarkLabel,
          learningRepository: widget.learningRepository,
          quizRepository: widget.quizRepository,
          onSubscribe: _showSubscriptions,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _showCourseDetails(StudentCourse course) async {
    if (course.isGoldenSections) {
      _onNavigationTap(2);
      return;
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CourseOverviewScreen(
          courseId: course.id,
          studentId: widget.profile.id,
          watermark: _watermarkLabel,
          repository: widget.learningRepository,
          quizRepository: widget.quizRepository,
          onSubscribe: course.isVerbal ? _showVerbalAccess : _showSubscriptions,
        ),
      ),
    );
    if (mounted) unawaited(_loadPoints());
  }

  /// العلامة المائية اللي بتتكتب فوق الفيديو: بريد الطالب، وبديله رقمه، وبديلهما
  /// أول 8 حروف من معرّفه. الغرض إن أي تسريب يبقى معروف مصدره.
  String get _watermarkLabel {
    final email = widget.profile.email.trim();
    if (email.isNotEmpty) return email;
    final phone = widget.profile.phone.trim();
    if (phone.isNotEmpty) return phone;
    final id = widget.profile.id;
    return id.length > 8 ? id.substring(0, 8) : id;
  }

  Future<void> _showVerbalAccess() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => StoreSubscriptionScreen(
          repository: widget.subscriptionRepository,
          initialFocusScope: SubscriptionPlanScope.verbal,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _showSubscriptions() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) =>
            StoreSubscriptionScreen(repository: widget.subscriptionRepository),
      ),
    );
    if (mounted) await _refresh();
  }
}

class _SubscriptionStatusCard extends StatelessWidget {
  const _SubscriptionStatusCard({
    required this.subscription,
    required this.onTap,
  });

  final StudentSubscription? subscription;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final active = subscription != null;
    final expiry = subscription?.expiresAt;
    final subtitle = active
        ? expiry == null
              ? '${subscription!.planName} • وصول مستمر'
              : '${subscription!.planName} • متبقّي ${subscription!.remainingDays} يوم'
        : 'اختر باقة الكمي المناسبة لك';
    return Material(
      color: QmColors.surface.withValues(alpha: .88),
      borderRadius: BorderRadius.circular(24),
      child: InkWell(
        key: const Key('subscription-status-card'),
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: Container(
          padding: const EdgeInsets.all(17),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            border: Border.all(
              color: active
                  ? QmColors.success.withValues(alpha: .28)
                  : QmColors.border,
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 50,
                height: 50,
                decoration: BoxDecoration(
                  gradient: active ? null : QmGradients.brand,
                  color: active ? QmColors.successTint : null,
                  borderRadius: BorderRadius.circular(17),
                ),
                child: Icon(
                  active
                      ? Icons.verified_rounded
                      : Icons.workspace_premium_rounded,
                  color: active ? QmColors.success : Colors.white,
                ),
              ),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      active ? 'اشتراكك فعّال' : 'افتح كل الكورسات',
                      style: TextStyle(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                        fontSize: 16,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      subtitle,
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 12.5,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                Icons.arrow_back_ios_new_rounded,
                color: QmColors.accent,
                size: 18,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HomeHeader extends StatelessWidget {
  const _HomeHeader({
    required this.firstName,
    required this.unreadNotifications,
    required this.onNotificationTap,
    this.pointsSummary,
    this.onPointsTap,
  });

  final String firstName;
  final int unreadNotifications;
  final VoidCallback onNotificationTap;
  final StudentPointsSummary? pointsSummary;
  final VoidCallback? onPointsTap;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          width: 56,
          height: 56,
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: .92),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: Colors.white),
            boxShadow: const [
              BoxShadow(
                color: Color(0x1A7A2DD6),
                blurRadius: 20,
                offset: Offset(0, 8),
              ),
            ],
          ),
          child: Image.asset('assets/brand/qudrat_maghrabi_logo.png'),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'أهلًا $firstName 👋',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w900,
                  color: QmColors.textPrimary,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                'حلمك إلى 100٪ يبدأ من هنا 🚀',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(
                  context,
                ).textTheme.bodyMedium?.copyWith(color: QmColors.textSecondary),
              ),
            ],
          ),
        ),
        if (onPointsTap != null && pointsSummary != null) ...[
          const SizedBox(width: 8),
          PointsHeaderPill(
            points: pointsSummary!.totalPoints,
            isStar: pointsSummary!.isStar,
            onTap: onPointsTap!,
          ),
        ],
        const SizedBox(width: 8),
        Stack(
          clipBehavior: Clip.none,
          children: [
            IconButton(
              onPressed: onNotificationTap,
              icon: const Icon(Icons.notifications_none_rounded),
              color: QmColors.textPrimary,
              iconSize: 26,
              style: IconButton.styleFrom(
                backgroundColor: QmColors.surface.withValues(alpha: .94),
                minimumSize: const Size.square(48),
                side: BorderSide(color: QmColors.border),
              ),
            ),
            if (unreadNotifications > 0)
              PositionedDirectional(
                top: -2,
                end: -2,
                child: Container(
                  constraints: const BoxConstraints(
                    minWidth: 20,
                    minHeight: 20,
                  ),
                  padding: const EdgeInsets.symmetric(horizontal: 5),
                  decoration: const BoxDecoration(
                    color: QmColors.pink,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    unreadNotifications > 9
                        ? '+9'
                        : unreadNotifications.toString(),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _FreeCourseSurpriseCard extends StatelessWidget {
  const _FreeCourseSurpriseCard({required this.course, required this.onTap});

  final StudentCourse course;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.surface,
      borderRadius: BorderRadius.circular(30),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        key: const Key('free-course-surprise-card'),
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
            border: Border.all(color: QmColors.border),
            borderRadius: BorderRadius.circular(30),
            boxShadow: const [
              BoxShadow(
                color: Color(0x1F6824C7),
                blurRadius: 28,
                offset: Offset(0, 14),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Stack(
                children: [
                  AspectRatio(
                    key: const Key('free-course-cover-16-9'),
                    aspectRatio: 16 / 9,
                    child: ColoredBox(
                      color: QmColors.deepPurple,
                      child: _CourseImage(
                        imageUrl: course.thumbnailUrl,
                        width: double.infinity,
                        height: double.infinity,
                        borderRadius: 0,
                        fit: BoxFit.contain,
                      ),
                    ),
                  ),
                  PositionedDirectional(
                    top: 14,
                    start: 14,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 7,
                      ),
                      decoration: BoxDecoration(
                        color: QmColors.successTint,
                        borderRadius: BorderRadius.circular(99),
                        boxShadow: const [
                          BoxShadow(color: Color(0x22000000), blurRadius: 12),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.card_giftcard_rounded,
                            color: QmColors.success,
                            size: 17,
                          ),
                          SizedBox(width: 6),
                          Text(
                            'هدية البداية',
                            style: TextStyle(
                              color: QmColors.success,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'أول 3 حصص هدية لك',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'ابدأ رحلتك مجانًا، واكتشف أسلوب الشرح قبل الاشتراك.',
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 15,
                        height: 1.55,
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: onTap,
                        iconAlignment: IconAlignment.end,
                        icon: const Icon(Icons.play_arrow_rounded),
                        label: const Text('ابدأ مجانًا'),
                        style: FilledButton.styleFrom(
                          backgroundColor: QmColors.deepPurple,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          textStyle: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({
    required this.title,
    required this.subtitle,
    this.trailing,
  });

  final String title;
  final String subtitle;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  color: QmColors.textPrimary,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                subtitle,
                style: Theme.of(
                  context,
                ).textTheme.bodyMedium?.copyWith(color: QmColors.textSecondary),
              ),
            ],
          ),
        ),
        if (trailing != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
            decoration: BoxDecoration(
              color: QmColors.lavender,
              borderRadius: BorderRadius.circular(99),
            ),
            child: Text(
              trailing!,
              style: TextStyle(
                color: QmColors.accent,
                fontWeight: FontWeight.w700,
                fontSize: 12,
              ),
            ),
          ),
      ],
    );
  }
}

class _ContinueCard extends StatelessWidget {
  const _ContinueCard({required this.course, required this.onTap});

  final StudentCourse course;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.surface,
      borderRadius: BorderRadius.circular(24),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: QmColors.border),
            boxShadow: const [
              BoxShadow(
                color: Color(0x100F0520),
                blurRadius: 24,
                offset: Offset(0, 12),
              ),
            ],
          ),
          child: Row(
            children: [
              _CourseImage(
                imageUrl: course.thumbnailUrl,
                width: 104,
                height: 86,
                borderRadius: 18,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      course.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      course.currentLessonTitle ??
                          '${course.lessonsCount} دروس جاهزة',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 11),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(
                        minHeight: 7,
                        value: course.progressPercent / 100,
                        color: QmColors.pink,
                        backgroundColor: QmColors.lavender,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(
                  gradient: QmGradients.brand,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.play_arrow_rounded,
                  color: Colors.white,
                  size: 28,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CourseCard extends StatelessWidget {
  const _CourseCard({
    required this.course,
    required this.onTap,
    this.compactHorizontal = false,
    super.key,
  });

  final StudentCourse course;
  final VoidCallback onTap;
  final bool compactHorizontal;

  @override
  Widget build(BuildContext context) {
    final isGolden = course.isGoldenSections;
    final actionLabel = isGolden
        ? 'عرض الأقسام'
        : course.hasAccess
        ? 'ابدأ التعلّم'
        : 'ضمن الباقات';
    return LayoutBuilder(
      builder: (context, constraints) {
        final cardWidth = constraints.maxWidth.isFinite
            ? constraints.maxWidth
            : 286.0;
        final imageHeight = compactHorizontal
            ? (cardWidth >= 340 ? cardWidth * 9 / 16 : 152.0)
            : cardWidth * 9 / 16;

        final bodyContent = Padding(
          padding: const EdgeInsets.fromLTRB(16, 15, 16, 16),
          child: Column(
            mainAxisSize: compactHorizontal
                ? MainAxisSize.max
                : MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _CourseTypeLabel(course: course),
              const SizedBox(height: 9),
              Text(
                course.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  height: 1.3,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 10,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (isGolden) ...[
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: const [
                        Icon(
                          Icons.card_giftcard_rounded,
                          color: QmColors.success,
                          size: 17,
                        ),
                        SizedBox(width: 5),
                        Text(
                          'أول 3 أقسام مجانًا',
                          style: TextStyle(
                            color: QmColors.success,
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ] else ...[
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.menu_book_rounded,
                          color: QmColors.accent,
                          size: 18,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          '${course.lessonsCount} دروس',
                          style: TextStyle(
                            color: QmColors.textSecondary,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          course.isFree
                              ? Icons.card_giftcard_rounded
                              : Icons.workspace_premium_rounded,
                          color: course.isFree
                              ? QmColors.success
                              : QmColors.pink,
                          size: 17,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          course.isFree ? 'مجاني' : 'مدفوع',
                          style: TextStyle(
                            color: course.isFree
                                ? QmColors.success
                                : QmColors.pink,
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
              if (compactHorizontal)
                const Spacer()
              else
                const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      actionLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: course.hasAccess
                            ? QmColors.success
                            : QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    width: 42,
                    height: 42,
                    decoration: const BoxDecoration(
                      gradient: QmGradients.brand,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      course.hasAccess && !isGolden
                          ? Icons.play_arrow_rounded
                          : Icons.arrow_back_rounded,
                      color: Colors.white,
                      size: 24,
                    ),
                  ),
                ],
              ),
            ],
          ),
        );

        return SizedBox(
          width: cardWidth,
          child: Material(
            color: QmColors.surface,
            borderRadius: BorderRadius.circular(26),
            child: InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(26),
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(26),
                  border: Border.all(color: QmColors.border),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x120F0520),
                      blurRadius: 22,
                      offset: Offset(0, 12),
                    ),
                  ],
                ),
                clipBehavior: Clip.antiAlias,
                child: Column(
                  mainAxisSize: compactHorizontal
                      ? MainAxisSize.max
                      : MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _CourseImage(
                      imageUrl: course.thumbnailUrl,
                      width: double.infinity,
                      height: imageHeight,
                      borderRadius: 0,
                    ),
                    if (compactHorizontal)
                      Expanded(child: bodyContent)
                    else
                      bodyContent,
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _CourseTypeLabel extends StatelessWidget {
  const _CourseTypeLabel({required this.course});

  final StudentCourse course;

  @override
  Widget build(BuildContext context) {
    final isFree = course.isFree;
    final label = course.isVerbal
        ? 'قسم اللفظي'
        : course.isGoldenSections
        ? 'اختبارات'
        : isFree
        ? 'كورس مجاني'
        : 'كورس مدفوع';
    final background = course.isVerbal
        ? QmColors.lavender
        : isFree
        ? QmColors.successTint
        : QmColors.pinkTint;
    final foreground = course.isVerbal
        ? QmColors.accent
        : isFree
        ? QmColors.success
        : QmColors.pink;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: foreground,
          fontSize: 12,
          fontWeight: FontWeight.w900,
        ),
      ),
    );
  }
}

class _CourseImage extends StatelessWidget {
  const _CourseImage({
    required this.imageUrl,
    required this.width,
    required this.height,
    required this.borderRadius,
    this.fit = BoxFit.cover,
  });

  final String? imageUrl;
  final double width;
  final double height;
  final double borderRadius;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      width: width,
      height: height,
      decoration: const BoxDecoration(gradient: QmGradients.brand),
      alignment: Alignment.center,
      child: const Icon(
        Icons.auto_stories_rounded,
        color: Colors.white,
        size: 42,
      ),
    );
    final url = imageUrl;
    if (url == null) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: fallback,
      );
    }

    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: Image.network(
        url,
        cacheWidth: 900,
        width: width,
        height: height,
        fit: fit,
        errorBuilder: (_, _, _) => fallback,
        loadingBuilder: (context, child, progress) {
          if (progress == null) return child;
          return Container(
            width: width,
            height: height,
            color: QmColors.lavender,
            alignment: Alignment.center,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              color: QmColors.accent,
            ),
          );
        },
      ),
    );
  }
}

class _GlassNavigationBar extends StatelessWidget {
  const _GlassNavigationBar({required this.selectedIndex, required this.onTap});

  final int selectedIndex;
  final ValueChanged<int> onTap;

  static const _items = [
    (Icons.home_rounded, 'الرئيسية'),
    (Icons.grid_view_rounded, 'الكورسات'),
    (Icons.auto_stories_rounded, 'الأقسام الذهبية'),
    (Icons.person_rounded, 'حسابي'),
  ];

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(28),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
          child: Container(
            constraints: const BoxConstraints(minHeight: 72),
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 7),
            decoration: BoxDecoration(
              color: QmColors.surface.withValues(alpha: .88),
              borderRadius: BorderRadius.circular(28),
              border: Border.all(color: QmColors.border.withValues(alpha: .92)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x281B0A33),
                  blurRadius: 28,
                  offset: Offset(0, 12),
                ),
              ],
            ),
            child: Row(
              children: List.generate(_items.length, (index) {
                final item = _items[index];
                final selected = index == selectedIndex;
                return Expanded(
                  child: InkWell(
                    onTap: () => onTap(index),
                    borderRadius: BorderRadius.circular(22),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 220),
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: selected
                            ? QmColors.lavender
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(22),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(
                              item.$1,
                              color: selected
                                  ? QmColors.accent
                                  : QmColors.textSecondary,
                              size: 24,
                            ),
                            const SizedBox(height: 3),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 4,
                              ),
                              child: Text(
                                item.$2,
                                maxLines: 1,
                                softWrap: false,
                                style: TextStyle(
                                  color: selected
                                      ? QmColors.accent
                                      : QmColors.textSecondary,
                                  fontSize: 11,
                                  fontWeight: selected
                                      ? FontWeight.w900
                                      : FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }
}

class _HomeLoadingView extends StatelessWidget {
  const _HomeLoadingView();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          CircularProgressIndicator(color: QmColors.pink),
          SizedBox(height: 16),
          Text(
            'نجهّز مسارك التعليمي...',
            style: TextStyle(
              color: QmColors.textSecondary,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _HomeErrorView extends StatelessWidget {
  const _HomeErrorView({required this.onRetry});

  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.cloud_off_rounded, color: QmColors.pink, size: 50),
            const SizedBox(height: 14),
            Text(
              'تعذّر تحميل الكورسات',
              style: Theme.of(
                context,
              ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 7),
            Text(
              'تحقق من اتصالك ثم حاول مرة أخرى.',
              style: TextStyle(color: QmColors.textSecondary),
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('إعادة المحاولة'),
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyCoursesCard extends StatelessWidget {
  const _EmptyCoursesCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(28),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        children: [
          Icon(Icons.auto_stories_outlined, size: 44, color: QmColors.accent),
          SizedBox(height: 12),
          Text(
            'لا توجد كورسات منشورة حاليًا',
            style: TextStyle(fontWeight: FontWeight.w900),
          ),
        ],
      ),
    );
  }
}

/// تنبيه بسيط بتحديث التطبيق، بيظهر على أندرويد بس ويقدر الطالب يخفيه.
/// تذكير لطيف للطالب اللي بدأ الاشتراك وحاجة عطّلته قبل ما يكمّل الدفع.
/// بيودّيه لشاشة الاشتراك جوّه التطبيق نفسه — مش لأي دفع بره.
class _SubjectCoversStrip extends StatelessWidget {
  const _SubjectCoversStrip({
    required this.quantitativeCourse,
    required this.verbalCourse,
    required this.onOpenQuantitative,
    required this.onOpenVerbal,
  });

  final StudentCourse? quantitativeCourse;
  final StudentCourse? verbalCourse;
  final VoidCallback onOpenQuantitative;
  final VoidCallback onOpenVerbal;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (quantitativeCourse != null)
          Expanded(
            child: _SubjectCoverTile(
              key: const Key('subject-cover-quantitative'),
              label: 'بابا الكمي',
              thumbnailUrl: quantitativeCourse!.thumbnailUrl,
              icon: Icons.calculate_rounded,
              onTap: onOpenQuantitative,
            ),
          ),
        if (quantitativeCourse != null && verbalCourse != null)
          const SizedBox(width: 12),
        if (verbalCourse != null)
          Expanded(
            child: _SubjectCoverTile(
              key: const Key('subject-cover-verbal'),
              label: 'بابا اللفظي',
              thumbnailUrl: verbalCourse!.thumbnailUrl,
              icon: Icons.menu_book_rounded,
              onTap: onOpenVerbal,
            ),
          ),
      ],
    );
  }
}

class _SubjectCoverTile extends StatelessWidget {
  const _SubjectCoverTile({
    required this.label,
    required this.thumbnailUrl,
    required this.icon,
    required this.onTap,
    super.key,
  });

  final String label;
  final String? thumbnailUrl;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.deepPurple,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: thumbnailUrl != null
                  ? Image.network(
                      thumbnailUrl!,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => _fallback(),
                    )
                  : _fallback(),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                  fontSize: 14.5,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _fallback() => DecoratedBox(
    decoration: const BoxDecoration(gradient: QmGradients.brand),
    child: Center(child: Icon(icon, color: Colors.white, size: 36)),
  );
}

class _PaymentReminderBanner extends StatelessWidget {
  const _PaymentReminderBanner({
    required this.onComplete,
    required this.onDismiss,
  });

  final Future<void> Function() onComplete;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('payment-reminder-banner'),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      decoration: BoxDecoration(
        color: QmColors.pinkTint,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(
                  gradient: QmGradients.brand,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.lock_open_rounded,
                  color: Colors.white,
                  size: 20,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'تبقّت خطوة واحدة لتفتح كل الدروس',
                      style: TextStyle(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'اشتراكك لسه ما اكتملش — كمّله وابدأ من حيث توقفت.',
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                key: const Key('payment-reminder-dismiss'),
                onPressed: onDismiss,
                icon: Icon(
                  Icons.close_rounded,
                  size: 18,
                  color: QmColors.textMuted,
                ),
                tooltip: 'إخفاء',
                visualDensity: VisualDensity.compact,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: FilledButton(
              key: const Key('payment-reminder-button'),
              onPressed: () => onComplete(),
              style: FilledButton.styleFrom(
                visualDensity: VisualDensity.compact,
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 8,
                ),
              ),
              child: const Text('أكمله الآن'),
            ),
          ),
        ],
      ),
    );
  }
}
