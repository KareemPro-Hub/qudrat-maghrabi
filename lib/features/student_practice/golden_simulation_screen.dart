import 'dart:async';

import 'package:flutter/material.dart';

import 'practice_question_view.dart';
import 'simulation_scratchpad.dart';
import 'student_practice_repository.dart';

class GoldenSimulationScreen extends StatefulWidget {
  const GoldenSimulationScreen({
    required this.repository,
    required this.studentId,
    required this.onSubscribe,
    this.verbal = false,
    super.key,
  });

  final StudentPracticeRepository repository;
  final String studentId;
  final bool verbal;
  final Future<void> Function() onSubscribe;

  @override
  State<GoldenSimulationScreen> createState() => _GoldenSimulationScreenState();
}

class _GoldenSimulationScreenState extends State<GoldenSimulationScreen>
    with WidgetsBindingObserver {
  final _clock = Stopwatch();
  Timer? _timer;
  PracticeAttempt? _attempt;
  bool? _eligible;
  bool _busy = false;
  String? _error;
  int _position = 0;
  int _expiryFailures = 0;
  int _retryAt = 0;
  int _seconds = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _clock.stop();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        !_busy &&
        _attempt?.finished == false) {
      _load();
    }
  }

  Future<void> _load() => _run(() async {
    final status = await widget.repository.loadSimulation(
      verbal: widget.verbal,
    );
    if (!mounted) return;
    setState(() {
      _eligible = status.eligible;
      _receive(status.attempt);
    });
  }, 'تعذّر تحميل تحدّي المحاكاة.');

  void _receive(PracticeAttempt? attempt) {
    if (attempt?.id != _attempt?.id) _position = 0;
    _attempt = attempt;
    _timer?.cancel();
    _clock
      ..reset()
      ..start();
    _expiryFailures = 0;
    _retryAt = 0;
    _seconds = _remainingSeconds;
    if (attempt != null && !attempt.finished) {
      _timer = Timer.periodic(
        const Duration(milliseconds: 250),
        (_) => _tick(),
      );
    } else {
      _clock.stop();
    }
  }

  int get _remainingSeconds {
    final milliseconds =
        (_attempt?.remaining.inMilliseconds ?? 0) - _clock.elapsedMilliseconds;
    return milliseconds <= 0 ? 0 : (milliseconds + 999) ~/ 1000;
  }

  void _tick() {
    final seconds = _remainingSeconds;
    if (seconds != _seconds) setState(() => _seconds = seconds);
    if (seconds == 0 &&
        !_busy &&
        _expiryFailures < 3 &&
        _clock.elapsedMilliseconds >= _retryAt) {
      unawaited(_finish(automatic: true));
    }
  }

  Future<void> _run(Future<void> Function() action, String error) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (_) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _start() => _run(() async {
    final attempt = await widget.repository.startSimulation(
      verbal: widget.verbal,
    );
    if (mounted) setState(() => _receive(attempt));
  }, 'تعذّر بدء المحاكاة. تأكد من الاتصال وحاول مرة أخرى.');

  Future<void> _answer(String questionId, String answer) async {
    final attempt = _attempt;
    if (attempt == null || attempt.finished || _remainingSeconds == 0) return;
    await _run(() async {
      final updated = await widget.repository.saveSimulationAnswer(
        attempt.id,
        questionId,
        answer,
      );
      if (mounted) setState(() => _receive(updated));
    }, 'تعذّر حفظ الإجابة. اخترها مرة أخرى.');
  }

  Future<void> _finish({bool automatic = false}) async {
    final attempt = _attempt;
    if (attempt == null || attempt.finished) return;
    if (!automatic && _remainingSeconds > 0) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('تسليم المحاكاة'),
          content: Text(
            'أجبت عن ${attempt.answers.length} من ${attempt.total}. هل تريد التسليم الآن ؟',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('متابعة الحل'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('تسليم'),
            ),
          ],
        ),
      );
      if (!mounted || confirmed != true || _attempt?.finished != false) return;
    }
    if (automatic) {
      _expiryFailures++;
      _retryAt = _clock.elapsedMilliseconds + 3000;
    }
    await _run(() async {
      final report = await widget.repository.finishSimulation(attempt.id);
      if (mounted) setState(() => _receive(report));
    }, 'تعذّر تسليم المحاولة. تأكد من الاتصال وحاول التسليم مرة أخرى.');
  }

  @override
  Widget build(BuildContext context) {
    final attempt = _attempt;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.verbal ? 'محاكاة اللفظي' : 'تحدّي المحاكاة'),
        actions: [
          if (attempt?.finished == false)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 14),
              child: Chip(
                avatar: const Icon(Icons.timer_outlined, size: 18),
                label: Text(_timeLabel, textDirection: TextDirection.ltr),
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: _eligible == null
            ? (_error == null
                  ? const Center(child: CircularProgressIndicator())
                  : PracticeRetry(message: _error!, onRetry: _load))
            : _eligible == false || attempt == null
            ? _landing()
            : _buildAttempt(attempt),
      ),
    );
  }

  String get _timeLabel {
    final minutes = (_seconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (_seconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  Widget _landing() {
    final allowed = _eligible == true;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  Icons.timer_outlined,
                  color: Theme.of(context).colorScheme.primary,
                  size: 38,
                ),
                const SizedBox(height: 12),
                Text(
                  '11 سؤال في 11 دقيقة',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                Text(
                  allowed
                      ? 'أسئلة عشوائية من 5 أقسام ذهبية. تنقّل بين الأسئلة بأي ترتيب واستخدم مسودة كل سؤال.'
                      : widget.verbal
                      ? 'محاكاة اللفظي ضمن اشتراك بابا اللفظي والباقة الشاملة.'
                      : 'تحدّي المحاكاة متاح للمشتركين في الأقسام الذهبية.',
                ),
                const SizedBox(height: 18),
                FilledButton(
                  onPressed: _busy
                      ? null
                      : allowed
                      ? _start
                      : () async {
                          await widget.onSubscribe();
                          if (mounted) await _load();
                        },
                  child: Text(allowed ? 'ابدأ المحاكاة' : 'عرض الاشتراكات'),
                ),
                if (_error != null) Text(_error!),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildAttempt(PracticeAttempt attempt) {
    final questions = attempt.questions;
    if (questions.isEmpty) {
      return PracticeRetry(
        message: 'تعذّر تحميل أسئلة المحاكاة.',
        onRetry: _load,
      );
    }
    final question = questions[_position];
    final navigation = PracticeNavigator(
      questions: questions,
      position: _position,
      answers: attempt.answers,
      onSelect: (position) => setState(() => _position = position),
    );
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          attempt.finished
              ? 'نتيجتك ${attempt.score} من ${attempt.total}'
              : 'أجبت عن ${attempt.answers.length} من ${attempt.total}',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        const SizedBox(height: 12),
        LayoutBuilder(
          builder: (context, constraints) {
            final content = Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!attempt.finished)
                  Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: TextButton.icon(
                      onPressed: _seconds == 0
                          ? null
                          : () => showSimulationScratchpad(
                              context: context,
                              studentId: widget.verbal
                                  ? '${widget.studentId}:verbal'
                                  : widget.studentId,
                              attemptId: attempt.id,
                              questionId: question.id,
                            ),
                      icon: const Icon(Icons.edit_note),
                      label: const Text('مسودة السؤال'),
                    ),
                  ),
                PracticeQuestionView(
                  key: ValueKey(question.id),
                  question: question,
                  selected: attempt.answers[question.id],
                  review: attempt.finished,
                  onAnswer: _busy || attempt.finished || _seconds == 0
                      ? null
                      : (answer) => _answer(question.id, answer),
                ),
              ],
            );
            if (constraints.maxWidth >= 720) {
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: 170, child: navigation),
                  const SizedBox(width: 16),
                  Expanded(child: content),
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [navigation, const SizedBox(height: 12), content],
            );
          },
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy
              ? null
              : attempt.finished
              ? _start
              : _finish,
          child: Text(attempt.finished ? 'محاكاة جديدة' : 'تسليم المحاكاة'),
        ),
      ],
    );
  }
}
