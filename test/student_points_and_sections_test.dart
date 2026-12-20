import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_theme.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_models.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_widgets.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_list_screen.dart';

class _FakePointsRepository implements StudentPointsRepository {
  _FakePointsRepository(this.summary);

  StudentPointsSummary summary;
  int claimCalls = 0;

  @override
  Future<StudentPointsSummary?> loadSummary() async => summary;

  @override
  Future<ClaimStarRewardResult> claimStarReward() async {
    claimCalls++;
    summary = StudentPointsSummary(
      studentName: summary.studentName,
      totalPoints: summary.totalPoints,
      weeklyPoints: summary.weeklyPoints,
      levelKey: summary.levelKey,
      levelLabel: summary.levelLabel,
      nextLevelLabel: summary.nextLevelLabel,
      nextLevelPoints: summary.nextLevelPoints,
      progressPercent: summary.progressPercent,
      streakDays: summary.streakDays,
      starThreshold: summary.starThreshold,
      isStar: summary.isStar,
      starAchievedAt: summary.starAchievedAt,
      starRewardClaimed: true,
      starRewardExtendedUntil: DateTime(2027, 2, 1),
      myWeeklyRank: summary.myWeeklyRank,
      pointsToTop5: summary.pointsToTop5,
      leaderboardTop5: summary.leaderboardTop5,
      recentEvents: summary.recentEvents,
    );
    return const ClaimStarRewardResult(
      success: true,
      code: 'claimed',
      message: 'مبروك! تم تمديد اشتراكك 30 يوم مجانًا.',
    );
  }

  @override
  Future<void> recordExamPlanDay() async {}
}

class _FakeGoldenQuizRepository implements StudentQuizRepository {
  _FakeGoldenQuizRepository(this._quizzes);

  final List<StudentQuiz> _quizzes;

  @override
  Future<List<StudentQuiz>> loadAvailableQuizzes() async => _quizzes;

  @override
  Future<List<StudentQuiz>> loadGoldenSections() async => _quizzes;

  @override
  Future<List<QuizAttemptHistoryEntry>> loadAttemptHistory() async => const [];

  @override
  Future<List<QuizQuestion>> loadQuestions({required String quizId}) async =>
      const [];

  @override
  Future<QuizAttemptResult> submitAttempt({
    required String quizId,
    required Map<String, String> answers,
  }) => throw UnimplementedError();

  @override
  Future<QuizReview> loadReview({
    required StudentQuiz quiz,
    required QuizAttemptResult result,
  }) async => QuizReview(quiz: quiz, result: result, questions: const []);

  @override
  Future<BunnyEmbedCredentials> requestExplanationVideo({
    required String courseId,
    required String videoId,
  }) async => const BunnyEmbedCredentials(
    libraryId: '1',
    token: 'tok',
    expires: 9999999999,
  );
}

StudentPointsSummary _starSummary() {
  return StudentPointsSummary(
    studentName: 'سعود العتيبي',
    totalPoints: 3250,
    weeklyPoints: 410,
    levelKey: 'star',
    levelLabel: 'نجم القدرات',
    nextLevelLabel: null,
    nextLevelPoints: 3000,
    progressPercent: 100,
    streakDays: 9,
    starThreshold: 3000,
    isStar: true,
    starAchievedAt: DateTime(2026, 12, 20),
    starRewardClaimed: false,
    starRewardExtendedUntil: null,
    myWeeklyRank: 1,
    pointsToTop5: 0,
    leaderboardTop5: const [
      PointsLeaderboardEntry(
        rank: 1,
        displayName: 'سعود ع.',
        weeklyPoints: 410,
        totalPoints: 3250,
        levelLabel: 'نجم القدرات',
        isStar: true,
        isMe: true,
      ),
      PointsLeaderboardEntry(
        rank: 2,
        displayName: 'فهد س.',
        weeklyPoints: 340,
        totalPoints: 1800,
        levelLabel: 'بطل القدرات',
        isStar: false,
        isMe: false,
      ),
      PointsLeaderboardEntry(
        rank: 3,
        displayName: 'نورة م.',
        weeklyPoints: 295,
        totalPoints: 950,
        levelLabel: 'متفوّق',
        isStar: false,
        isMe: false,
      ),
      PointsLeaderboardEntry(
        rank: 4,
        displayName: 'خالد ح.',
        weeklyPoints: 210,
        totalPoints: 620,
        levelLabel: 'متفوّق',
        isStar: false,
        isMe: false,
      ),
      PointsLeaderboardEntry(
        rank: 5,
        displayName: 'ريم ع.',
        weeklyPoints: 185,
        totalPoints: 400,
        levelLabel: 'مجتهد',
        isStar: false,
        isMe: false,
      ),
    ],
    recentEvents: [
      PointEventEntry(
        id: 'ev-1',
        eventType: 'simulation_completed',
        points: 30,
        labelAr: 'إكمال تحدّي محاكاة الاختبار',
        createdAt: DateTime(2026, 12, 20),
      ),
    ],
  );
}

void main() {
  testWidgets(
    'Points leaderboard card renders top 5 cleanly on narrow screen without overflow',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final summary = _starSummary();
      var opened = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: QmTheme.light,
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: StudentPointsLeaderboardCard(
                  summary: summary,
                  onOpenDetails: () => opened = true,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('لوحة المتصدرين هذا الأسبوع'), findsOneWidget);
      expect(find.text('5 طلاب'), findsOneWidget);
      expect(find.text('سعود ع. (أنت)'), findsOneWidget);
      expect(find.text('ريم ع.'), findsOneWidget);
      await tester.tap(find.text('مكافأتك'));
      expect(opened, isTrue);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'StudentPointsScreen shows نجم القدرات certificate and claims 30-day reward',
    (tester) async {
      final repo = _FakePointsRepository(_starSummary());
      await tester.pumpWidget(
        MaterialApp(
          theme: QmTheme.light,
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: StudentPointsScreen(repository: repo),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('مكافآت «نجم القدرات»'), findsOneWidget);
      expect(find.text('شهادة تميّز — نجم القدرات'), findsOneWidget);
      expect(find.text('سعود العتيبي'), findsOneWidget);

      await tester.ensureVisible(find.text('فعّل التمديد المجاني 30 يوم'));
      await tester.tap(find.text('فعّل التمديد المجاني 30 يوم'));
      await tester.pumpAndSettle();

      expect(repo.claimCalls, 1);
      expect(find.text('تم تفعيل التمديد المجاني'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Golden Section card exposes direct video solution and result review on narrow screen',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final quiz = StudentQuiz(
        id: 'sec-1',
        title: 'القسم الأول',
        description: '',
        courseId: CourseLabels.goldenSectionsCourseId,
        courseTitle: CourseLabels.goldenSectionsTitle,
        sectionVideoId: 'c14573ba-15b3-44c2-855e-1c4e59b10e9a',
        totalMarks: 20,
        passMarks: 12,
        questionCount: 20,
        attemptCount: 1,
        bestPercentage: 90,
        lastResult: QuizAttemptResult(
          id: 'res-1',
          quizId: 'sec-1',
          score: 18,
          totalMarks: 20,
          passed: true,
          answers: const {},
          takenAt: DateTime(2026, 12, 20),
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: QmTheme.light,
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: QuizListScreen(
              repository: _FakeGoldenQuizRepository([quiz]),
              watermark: 'student@test.com',
              onSubscribe: () async {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('فيديو شرح القسم كامل'), findsOneWidget);
      expect(find.text('مراجعة الحلول والنتيجة'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
