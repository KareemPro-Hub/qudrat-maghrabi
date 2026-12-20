import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/features/exam_plan/exam_plan.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/data/student_learning_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/presentation/lesson_player_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_points/student_points_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/quiz_attempt_screen.dart';

class ExamPlanScreen extends StatefulWidget {
  const ExamPlanScreen({
    required this.repository,
    required this.learning,
    required this.quizzes,
    required this.studentId,
    required this.watermark,
    required this.onSubscribe,
    this.pointsRepository,
    super.key,
  });

  final ExamPlanRepository repository;
  final StudentLearningRepository learning;
  final StudentQuizRepository quizzes;
  final StudentPointsRepository? pointsRepository;
  final String studentId;
  final String watermark;
  final Future<void> Function() onSubscribe;

  @override
  State<ExamPlanScreen> createState() => _ExamPlanScreenState();
}

class _PlanTask {
  const _PlanTask.lesson(this.course, this.lesson) : quiz = null;

  const _PlanTask.quiz(this.quiz) : course = null, lesson = null;

  final CourseLearningContent? course;
  final CourseLesson? lesson;
  final StudentQuiz? quiz;

  String get key =>
      lesson == null ? 'quiz:${quiz!.id}' : 'lesson:${lesson!.id}';
  String get title => lesson?.title ?? quiz!.title;
  bool get completed => lesson?.progress.completed ?? quiz!.attemptCount > 0;
}

class _PlanData {
  const _PlanData(this.plan, this.foundation, this.golden, this.tasks);

  final ExamPlan? plan;
  final bool foundation;
  final bool golden;
  final Map<ExamTrack, List<_PlanTask>> tasks;

  bool hasAccess(ExamTrack track) => switch (track) {
    ExamTrack.combined => foundation && golden,
    ExamTrack.foundation => foundation,
    ExamTrack.golden => golden,
  };
}

class _ExamPlanScreenState extends State<ExamPlanScreen> {
  late Future<_PlanData> _future = _load();
  DateTime? _examDate;
  ExamTrack? _track;
  bool _editing = false;
  bool _saving = false;

  Future<_PlanData> _load() async {
    final plans = widget.repository.load();
    final courses = Future.wait([
      widget.learning.loadCourse(
        courseId: CourseLabels.foundationCourseId,
        studentId: widget.studentId,
      ),
      widget.learning.loadCourse(
        courseId: CourseLabels.goldenSectionsCourseId,
        studentId: widget.studentId,
      ),
    ]);
    final quizzes = widget.quizzes.loadAvailableQuizzes();
    final (plan, content, available) = await (plans, courses, quizzes).wait;
    final [foundationCourse, goldenCourse] = content;

    List<_PlanTask> tasksFor(
      CourseLearningContent course,
      List<StudentQuiz> quizzes,
    ) {
      if (!course.hasAccess) return [];
      final ready = quizzes.where(
        (quiz) => quiz.courseId == course.courseId && quiz.isReady,
      );
      return [
        for (final lesson in course.allLessons) ...[
          _PlanTask.lesson(course, lesson),
          for (final quiz in ready.where((quiz) => quiz.lessonId == lesson.id))
            _PlanTask.quiz(quiz),
        ],
        for (final quiz in ready.where((quiz) => quiz.lessonId == null))
          _PlanTask.quiz(quiz),
      ];
    }

    final foundationTasks = tasksFor(foundationCourse, available);
    final goldenTasks = tasksFor(goldenCourse, available);
    final data = _PlanData(
      plan,
      foundationCourse.hasAccess,
      goldenCourse.hasAccess,
      {
        ExamTrack.combined: [...foundationTasks, ...goldenTasks],
        ExamTrack.foundation: foundationTasks,
        ExamTrack.golden: goldenTasks,
      },
    );
    _awardTodayIfComplete(data);
    return data;
  }

  void _awardTodayIfComplete(_PlanData data) {
    final plan = data.plan;
    final pointsRepo = widget.pointsRepository;
    if (plan == null || pointsRepo == null || !data.hasAccess(plan.track)) {
      return;
    }
    final today = examToday();
    final tasks = {for (final task in data.tasks[plan.track]!) task.key: task};
    final todayTasks = <_PlanTask>[];
    for (var i = 0; i < plan.taskIds.length; i++) {
      final task = tasks[plan.taskIds[i]];
      if (task != null && plan.taskDate(i) == today) {
        todayTasks.add(task);
      }
    }
    if (todayTasks.isNotEmpty && todayTasks.every((task) => task.completed)) {
      pointsRepo.recordExamPlanDay();
    }
  }

  void _refresh() => setState(() => _future = _load());

  Future<void> _pickDate() async {
    final min = examToday().add(const Duration(days: 1));
    final chosen = await showDatePicker(
      context: context,
      firstDate: min,
      lastDate: DateTime(9999, 12, 31),
      initialDate: _examDate != null && !_examDate!.isBefore(min)
          ? _examDate
          : min,
      helpText: 'موعد اختبارك',
    );
    if (chosen != null && mounted) {
      setState(
        () => _examDate = DateTime.utc(chosen.year, chosen.month, chosen.day),
      );
    }
  }

  Future<void> _save(_PlanData data) async {
    final date = _examDate;
    final track = _track;
    final today = examToday();
    if (date == null ||
        !date.isAfter(today) ||
        track == null ||
        !data.hasAccess(track) ||
        _saving) {
      return;
    }

    setState(() => _saving = true);
    try {
      await widget.repository.save(
        ExamPlan(
          startsOn: today,
          examDate: date,
          track: track,
          taskIds: data.tasks[track]!
              .where((task) => !task.completed)
              .map((task) => task.key)
              .toList(),
        ),
      );
      if (!mounted) return;
      _editing = false;
      _refresh();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تعذّر حفظ الخطة. حاول مرة أخرى.')),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _open(_PlanTask task) async {
    final lesson = task.lesson;
    if (lesson != null && !lesson.hasVideo) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('سيتم إضافة فيديو هذا الدرس قريبًا.')),
      );
      return;
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => lesson == null
            ? QuizAttemptScreen(
                quiz: task.quiz!,
                repository: widget.quizzes,
                watermark: widget.watermark,
              )
            : LessonPlayerScreen(
                content: task.course!,
                initialLessonId: lesson.id,
                studentId: widget.studentId,
                watermark: widget.watermark,
                repository: widget.learning,
                quizRepository: widget.quizzes,
                onSubscribe: widget.onSubscribe,
              ),
      ),
    );
    if (mounted) _refresh();
  }

  String _formatDate(DateTime date) =>
      MaterialLocalizations.of(context).formatMediumDate(date);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('خطة اختبارك')),
    body: SafeArea(
      child: FutureBuilder<_PlanData>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          final data = snapshot.data;
          if (data == null) {
            return Center(
              child: FilledButton(
                onPressed: _refresh,
                child: const Text('تعذّر تحميل الخطة. أعد المحاولة'),
              ),
            );
          }
          if (!data.foundation && !data.golden) {
            return Center(
              child: FilledButton(
                onPressed: () async {
                  await widget.onSubscribe();
                  if (mounted) _refresh();
                },
                child: const Text('عرض الاشتراكات لإنشاء خطة'),
              ),
            );
          }
          final plan = data.plan;
          return ListView(
            padding: const EdgeInsets.all(16),
            children: plan == null || _editing || !data.hasAccess(plan.track)
                ? _form(data)
                : _schedule(data, plan),
          );
        },
      ),
    ),
  );

  List<Widget> _form(_PlanData data) => [
    const Text('حدّد موعد اختبارك واختر مسار المذاكرة.'),
    const SizedBox(height: 12),
    OutlinedButton.icon(
      onPressed: _saving ? null : _pickDate,
      icon: const Icon(Icons.calendar_today_outlined),
      label: Text(
        _examDate == null ? 'اختيار موعد الاختبار' : _formatDate(_examDate!),
      ),
    ),
    const SizedBox(height: 12),
    Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final track in ExamTrack.values)
          ChoiceChip(
            label: Text(track.title),
            selected: _track == track,
            onSelected: _saving || !data.hasAccess(track)
                ? null
                : (_) => setState(() => _track = track),
          ),
      ],
    ),
    const SizedBox(height: 16),
    FilledButton(
      onPressed:
          _saving ||
              _examDate == null ||
              _track == null ||
              !data.hasAccess(_track!)
          ? null
          : () => _save(data),
      child: Text(_saving ? 'جاري الحفظ…' : 'احفظ خطتي'),
    ),
  ];

  List<Widget> _schedule(_PlanData data, ExamPlan plan) {
    final today = examToday();
    final days = plan.examDate.difference(today).inDays;
    final tasks = {for (final task in data.tasks[plan.track]!) task.key: task};
    final groups = <DateTime, List<_PlanTask>>{};
    final overdue = <_PlanTask>[];
    for (var i = 0; i < plan.taskIds.length; i++) {
      final task = tasks[plan.taskIds[i]];
      if (task == null) continue;
      final date = plan.taskDate(i);
      (groups[date] ??= []).add(task);
      if (date.isBefore(today) && !task.completed) overdue.add(task);
    }
    final scheduled = groups.values.expand((items) => items);
    return [
      Text(plan.track.title, style: Theme.of(context).textTheme.titleLarge),
      Text(
        days > 0
            ? 'الأيام المتبقية · $days'
            : days == 0
            ? 'اختبارك اليوم'
            : 'مرّ موعد اختبارك',
      ),
      Text('موعد الاختبار · ${_formatDate(plan.examDate)}'),
      Text(
        'المهام المنجزة · ${scheduled.where((task) => task.completed).length} من ${scheduled.length}',
      ),
      const SizedBox(height: 10),
      OutlinedButton(
        onPressed: () => setState(() {
          _examDate = plan.examDate.isAfter(today) ? plan.examDate : null;
          _track = plan.track;
          _editing = true;
        }),
        child: const Text('تعديل الخطة'),
      ),
      const SizedBox(height: 10),
      if (groups.isEmpty) const Text('لا توجد مهام متبقية لهذا المسار.'),
      if (overdue.isNotEmpty)
        Card(
          clipBehavior: Clip.antiAlias,
          child: ExpansionTile(
            shape: const Border(),
            collapsedShape: const Border(),
            title: const Text('المهام المتأخرة'),
            initiallyExpanded: true,
            children: overdue.map(_tile).toList(),
          ),
        ),
      if (days > 0 && !groups.containsKey(today) && groups.isNotEmpty)
        const Text('ما عندك مهام مجدولة اليوم.'),
      for (final entry in groups.entries)
        Card(
          clipBehavior: Clip.antiAlias,
          child: ExpansionTile(
            shape: const Border(),
            collapsedShape: const Border(),
            title: Text(
              entry.key == today
                  ? 'مهام اليوم'
                  : 'اليوم ${entry.key.difference(plan.startsOn).inDays + 1}',
            ),
            subtitle: Text(_formatDate(entry.key)),
            initiallyExpanded: entry.key == today,
            children: entry.value.map(_tile).toList(),
          ),
        ),
    ];
  }

  Widget _tile(_PlanTask task) => ListTile(
    leading: Icon(task.completed ? Icons.check_circle_outline : Icons.task_alt),
    title: Text(task.title),
    subtitle: Text(
      task.completed
          ? 'مكتملة'
          : task.lesson == null
          ? 'اختبار'
          : 'درس',
    ),
    onTap: () => _open(task),
  );
}
