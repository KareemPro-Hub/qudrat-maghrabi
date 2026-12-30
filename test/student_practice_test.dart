import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/golden_simulation_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_mistakes_screen.dart';
import 'package:qudrat_maghrabi_app/features/student_practice/student_practice_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'fakes/fake_student_quiz_repository.dart';

Map<String, Object?> question(
  String id, {
  String? subject,
  bool corrected = false,
}) => {
  'id': id,
  'text': 'السؤال $id',
  'course_title': subject == 'verbal' ? 'بابا اللفظي' : 'بابا الكمي',
  'subject': subject,
  'corrected': corrected,
  'options': {'a': 'ألف', 'b': 'باء', 'c': '', 'd': ''},
};

Map<String, Object?> simulation({
  Map<String, String> answers = const {},
  int remaining = 660000,
  bool finished = false,
}) => {
  'id': 'simulation',
  'remaining_ms': remaining,
  'finished_at': finished ? '2026-12-09T10:00:00Z' : null,
  'score': finished ? answers.length : null,
  'answers': answers,
  'questions': [
    for (var n = 1; n <= 11; n++)
      {
        ...question('$n'),
        'section_title': 'القسم ${(n % 5) + 1}',
        if (finished) 'answer': n == 3 ? 'b' : 'a',
        if (finished) 'explanation': 'طريقة الحل $n',
      },
  ],
};

class _PracticeRepository implements StudentPracticeRepository {
  bool eligible = true;
  int remaining = 660000;
  int finishes = 0;
  int failedAnswers = 0;
  List<String> selected = [];
  final Set<String> deleted = {};
  Map<String, String> saved = {};
  bool practiceCompleted = false;
  bool recoveredSimulation = false;

  @override
  Future<List<PracticeQuestion>> loadMistakes() async => [
    PracticeQuestion.fromJson(question('1', subject: 'quantitative')),
    PracticeQuestion.fromJson(
      question('2', subject: 'verbal', corrected: practiceCompleted),
    ),
    PracticeQuestion.fromJson(
      question('3', subject: 'verbal', corrected: true),
    ),
  ].where((q) => !deleted.contains(q.id)).toList();

  @override
  Future<int> deleteCorrectedMistakes(List<String> questionIds) async {
    deleted.addAll(questionIds);
    return questionIds.length;
  }

  @override
  Future<List<PracticeAttempt>> loadPracticeHistory() async =>
      practiceCompleted ? [await loadPractice('practice')] : [];

  @override
  Future<String> startPractice(List<String> questionIds) async {
    selected = questionIds;
    return 'practice';
  }

  @override
  Future<PracticeAttempt> loadPractice(String attemptId) async =>
      PracticeAttempt.fromJson({
        'id': attemptId,
        'total': selected.length,
        'submitted_at': practiceCompleted ? '2026-12-09T10:00:00Z' : null,
        'score': practiceCompleted ? selected.length : null,
        'items': [
          for (final id in selected)
            {
              ...question(id),
              if (practiceCompleted) 'selected': 'a',
              if (practiceCompleted) 'answer': 'a',
            },
        ],
      });

  @override
  Future<PracticeAttempt> submitPractice(
    String attemptId,
    Map<String, String> answers,
  ) async {
    expect(answers, {for (final id in selected) id: 'a'});
    practiceCompleted = true;
    return loadPractice(attemptId);
  }

  @override
  Future<SimulationStatus> loadSimulation({bool verbal = false}) async => (
    eligible: eligible,
    attempt: recoveredSimulation ? await startSimulation() : null,
  );

  @override
  Future<PracticeAttempt> startSimulation({bool verbal = false}) async =>
      PracticeAttempt.fromJson(
        simulation(remaining: remaining, answers: saved),
      );

  @override
  Future<PracticeAttempt> saveSimulationAnswer(
    String attemptId,
    String questionId,
    String answer,
  ) async {
    if (failedAnswers > 0) {
      failedAnswers--;
      throw StateError('offline');
    }
    saved[questionId] = answer;
    return startSimulation();
  }

  @override
  Future<PracticeAttempt> finishSimulation(String attemptId) async {
    finishes++;
    return PracticeAttempt.fromJson(simulation(answers: saved, finished: true));
  }
}

Widget _app(Widget child) => MaterialApp(
  home: Directionality(textDirection: TextDirection.rtl, child: child),
);

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  test(
    'RPCs use the web parameter names and parse attempts and answers',
    () async {
      final calls = <String, Object?>{};
      final client = SupabaseClient(
        'https://example.invalid',
        'test-key',
        httpClient: MockClient((request) async {
          final function = request.url.pathSegments.last;
          final params = jsonDecode(request.body) as Map<String, dynamic>;
          final label =
              function == 'update_golden_simulation' &&
                  params['p_finish'] == true
              ? 'finish_golden_simulation'
              : function;
          calls[label] = params;
          final Object payload = switch (function) {
            'start_mistake_practice' => 'practice',
            'submit_mistake_practice' => {
              'id': 'practice',
              'score': 1,
              'total': 1,
              'submitted_at': 'now',
              'items': [question('q')],
            },
            'start_verbal_golden_simulation' => simulation(),
            'get_verbal_golden_simulation' || 'get_golden_simulation' => {
              'eligible': true,
              'attempt': simulation(),
            },
            'update_golden_simulation' => simulation(answers: {'3': 'b'}),
            _ => throw StateError('Unexpected RPC $function'),
          };
          return http.Response(
            jsonEncode(payload),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
            request: request,
          );
        }),
      );
      addTearDown(client.dispose);
      final repository = SupabaseStudentPracticeRepository(client);
      expect(await repository.startPractice(['q']), 'practice');
      expect(
        (await repository.submitPractice('practice', {'q': 'a'})).finished,
        isTrue,
      );
      expect((await repository.loadSimulation(verbal: true)).eligible, isTrue);
      expect((await repository.startSimulation(verbal: true)).total, 11);
      final loaded = await repository.loadSimulation();
      expect(loaded.eligible, isTrue);
      expect(loaded.attempt?.total, 11);
      expect(loaded.attempt?.questions.first.answer, isNull);
      expect(
        (await repository.saveSimulationAnswer('simulation', '3', 'b')).answers,
        {'3': 'b'},
      );
      await repository.finishSimulation('simulation');
      expect(calls, {
        'start_mistake_practice': {
          'p_question_ids': ['q'],
        },
        'submit_mistake_practice': {
          'p_attempt_id': 'practice',
          'p_answers': {'q': 'a'},
        },
        'get_golden_simulation': {},
        'get_verbal_golden_simulation': {},
        'start_verbal_golden_simulation': {},
        'update_golden_simulation': {
          'p_attempt_id': 'simulation',
          'p_question_id': '3',
          'p_answer': 'b',
        },
        'finish_golden_simulation': {
          'p_attempt_id': 'simulation',
          'p_finish': true,
        },
      });
    },
  );

  testWidgets(
    'mistakes filter, train, update the corrected bank, and reopen review',
    (tester) async {
      final repository = _PracticeRepository();
      await tester.pumpWidget(
        _app(
          StudentMistakesScreen(
            repository: repository,
            quizRepository: FakeStudentQuizRepository(),
            watermark: 'student',
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.text('اللفظي'));
      expect(find.byKey(const ValueKey('mistake-1')), findsNothing);
      expect(find.byKey(const ValueKey('mistake-2')), findsOneWidget);
      await _tap(tester, find.text('تحديد جميع الأسئلة المعروضة'));
      await _tap(tester, find.text('ابدأ التدريب (1)'));
      expect(repository.selected, ['2']);
      expect(find.byIcon(Icons.check_circle_outline), findsNothing);
      await _tap(tester, find.byKey(const ValueKey('choice-a')));
      await _tap(tester, find.text('تسليم التدريب'));
      expect(find.text('نتيجتك 1 من 1'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('mistake-2')), findsNothing);
      await _tap(tester, find.text('أسئلة تم تصحيحها'));
      expect(find.byKey(const ValueKey('mistake-2')), findsOneWidget);
      await _tap(tester, find.byKey(const ValueKey('delete-mistake-3')));
      expect(find.byKey(const ValueKey('mistake-3')), findsNothing);
      await _tap(tester, find.byTooltip('سجل التدريب'));
      await _tap(tester, find.text('النتيجة 1 من 1'));
      expect(find.text('نتيجتك 1 من 1'), findsOneWidget);
    },
  );

  testWidgets(
    'simulation navigates out of order and retains drafts and saved answers',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final repository = _PracticeRepository()..failedAnswers = 1;
      await tester.pumpWidget(
        _app(
          GoldenSimulationScreen(
            repository: repository,
            studentId: 'student',
            onSubscribe: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.text('ابدأ المحاكاة'));
      expect(find.text('11:00'), findsOneWidget);
      await _tap(tester, find.text('3'));
      expect(find.text('السؤال 3'), findsOneWidget);
      await _tap(tester, find.byKey(const ValueKey('choice-b')));
      expect(find.text('تعذّر حفظ الإجابة. اخترها مرة أخرى.'), findsOneWidget);
      expect(repository.saved, isEmpty);
      await _tap(tester, find.byKey(const ValueKey('choice-b')));
      expect(repository.saved, {'3': 'b'});
      await _tap(tester, find.text('مسودة السؤال'));
      await tester.enterText(find.byType(TextField), 'ملاحظتي');
      await tester.drag(
        find.byKey(const Key('simulation-drawing')),
        const Offset(40, 24),
      );
      await _tap(tester, find.text('حفظ المسودة'));
      await _tap(tester, find.text('2'));
      await _tap(tester, find.text('مسودة السؤال'));
      expect(find.text('ملاحظتي'), findsNothing);
      await _tap(tester, find.text('حفظ المسودة'));
      await _tap(tester, find.text('3'));
      await _tap(tester, find.text('مسودة السؤال'));
      expect(find.text('ملاحظتي'), findsOneWidget);
      await _tap(tester, find.text('حفظ المسودة'));
      await _tap(tester, find.text('تسليم المحاكاة'));
      await _tap(tester, find.text('تسليم'));
      expect(find.text('نتيجتك 1 من 11'), findsOneWidget);
      await _tap(tester, find.text('3'));
      expect(find.text('طريقة الحل 3'), findsOneWidget);
      expect(repository.finishes, 1);
    },
  );

  testWidgets('expired simulation resumes and submits exactly once', (
    tester,
  ) async {
    final repository = _PracticeRepository()
      ..recoveredSimulation = true
      ..remaining = 0
      ..saved = {'3': 'b'};
    await tester.pumpWidget(
      _app(
        GoldenSimulationScreen(
          repository: repository,
          studentId: 'student',
          onSubscribe: () async {},
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 650));
    await tester.pumpAndSettle();
    expect(find.text('نتيجتك 1 من 11'), findsOneWidget);
    expect(repository.finishes, 1);
  });

  testWidgets('unsubscribed student cannot start the simulation', (
    tester,
  ) async {
    final repository = _PracticeRepository()..eligible = false;
    var openedSubscription = false;
    await tester.pumpWidget(
      _app(
        GoldenSimulationScreen(
          repository: repository,
          studentId: 'student',
          onSubscribe: () async => openedSubscription = true,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('ابدأ المحاكاة'), findsNothing);
    await _tap(tester, find.text('عرض الاشتراكات'));
    expect(openedSubscription, isTrue);
  });
}
