import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/presentation/explanation_video_screen.dart';

import 'practice_question_view.dart';
import 'student_practice_repository.dart';

class StudentMistakesScreen extends StatefulWidget {
  const StudentMistakesScreen({
    required this.repository,
    required this.quizRepository,
    required this.watermark,
    super.key,
  });

  final StudentPracticeRepository repository;
  final StudentQuizRepository quizRepository;
  final String watermark;

  @override
  State<StudentMistakesScreen> createState() => _StudentMistakesScreenState();
}

class _StudentMistakesScreenState extends State<StudentMistakesScreen> {
  late Future<List<PracticeQuestion>> _future;
  final _selected = <String>{};
  String _subject = 'all';
  bool _corrected = false;
  bool _starting = false;

  @override
  void initState() {
    super.initState();
    _future = widget.repository.loadMistakes();
  }

  void _reload() => setState(() {
    _selected.clear();
    _future = widget.repository.loadMistakes();
  });

  Future<void> _start([List<String>? ids]) async {
    final targetIds = ids ?? _selected.toList();
    if (targetIds.isEmpty) return;
    setState(() => _starting = true);
    try {
      final attemptId = await widget.repository.startPractice(targetIds);
      if (!mounted) return;
      await _open(attemptId);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('تعذّر بدء التدريب. حدّث القائمة وحاول مرة أخرى.'),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  Future<void> _deleteCorrected(List<String> questionIds) async {
    if (questionIds.isEmpty || _starting) return;
    setState(() => _starting = true);
    try {
      await widget.repository.deleteCorrectedMistakes(questionIds);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('تم حذف السؤال من أخطائي بنجاح.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      _reload();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('تعذّر الحذف الآن. حاول مرة أخرى.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  Future<void> _open(String attemptId) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => _MistakeAttemptScreen(
          attemptId: attemptId,
          repository: widget.repository,
          quizRepository: widget.quizRepository,
          watermark: widget.watermark,
        ),
      ),
    );
    if (mounted) _reload();
  }

  Future<void> _showHistory() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (context) =>
            _MistakeHistoryScreen(repository: widget.repository, onOpen: _open),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('أخطائي'),
      actions: [
        IconButton(
          onPressed: _starting ? null : _showHistory,
          icon: const Icon(Icons.history),
          tooltip: 'سجل التدريب',
        ),
      ],
    ),
    body: SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return PracticeRetry(
              message: 'تعذّر تحميل أخطائك.',
              onRetry: _reload,
            );
          }
          return _buildBank(snapshot.data ?? const []);
        },
      ),
    ),
  );

  Widget _buildBank(List<PracticeQuestion> questions) {
    final groups = <String, List<PracticeQuestion>>{};
    for (final question in questions) {
      if (question.corrected != _corrected ||
          (_subject != 'all' && question.subject != _subject)) {
        continue;
      }
      final sectionName = (question.quizTitle?.trim().isNotEmpty ?? false)
          ? question.quizTitle!.trim()
          : (question.courseTitle?.trim().isNotEmpty ?? false)
          ? question.courseTitle!.trim()
          : 'الاختبارات';
      (groups[sectionName] ??= []).add(question);
    }
    final visibleIds = groups.values
        .expand((group) => group)
        .map((q) => q.id)
        .toSet();
    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                'راجع الأسئلة اللي أخطأت فيها، واختبر نفسك من جديد.',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: [
                  for (final item in const {
                    'all': 'الكل',
                    'quantitative': 'الكمي',
                    'verbal': 'اللفظي',
                  }.entries)
                    ChoiceChip(
                      label: Text(item.value),
                      selected: _subject == item.key,
                      onSelected: _starting
                          ? null
                          : (_) => setState(() {
                              _subject = item.key;
                              _selected.clear();
                            }),
                    ),
                ],
              ),
              SwitchListTile(
                title: const Text('أسئلة تم تصحيحها'),
                value: _corrected,
                onChanged: _starting
                    ? null
                    : (value) => setState(() {
                        _corrected = value;
                        _selected.clear();
                      }),
              ),
              if (groups.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Text(
                    'لا توجد أسئلة في هذا العرض.',
                    textAlign: TextAlign.center,
                  ),
                ),
              if (!_corrected && visibleIds.isNotEmpty)
                CheckboxListTile(
                  title: const Text('تحديد جميع الأسئلة المعروضة'),
                  value: _selected.containsAll(visibleIds),
                  onChanged: _starting
                      ? null
                      : (selected) => setState(() {
                          if (selected == true) {
                            _selected.addAll(visibleIds);
                          } else {
                            _selected.clear();
                          }
                        }),
                ),
              for (final group in groups.entries) ...[
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${group.key} (${group.value.length})',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w900),
                        ),
                      ),
                      if (!_corrected)
                        TextButton.icon(
                          onPressed: _starting
                              ? null
                              : () => _start(
                                  group.value.map((q) => q.id).toList(),
                                ),
                          icon: const Icon(Icons.play_arrow_rounded, size: 18),
                          label: const Text('حل القسم'),
                        ),
                    ],
                  ),
                ),
                for (final (index, question) in group.value.indexed)
                  Card(
                    child: ListTile(
                      key: ValueKey('mistake-${question.id}'),
                      leading: _corrected
                          ? const Icon(Icons.check_circle_outline)
                          : Checkbox(
                              value: _selected.contains(question.id),
                              onChanged: _starting
                                  ? null
                                  : (selected) => setState(() {
                                      if (selected == true) {
                                        _selected.add(question.id);
                                      } else {
                                        _selected.remove(question.id);
                                      }
                                    }),
                            ),
                      title: Text(
                        question.text.isEmpty
                            ? 'السؤال ${index + 1}'
                            : question.text,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      subtitle: question.courseTitle == null
                          ? null
                          : Text(question.courseTitle!),
                      trailing: _corrected
                          ? IconButton(
                              key: ValueKey('delete-mistake-${question.id}'),
                              tooltip: 'حذف من أخطائي',
                              onPressed: _starting
                                  ? null
                                  : () => _deleteCorrected([question.id]),
                              icon: const Icon(Icons.delete_outline_rounded),
                            )
                          : const Icon(Icons.visibility_outlined),
                      onTap: () => showDialog<void>(
                        context: context,
                        builder: (context) => AlertDialog(
                          content: SingleChildScrollView(
                            child: PracticeQuestionView(
                              question: question,
                              selected: null,
                            ),
                          ),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(context),
                              child: const Text('إغلاق'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ],
          ),
        ),
        if (!_corrected)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: _selected.isEmpty || _starting ? null : _start,
                icon: const Icon(Icons.play_arrow_rounded),
                label: Text(
                  _starting
                      ? 'جارٍ تجهيز التدريب…'
                      : 'ابدأ التدريب (${_selected.length})',
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _MistakeHistoryScreen extends StatefulWidget {
  const _MistakeHistoryScreen({required this.repository, required this.onOpen});

  final StudentPracticeRepository repository;
  final Future<void> Function(String) onOpen;

  @override
  State<_MistakeHistoryScreen> createState() => _MistakeHistoryScreenState();
}

class _MistakeHistoryScreenState extends State<_MistakeHistoryScreen> {
  late Future<List<PracticeAttempt>> _future = widget.repository
      .loadPracticeHistory();

  void _reload() =>
      setState(() => _future = widget.repository.loadPracticeHistory());

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('سجل التدريب')),
    body: SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return PracticeRetry(
              message: 'تعذّر تحميل سجل التدريب.',
              onRetry: _reload,
            );
          }
          final attempts = snapshot.data ?? const [];
          if (attempts.isEmpty) {
            return const Center(child: Text('لم تبدأ أي تدريب بعد.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: attempts.length,
            itemBuilder: (context, index) {
              final attempt = attempts[index];
              final date = attempt.createdAt?.toLocal();
              return Card(
                child: ListTile(
                  leading: Icon(
                    attempt.finished
                        ? Icons.fact_check_outlined
                        : Icons.play_circle_outline,
                  ),
                  title: Text(
                    attempt.finished
                        ? 'النتيجة ${attempt.score} من ${attempt.total}'
                        : 'تابع التدريب',
                  ),
                  subtitle: date == null
                      ? null
                      : Text(
                          MaterialLocalizations.of(
                            context,
                          ).formatMediumDate(date),
                        ),
                  onTap: () async {
                    await widget.onOpen(attempt.id);
                    if (mounted) _reload();
                  },
                ),
              );
            },
          );
        },
      ),
    ),
  );
}

class _MistakeAttemptScreen extends StatefulWidget {
  const _MistakeAttemptScreen({
    required this.attemptId,
    required this.repository,
    required this.quizRepository,
    required this.watermark,
  });

  final String attemptId;
  final StudentPracticeRepository repository;
  final StudentQuizRepository quizRepository;
  final String watermark;

  @override
  State<_MistakeAttemptScreen> createState() => _MistakeAttemptScreenState();
}

class _MistakeAttemptScreenState extends State<_MistakeAttemptScreen> {
  PracticeAttempt? _attempt;
  final _answers = <String, String>{};
  int _position = 0;
  bool _busy = true;
  bool _error = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool submit = false}) async {
    try {
      final attempt = submit
          ? await widget.repository.submitPractice(
              widget.attemptId,
              Map.of(_answers),
            )
          : await widget.repository.loadPractice(widget.attemptId);
      if (!mounted) return;
      setState(() {
        _attempt = attempt;
        _position = 0;
        _error = false;
      });
    } catch (_) {
      if (mounted) setState(() => _error = true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final attempt = _attempt;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          attempt?.finished == true ? 'نتيجة التدريب' : 'تدريب أخطائي',
        ),
      ),
      body: SafeArea(
        child: attempt == null
            ? (_busy
                  ? const Center(child: CircularProgressIndicator())
                  : PracticeRetry(
                      message: 'تعذّر تحميل التدريب.',
                      onRetry: () {
                        setState(() => _busy = true);
                        _load();
                      },
                    ))
            : _buildAttempt(attempt),
      ),
    );
  }

  Widget _buildAttempt(PracticeAttempt attempt) {
    final questions = attempt.questions;
    final canSubmit =
        questions.length == attempt.total &&
        questions.isNotEmpty &&
        questions.every((question) => _answers.containsKey(question.id));
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (attempt.finished)
          Text(
            'نتيجتك ${attempt.score} من ${attempt.total}',
            style: Theme.of(context).textTheme.headlineSmall,
          )
        else
          Text(
            'أجبت عن ${_answers.length} من ${attempt.total}',
            style: Theme.of(context).textTheme.titleMedium,
          ),
        const SizedBox(height: 10),
        if (questions.length != attempt.total)
          const Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: Text(
              'بعض أسئلة المحاولة لم تعد متاحة. يمكنك بدء تدريب جديد من «أخطائي».',
            ),
          ),
        if (questions.isNotEmpty) ...[
          PracticeNavigator(
            questions: questions,
            position: _position,
            answers: attempt.finished
                ? {
                    for (final q in questions)
                      if (q.selected != null) q.id: q.selected!,
                  }
                : _answers,
            onSelect: (position) => setState(() => _position = position),
          ),
          const SizedBox(height: 16),
          _question(questions[_position], attempt.finished),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              TextButton(
                onPressed: _position > 0
                    ? () => setState(() => _position--)
                    : null,
                child: const Text('السابق'),
              ),
              TextButton(
                onPressed: _position + 1 < questions.length
                    ? () => setState(() => _position++)
                    : null,
                child: const Text('التالي'),
              ),
            ],
          ),
        ],
        if (_error)
          const Text('تعذّر تسليم التدريب. تأكد من الاتصال وحاول مرة أخرى.'),
        if (!attempt.finished)
          FilledButton(
            onPressed: _busy || !canSubmit
                ? null
                : () {
                    setState(() {
                      _busy = true;
                      _error = false;
                    });
                    _load(submit: true);
                  },
            child: Text(_busy ? 'جارٍ التسليم…' : 'تسليم التدريب'),
          ),
      ],
    );
  }

  Widget _question(PracticeQuestion question, bool finished) {
    final courseId = question.courseId;
    final videoId = question.videoId;
    return PracticeQuestionView(
      key: ValueKey(question.id),
      question: question,
      selected: finished ? question.selected : _answers[question.id],
      review: finished,
      onAnswer: finished || _busy
          ? null
          : (answer) => setState(() => _answers[question.id] = answer),
      onVideo: courseId == null || videoId == null || videoId.isEmpty
          ? null
          : () {
              Navigator.of(context).push<void>(
                MaterialPageRoute(
                  builder: (_) => ExplanationVideoScreen(
                    repository: widget.quizRepository,
                    courseId: courseId,
                    videoId: videoId,
                    watermark: widget.watermark,
                  ),
                ),
              );
            },
    );
  }
}
