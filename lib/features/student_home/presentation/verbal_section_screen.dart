import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_gradients.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/student_course.dart';
import 'package:qudrat_maghrabi_app/features/student_home/domain/verbal_quiz_catalog.dart';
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
    this.onOpenGolden,
    this.onOpenComprehensive,
    this.onOpenMistakes,
    this.onOpenSimulation,
    super.key,
  });

  final List<StudentCourse> courses;
  final Set<String> verbalBundleIds;
  final String studentId;
  final String watermark;
  final StudentLearningRepository learningRepository;
  final StudentQuizRepository quizRepository;
  final Future<void> Function() onSubscribe;
  final VoidCallback? onOpenGolden;
  final VoidCallback? onOpenComprehensive;
  final VoidCallback? onOpenMistakes;
  final VoidCallback? onOpenSimulation;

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
      appBar: AppBar(title: const Text('بابا اللفظي')),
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
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  if (widget.onOpenGolden != null)
                    FilledButton.icon(
                      onPressed: widget.onOpenGolden,
                      icon: const Icon(Icons.workspace_premium_outlined),
                      label: const Text(goldenVerbalTitle),
                    ),
                  if (widget.onOpenComprehensive != null)
                    FilledButton.icon(
                      onPressed: widget.onOpenComprehensive,
                      icon: const Icon(Icons.assignment_outlined),
                      label: const Text(comprehensiveVerbalTitle),
                    ),
                  if (widget.onOpenMistakes != null)
                    OutlinedButton.icon(
                      onPressed: widget.onOpenMistakes,
                      icon: const Icon(Icons.fact_check_outlined),
                      label: const Text('أخطائي'),
                    ),
                  if (widget.onOpenSimulation != null)
                    OutlinedButton.icon(
                      onPressed: widget.onOpenSimulation,
                      icon: const Icon(Icons.timer_outlined),
                      label: const Text('تحدّي المحاكاة'),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Text(
                'دروس اللفظي',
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
                  final groups = groupVerbalQuizzes(snapshot.data ?? const []);
                  if (groups.isEmpty) {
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
                      for (final group in groups.entries) ...[
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: Text(
                              group.key,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                          ),
                        ),
                        if (group.key == 'الاختبارات والتدريب')
                          for (final item in group.value) _quizTile(item)
                        else
                          Card(
                            child: ExpansionTile(
                              title: Text('${group.value.length} نماذج'),
                              children: group.value.map(_quizTile).toList(),
                            ),
                          ),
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

  Widget _quizTile(VerbalQuizItem item) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: _VerbalQuizTile(
      quiz: item.quiz,
      title: item.title,
      onTap: () => _openQuiz(item.quiz),
    ),
  );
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
  const _VerbalQuizTile({required this.quiz, required this.onTap, this.title});

  final StudentQuiz quiz;
  final String? title;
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
                      title ?? quiz.title,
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

class VerbalGoldenScreen extends StatefulWidget {
  const VerbalGoldenScreen({
    required this.repository,
    required this.watermark,
    required this.onSubscribe,
    this.onSimulation,
    super.key,
  });

  final StudentQuizRepository repository;
  final String watermark;
  final Future<void> Function() onSubscribe;
  final VoidCallback? onSimulation;
  @override
  State<VerbalGoldenScreen> createState() => _VerbalGoldenScreenState();
}

class _VerbalGoldenScreenState extends State<VerbalGoldenScreen> {
  late Future<List<StudentQuiz>> _future = widget.repository
      .loadAvailableQuizzes();
  String _search = '';

  void _refresh() =>
      setState(() => _future = widget.repository.loadAvailableQuizzes());

  String _normalize(String value) => value
      .trim()
      .replaceAll(RegExp('[أإآ]'), 'ا')
      .replaceAllMapped(
        RegExp('[٠-٩]'),
        (m) => (m[0]!.codeUnitAt(0) - 1632).toString(),
      );

  Future<void> _open(StudentQuiz quiz) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => QuizAttemptScreen(
          quiz: quiz,
          repository: widget.repository,
          watermark: widget.watermark,
        ),
      ),
    );
    if (mounted) _refresh();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text(goldenVerbalTitle)),
    body: SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(
              child: TextButton(
                onPressed: _refresh,
                child: const Text('تعذّر تحميل الأقسام. إعادة المحاولة'),
              ),
            );
          }
          final sections = goldenVerbalQuizzes(snapshot.data ?? const []);
          if (sections.isEmpty) {
            return Center(
              child: TextButton(
                onPressed: () async {
                  await widget.onSubscribe();
                  if (mounted) _refresh();
                },
                child: const Text(
                  'الأقسام الذهبية ضمن اشتراك بابا اللفظي والباقة الشاملة. عرض الاشتراكات',
                ),
              ),
            );
          }
          final matches = sections
              .where((q) => _normalize(q.title).contains(_search))
              .toList();
          return Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                if (widget.onSimulation != null)
                  FilledButton.icon(
                    onPressed: widget.onSimulation,
                    icon: const Icon(Icons.timer_outlined),
                    label: const Text('محاكاة اللفظي · 11 دقيقة'),
                  ),
                const SizedBox(height: 8),
                TextField(
                  decoration: const InputDecoration(
                    hintText: 'ابحث برقم القسم أو اسمه',
                    prefixIcon: Icon(Icons.search),
                  ),
                  onChanged: (value) =>
                      setState(() => _search = _normalize(value)),
                ),
                const SizedBox(height: 12),
                if (matches.isEmpty) const Text('لا يوجد قسم مطابق لبحثك.'),
                Expanded(
                  child: ListView.separated(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    itemCount: matches.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) => _VerbalQuizTile(
                      quiz: matches[index],
                      onTap: () => _open(matches[index]),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    ),
  );
}

class VerbalComprehensiveQuizzesScreen extends StatefulWidget {
  const VerbalComprehensiveQuizzesScreen({
    required this.repository,
    required this.watermark,
    super.key,
  });

  final StudentQuizRepository repository;
  final String watermark;

  @override
  State<VerbalComprehensiveQuizzesScreen> createState() =>
      _VerbalComprehensiveQuizzesScreenState();
}

class _VerbalComprehensiveQuizzesScreenState
    extends State<VerbalComprehensiveQuizzesScreen> {
  late Future<List<StudentQuiz>> _future = widget.repository
      .loadAvailableQuizzes();

  void _reload() =>
      setState(() => _future = widget.repository.loadAvailableQuizzes());

  Future<void> _open(StudentQuiz quiz) async {
    if (!quiz.isReady) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('أسئلة هذا الاختبار غير متاحة حاليًا.')),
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
    if (mounted) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text(comprehensiveVerbalTitle)),
    body: SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(
              child: TextButton.icon(
                onPressed: _reload,
                icon: const Icon(Icons.refresh),
                label: const Text('تعذّر تحميل الاختبارات. إعادة المحاولة'),
              ),
            );
          }
          final models = comprehensiveVerbalQuizzes(snapshot.data ?? const []);
          if (models.isEmpty) {
            return const Center(
              child: Text('لا توجد اختبارات شاملة متاحة حاليًا.'),
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: models.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final item = models[index];
              return _VerbalQuizTile(
                quiz: item.quiz,
                title: 'النموذج ${item.number}',
                onTap: () => _open(item.quiz),
              );
            },
          );
        },
      ),
    ),
  );
}
