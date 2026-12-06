import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_gradients.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_course.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/data/student_learning_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/presentation/course_overview_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_attempt_screen.dart';

class VerbalSectionScreen extends StatefulWidget {
  const VerbalSectionScreen({
    required this.courses,
    required this.verbalBundleIds,
    required this.studentId,
    required this.watermark,
    required this.learningRepository,
    required this.quizRepository,
    required this.onSubscribe,
    super.key,
  });

  final List<StudentCourse> courses;
  final Set<String> verbalBundleIds;
  final String studentId;
  final String watermark;
  final StudentLearningRepository learningRepository;
  final StudentQuizRepository quizRepository;
  final Future<void> Function() onSubscribe;

  @override
  State<VerbalSectionScreen> createState() => _VerbalSectionScreenState();
}

class _VerbalSectionScreenState extends State<VerbalSectionScreen> {
  late Future<List<StudentQuiz>> _quizzesFuture;

  @override
  void initState() {
    super.initState();
    _quizzesFuture = _loadVerbalQuizzes();
  }

  Future<List<StudentQuiz>> _loadVerbalQuizzes() async {
    final allQuizzes = await widget.quizRepository.loadAvailableQuizzes();
    final allowedCourseIds = <String>{
      ...widget.verbalBundleIds,
      ...widget.courses.map((course) => course.id),
      for (final course in widget.courses)
        if (course.parentCourseId != null) course.parentCourseId!,
    };
    return allQuizzes
        .where((quiz) => allowedCourseIds.contains(quiz.courseId))
        .toList(growable: false);
  }

  Future<void> _refresh() async {
    final next = _loadVerbalQuizzes();
    setState(() => _quizzesFuture = next);
    await next;
  }

  Future<void> _openCourse(StudentCourse course) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CourseOverviewScreen(
          courseId: course.id,
          studentId: widget.studentId,
          watermark: widget.watermark,
          repository: widget.learningRepository,
          quizRepository: widget.quizRepository,
          onSubscribe: widget.onSubscribe,
        ),
      ),
    );
  }

  Future<void> _openQuiz(StudentQuiz quiz) async {
    if (!quiz.isReady) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('أسئلة هذا الاختبار قيد التجهيز حاليًا.')),
      );
      return;
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => QuizAttemptScreen(
          quiz: quiz,
          repository: widget.quizRepository,
          watermark: widget.watermark,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('قسم اللفظي')),
      body: DecoratedBox(
        decoration: BoxDecoration(gradient: QmGradients.softBackground),
        child: RefreshIndicator(
          color: QmColors.pink,
          onRefresh: _refresh,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 40),
            physics: const AlwaysScrollableScrollPhysics(
              parent: BouncingScrollPhysics(),
            ),
            children: [
              Text(
                'دورات اللفظي',
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  color: QmColors.textPrimary,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 12),
              if (widget.courses.isEmpty)
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: QmColors.surface,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: QmColors.border),
                  ),
                  child: const Text(
                    'لا توجد دورات متاحة في قسم اللفظي حاليًا.',
                    textAlign: TextAlign.center,
                  ),
                )
              else
                for (final course in widget.courses) ...[
                  _VerbalCourseTile(
                    course: course,
                    onTap: () => _openCourse(course),
                  ),
                  const SizedBox(height: 12),
                ],
              const SizedBox(height: 20),
              Text(
                'الاختبارات والتدريب',
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  color: QmColors.textPrimary,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(height: 12),
              FutureBuilder<List<StudentQuiz>>(
                future: _quizzesFuture,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Padding(
                      padding: EdgeInsets.symmetric(vertical: 20),
                      child: Center(
                        child: CircularProgressIndicator(color: QmColors.pink),
                      ),
                    );
                  }
                  if (snapshot.hasError) {
                    return Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: QmColors.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: QmColors.border),
                      ),
                      child: Row(
                        children: [
                          const Expanded(
                            child: Text('تعذّر تحميل اختبارات قسم اللفظي.'),
                          ),
                          TextButton(
                            onPressed: _refresh,
                            child: const Text('إعادة المحاولة'),
                          ),
                        ],
                      ),
                    );
                  }
                  final quizzes = snapshot.data ?? const [];
                  if (quizzes.isEmpty) {
                    return Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: QmColors.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: QmColors.border),
                      ),
                      child: Text(
                        'ستظهر اختبارات قسم اللفظي هنا فور نشرها.',
                        style: TextStyle(color: QmColors.textSecondary),
                      ),
                    );
                  }
                  return Column(
                    children: [
                      for (final quiz in quizzes) ...[
                        _VerbalQuizTile(
                          quiz: quiz,
                          onTap: () => _openQuiz(quiz),
                        ),
                        const SizedBox(height: 10),
                      ],
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _VerbalCourseTile extends StatelessWidget {
  const _VerbalCourseTile({required this.course, required this.onTap});

  final StudentCourse course;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.surface,
      borderRadius: BorderRadius.circular(22),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: QmColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AspectRatio(
                aspectRatio: 16 / 9,
                child: course.thumbnailUrl != null
                    ? Image.network(
                        course.thumbnailUrl!,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => const _VerbalCoverFallback(),
                      )
                    : const _VerbalCoverFallback(),
              ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      course.title,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w900,
                        color: QmColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      course.lessonsCount > 0
                          ? '${course.completedLessons} من ${course.lessonsCount} درسًا مكتملًا'
                          : 'افتح الدورة للاطلاع على الدروس',
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 10),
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
            ],
          ),
        ),
      ),
    );
  }
}

class _VerbalCoverFallback extends StatelessWidget {
  const _VerbalCoverFallback();

  @override
  Widget build(BuildContext context) {
    return const DecoratedBox(
      decoration: BoxDecoration(gradient: QmGradients.brand),
      child: Center(
        child: Icon(Icons.menu_book_rounded, color: Colors.white, size: 44),
      ),
    );
  }
}

class _VerbalQuizTile extends StatelessWidget {
  const _VerbalQuizTile({required this.quiz, required this.onTap});

  final StudentQuiz quiz;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.all(15),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: QmColors.border),
          ),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: QmColors.lavender,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(Icons.quiz_rounded, color: QmColors.accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      quiz.title,
                      style: TextStyle(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                        fontSize: 15,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      quiz.bestPercentage != null
                          ? '${quiz.questionCount} سؤال • أعلى نتيجة ${quiz.bestPercentage}%'
                          : '${quiz.questionCount} سؤال',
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
                size: 16,
                color: QmColors.accent,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
