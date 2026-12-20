import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_gradients.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/presentation/golden_live_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/explanation_video_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_attempt_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_attempt_history_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_result_screen.dart';

class QuizListScreen extends StatefulWidget {
  const QuizListScreen({
    required this.repository,
    required this.watermark,
    required this.onSubscribe,
    this.onOpenLiveCourse,
    this.onOpenSimulation,
    this.onBack,
    super.key,
  });

  final StudentQuizRepository repository;

  /// هوية الطالب — تُمرَّر لفيديو شرح الإجابة داخل شاشة النتيجة.
  final String watermark;
  final Future<void> Function() onSubscribe;
  final VoidCallback? onOpenLiveCourse;
  final VoidCallback? onOpenSimulation;
  final VoidCallback? onBack;

  @override
  State<QuizListScreen> createState() => _QuizListScreenState();
}

class _QuizListScreenState extends State<QuizListScreen> {
  late Future<List<StudentQuiz>> _quizzesFuture;

  @override
  void initState() {
    super.initState();
    _quizzesFuture = _load();
  }

  Future<List<StudentQuiz>> _load() {
    return widget.repository.loadGoldenSections();
  }

  Future<void> _refresh() async {
    final next = _load();
    setState(() {
      _quizzesFuture = next;
    });
    await next;
  }

  Future<void> _openQuiz(StudentQuiz quiz) async {
    if (quiz.isLocked) {
      await widget.onSubscribe();
      if (mounted) await _refresh();
      return;
    }
    if (!quiz.isReady) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'لم تُضف أسئلة لهذا الاختبار بعد',
            textAlign: TextAlign.center,
          ),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => QuizAttemptScreen(
          quiz: quiz,
          repository: widget.repository,
          watermark: widget.watermark,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openHistory() {
    return Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => QuizAttemptHistoryScreen(repository: widget.repository),
      ),
    );
  }

  Future<void> _openSectionVideo(StudentQuiz quiz) async {
    if (quiz.isLocked) {
      await widget.onSubscribe();
      if (mounted) await _refresh();
      return;
    }
    final fullVideoId = quiz.sectionVideoId;
    if (fullVideoId == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => ExplanationVideoScreen(
          repository: widget.repository,
          videoId: fullVideoId,
          courseId: quiz.courseId,
          watermark: widget.watermark,
          title: 'شرح ${quiz.title}',
        ),
      ),
    );
  }

  Future<void> _openLastResult(StudentQuiz quiz) async {
    final lastResult = quiz.lastResult;
    if (quiz.isLocked || lastResult == null) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => QuizResultScreen(
          quiz: quiz,
          result: lastResult,
          repository: widget.repository,
          watermark: widget.watermark,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openSection(StudentQuiz quiz) async {
    final fullVideoId = quiz.sectionVideoId;
    final hasLastResult = !quiz.isLocked && quiz.lastResult != null;
    final choice = await showModalBottomSheet<_SectionChoice>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: Icon(
                  quiz.isLocked
                      ? Icons.lock_outline
                      : Icons.ondemand_video_rounded,
                ),
                title: Text('شرح ${quiz.title}'),
                subtitle: Text(
                  quiz.isLocked
                      ? 'يتطلب اشتراكًا'
                      : fullVideoId == null
                      ? 'الفيديو غير متاح حاليًا'
                      : 'فيديو الشرح الكامل',
                ),
                enabled: quiz.isLocked || fullVideoId != null,
                onTap: () =>
                    Navigator.pop(sheetContext, _SectionChoice.explanation),
              ),
              ListTile(
                leading: Icon(
                  quiz.isLocked ? Icons.lock_outline : Icons.quiz_rounded,
                ),
                title: Text('اختبار ${quiz.title}'),
                subtitle: Text(
                  quiz.isLocked
                      ? 'يتطلب اشتراكًا'
                      : quiz.isReady
                      ? 'سؤال بسؤال'
                      : 'الأسئلة قيد التجهيز',
                ),
                enabled: quiz.isLocked || quiz.isReady,
                onTap: () => Navigator.pop(sheetContext, _SectionChoice.quiz),
              ),
              if (hasLastResult)
                ListTile(
                  leading: const Icon(Icons.fact_check_rounded),
                  title: Text('مراجعة حلول ${quiz.title}'),
                  subtitle: const Text('عرض الإجابات وفيديوهات الحل'),
                  onTap: () =>
                      Navigator.pop(sheetContext, _SectionChoice.review),
                ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == _SectionChoice.review) {
      await _openLastResult(quiz);
      return;
    }
    if (quiz.isLocked || choice == _SectionChoice.quiz) {
      await _openQuiz(quiz);
      return;
    }
    await _openSectionVideo(quiz);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: QmColors.background,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        title: const Text(
          'الأقسام الذهبية',
          style: TextStyle(fontWeight: FontWeight.w900),
        ),
        leading: IconButton(
          onPressed: widget.onBack ?? () => Navigator.of(context).pop(),
          icon: const Icon(Icons.arrow_back_rounded),
        ),
      ),
      body: FutureBuilder<List<StudentQuiz>>(
        future: _quizzesFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return _buildList(const [
              SizedBox(
                height: 210,
                child: Center(
                  child: CircularProgressIndicator(color: QmColors.pink),
                ),
              ),
            ]);
          }
          if (snapshot.hasError) {
            return _buildList([
              _QuizListError(
                message: snapshot.error is QuizFailure
                    ? snapshot.error.toString()
                    : 'تعذّر تحميل الاختبارات',
                onRetry: _refresh,
              ),
            ]);
          }
          return _buildContent(snapshot.data ?? const []);
        },
      ),
    );
  }

  Widget _buildContent(List<StudentQuiz> quizzes) {
    final attempts = quizzes.fold<int>(
      0,
      (sum, quiz) => sum + quiz.attemptCount,
    );
    final scored = quizzes
        .where((quiz) => quiz.bestPercentage != null)
        .toList();
    final average = scored.isEmpty
        ? 0
        : (scored.fold<int>(0, (sum, quiz) => sum + quiz.bestPercentage!) /
                  scored.length)
              .round();

    return _buildList([
      _QuizHero(
        quizzesCount: quizzes.where((quiz) => !quiz.isLocked).length,
        attemptsCount: attempts,
        average: average,
        onTap: _openHistory,
      ),
      if (widget.onOpenSimulation != null) ...[
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: widget.onOpenSimulation,
          icon: const Icon(Icons.timer_outlined),
          label: const Text('تحدّي المحاكاة'),
        ),
      ],
      const SizedBox(height: 28),
      Text(
        'شرح واختبارات الأقسام الذهبية',
        style: Theme.of(
          context,
        ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
      ),
      const SizedBox(height: 4),
      Text(
        'افتح القسم لمشاهدة الشرح الكامل أو حل الاختبار سؤالًا بسؤال',
        style: TextStyle(color: QmColors.textSecondary),
      ),
      const SizedBox(height: 16),
      if (quizzes.isEmpty)
        const _EmptyQuizzesCard()
      else
        for (final quiz in quizzes)
          Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: _QuizCard(
              quiz: quiz,
              onTap: () => _openSection(quiz),
              onWatchSectionVideo: !quiz.isLocked && quiz.sectionVideoId != null
                  ? () => _openSectionVideo(quiz)
                  : null,
              onReviewLastResult: !quiz.isLocked && quiz.lastResult != null
                  ? () => _openLastResult(quiz)
                  : null,
            ),
          ),
    ]);
  }

  Widget _buildList(List<Widget> content) {
    final openLive = widget.onOpenLiveCourse;
    return RefreshIndicator(
      color: QmColors.pink,
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(
          parent: BouncingScrollPhysics(),
        ),
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 38),
        children: [
          if (openLive != null) ...[
            GoldenLiveCourseCard(onTap: openLive),
            const SizedBox(height: 14),
          ],
          ...content,
        ],
      ),
    );
  }
}

enum _SectionChoice { explanation, quiz, review }

class _QuizHero extends StatelessWidget {
  const _QuizHero({
    required this.quizzesCount,
    required this.attemptsCount,
    required this.average,
    required this.onTap,
  });

  final int quizzesCount;
  final int attemptsCount;
  final int average;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'فتح سجل الدرجات',
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(30),
        child: InkWell(
          key: const Key('quiz-history-button'),
          onTap: onTap,
          borderRadius: BorderRadius.circular(30),
          child: Container(
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topRight,
                end: Alignment.bottomLeft,
                colors: [QmColors.deepPurple, QmColors.purple, QmColors.pink],
              ),
              borderRadius: BorderRadius.circular(30),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x387A2DD6),
                  blurRadius: 28,
                  offset: Offset(0, 16),
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 58,
                      height: 58,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: .18),
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: Colors.white.withValues(alpha: .25),
                        ),
                      ),
                      child: const Icon(
                        Icons.fact_check_rounded,
                        color: Colors.white,
                        size: 30,
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          'اختبر قدراتك .. واصنع تفوقك.',
                          key: const Key('quiz-hero-title'),
                          maxLines: 1,
                          softWrap: false,
                          style: Theme.of(context).textTheme.headlineSmall
                              ?.copyWith(
                                color: Colors.white,
                                fontWeight: FontWeight.w900,
                              ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'تابع نتائجك فورًا، وتعرّف على نقاط القوة والضعف لديك !',
                      style: TextStyle(color: Color(0xE6FFFFFF)),
                    ),
                    const SizedBox(height: 20),
                    Row(
                      children: [
                        _HeroStat(
                          label: 'اختبار',
                          value: quizzesCount.toString(),
                        ),
                        const SizedBox(width: 10),
                        _HeroStat(
                          label: 'محاولة',
                          value: attemptsCount.toString(),
                        ),
                        const SizedBox(width: 10),
                        _HeroStat(
                          label: 'متوسطك',
                          value: attemptsCount == 0 ? '—' : '$average%',
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'عرض سجل الدرجات',
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        SizedBox(width: 6),
                        Icon(
                          Icons.arrow_back_rounded,
                          color: Colors.white,
                          size: 18,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HeroStat extends StatelessWidget {
  const _HeroStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: .14),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.white.withValues(alpha: .16)),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 18,
                fontWeight: FontWeight.w900,
              ),
            ),
            Text(
              label,
              style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 11),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuizCard extends StatelessWidget {
  const _QuizCard({
    required this.quiz,
    required this.onTap,
    this.onWatchSectionVideo,
    this.onReviewLastResult,
  });

  final StudentQuiz quiz;
  final VoidCallback onTap;
  final VoidCallback? onWatchSectionVideo;
  final VoidCallback? onReviewLastResult;

  @override
  Widget build(BuildContext context) {
    final result = quiz.lastResult;
    final hasAnyAction = quiz.isReady || (!quiz.isLocked && quiz.sectionVideoId != null);
    return Material(
      color: QmColors.surface,
      borderRadius: BorderRadius.circular(24),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: Container(
          padding: const EdgeInsets.all(17),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: QmColors.border),
            boxShadow: const [
              BoxShadow(
                color: Color(0x100F0520),
                blurRadius: 20,
                offset: Offset(0, 10),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: const BoxDecoration(
                      gradient: QmGradients.brand,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      quiz.isLocked ? Icons.lock_outline : Icons.quiz_rounded,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          quiz.title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: QmColors.textPrimary,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          quiz.isFree
                              ? 'مجاني'
                              : quiz.isLocked
                              ? 'يتطلب اشتراكًا'
                              : quiz.courseTitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: QmColors.textSecondary,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (result != null) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: result.passed
                            ? QmColors.successTint
                            : QmColors.errorTint,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        result.passed ? 'ناجح' : 'حاول مجددًا',
                        style: TextStyle(
                          color: result.passed
                              ? QmColors.success
                              : QmColors.error,
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              if (!quiz.isLocked) ...[
                const SizedBox(height: 14),
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    _QuizMeta(
                      icon: Icons.help_outline_rounded,
                      label: '${quiz.questionCount} أسئلة',
                    ),
                    _QuizMeta(
                      icon: Icons.timer_outlined,
                      label: quiz.hasTimer
                          ? '${quiz.timeLimitMinutes} دقيقة'
                          : 'بدون مؤقت',
                    ),
                    if (quiz.sectionVideoId != null)
                      const _QuizMeta(
                        icon: Icons.ondemand_video_rounded,
                        label: 'فيديو شرح كامل',
                      ),
                    if (quiz.bestPercentage != null)
                      Text(
                        'أفضل نتيجة ${quiz.bestPercentage}%',
                        style: const TextStyle(
                          color: QmColors.pink,
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                  ],
                ),
              ],
              const SizedBox(height: 15),
              Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                decoration: BoxDecoration(
                  gradient: hasAnyAction ? QmGradients.brand : null,
                  color: hasAnyAction ? null : QmColors.surfaceSoft,
                  borderRadius: BorderRadius.circular(16),
                ),
                alignment: Alignment.center,
                child: Text(
                  'عرض الشرح والاختبار',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: hasAnyAction ? Colors.white : QmColors.textMuted,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
              if (onWatchSectionVideo != null || onReviewLastResult != null) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (onWatchSectionVideo != null)
                      OutlinedButton.icon(
                        key: ValueKey('watch-section-video-${quiz.id}'),
                        onPressed: onWatchSectionVideo,
                        icon: const Icon(
                          Icons.ondemand_video_rounded,
                          size: 18,
                        ),
                        label: const Text('فيديو شرح القسم كامل'),
                        style: OutlinedButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                        ),
                      ),
                    if (onReviewLastResult != null)
                      OutlinedButton.icon(
                        key: ValueKey('review-section-result-${quiz.id}'),
                        onPressed: onReviewLastResult,
                        icon: const Icon(Icons.fact_check_outlined, size: 18),
                        label: const Text('مراجعة الحلول والنتيجة'),
                        style: OutlinedButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                        ),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _QuizMeta extends StatelessWidget {
  const _QuizMeta({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 17, color: QmColors.accent),
        const SizedBox(width: 4),
        Text(
          label,
          style: TextStyle(color: QmColors.textSecondary, fontSize: 12),
        ),
      ],
    );
  }
}

class _EmptyQuizzesCard extends StatelessWidget {
  const _EmptyQuizzesCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(24, 34, 24, 34),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        children: [
          Container(
            width: 74,
            height: 74,
            decoration: BoxDecoration(
              color: QmColors.lavender,
              shape: BoxShape.circle,
            ),
            child: Icon(
              Icons.assignment_outlined,
              color: QmColors.accent,
              size: 38,
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'لا توجد اختبارات منشورة بعد',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: QmColors.textPrimary,
              fontSize: 17,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'ستظهر اختبارات دروسك هنا فور إضافتها من المنصة.',
            textAlign: TextAlign.center,
            style: TextStyle(color: QmColors.textSecondary, height: 1.6),
          ),
        ],
      ),
    );
  }
}

class _QuizListError extends StatelessWidget {
  const _QuizListError({required this.message, required this.onRetry});

  final String message;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.cloud_off_rounded, color: QmColors.pink, size: 52),
            const SizedBox(height: 14),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 18),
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
