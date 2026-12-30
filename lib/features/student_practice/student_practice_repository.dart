import 'package:supabase_flutter/supabase_flutter.dart';

const practiceChoices = {'a': 'أ', 'b': 'ب', 'c': 'ج', 'd': 'د'};

class PracticeQuestion {
  PracticeQuestion.fromJson(Map<String, dynamic> row)
    : id = row['id'] as String,
      text = row['text'] as String? ?? '',
      image = row['image'] as String?,
      link = row['link'] as String?,
      linkText = row['link_text'] as String?,
      courseId = row['course_id'] as String?,
      courseTitle = row['course_title'] as String?,
      quizTitle = (row['quiz_title'] ?? row['section_title']) as String?,
      subject = row['subject'] as String?,
      corrected = row['corrected'] == true,
      selected = row['selected'] as String?,
      answer = row['answer'] as String?,
      explanation = row['explanation'] as String?,
      videoId = row['video_id'] as String?,
      options = {
        for (final key in practiceChoices.keys)
          key: (row['options'] as Map?)?[key] as String? ?? '',
      };

  final String id;
  final String text;
  final String? image;
  final String? link;
  final String? linkText;
  final String? courseId;
  final String? courseTitle;
  final String? quizTitle;
  final String? subject;
  final bool corrected;
  final String? selected;
  final String? answer;
  final String? explanation;
  final String? videoId;
  final Map<String, String> options;
}

class PracticeAttempt {
  PracticeAttempt.fromJson(Map<String, dynamic> row)
    : id = row['id'] as String,
      createdAt = DateTime.tryParse(row['created_at'] as String? ?? ''),
      finished = (row['finished_at'] ?? row['submitted_at']) != null,
      remaining = Duration(
        milliseconds: (row['remaining_ms'] as num?)?.toInt() ?? 0,
      ),
      score = (row['score'] as num?)?.toInt(),
      total =
          (row['total'] as num?)?.toInt() ??
          (row['questions'] as List?)?.length ??
          0,
      questions = _questions(row['questions'] ?? row['items'] ?? const []),
      answers = Map<String, String>.from(row['answers'] as Map? ?? const {});

  final String id;
  final DateTime? createdAt;
  final bool finished;
  final Duration remaining;
  final int? score;
  final int total;
  final List<PracticeQuestion> questions;
  final Map<String, String> answers;
}

List<PracticeQuestion> _questions(Object? data) => (data as List)
    .map((row) => PracticeQuestion.fromJson(row as Map<String, dynamic>))
    .toList(growable: false);

typedef SimulationStatus = ({bool eligible, PracticeAttempt? attempt});

abstract interface class StudentPracticeRepository {
  Future<List<PracticeQuestion>> loadMistakes();
  Future<List<PracticeAttempt>> loadPracticeHistory();
  Future<String> startPractice(List<String> questionIds);
  Future<PracticeAttempt> loadPractice(String attemptId);
  Future<PracticeAttempt> submitPractice(
    String attemptId,
    Map<String, String> answers,
  );
  Future<int> deleteCorrectedMistakes(List<String> questionIds);
  Future<SimulationStatus> loadSimulation({bool verbal = false});
  Future<PracticeAttempt> startSimulation({bool verbal = false});
  Future<PracticeAttempt> saveSimulationAnswer(
    String attemptId,
    String questionId,
    String answer,
  );
  Future<PracticeAttempt> finishSimulation(String attemptId);
}

class SupabaseStudentPracticeRepository implements StudentPracticeRepository {
  const SupabaseStudentPracticeRepository(this._client);

  final SupabaseClient _client;

  Future<Object?> _rpc(String name, [Map<String, dynamic>? params]) => _client
      .rpc<Object?>(name, params: params ?? const {})
      .timeout(const Duration(seconds: 15));

  @override
  Future<List<PracticeQuestion>> loadMistakes() async =>
      _questions(await _rpc('get_student_mistakes'));

  @override
  Future<List<PracticeAttempt>> loadPracticeHistory() async =>
      (await _rpc('get_mistake_practice') as List)
          .map((row) => PracticeAttempt.fromJson(row as Map<String, dynamic>))
          .toList(growable: false);

  @override
  Future<String> startPractice(List<String> questionIds) async =>
      await _rpc('start_mistake_practice', {'p_question_ids': questionIds})
          as String;

  @override
  Future<PracticeAttempt> loadPractice(String attemptId) async =>
      _attempt(await _rpc('get_mistake_practice', {'p_attempt_id': attemptId}));

  @override
  Future<PracticeAttempt> submitPractice(
    String attemptId,
    Map<String, String> answers,
  ) async => _attempt(
    await _rpc('submit_mistake_practice', {
      'p_attempt_id': attemptId,
      'p_answers': answers,
    }),
  );

  @override
  Future<int> deleteCorrectedMistakes(List<String> questionIds) async {
    final result = await _rpc('delete_corrected_mistakes', {
      'p_question_ids': questionIds,
    });
    return (result as num?)?.toInt() ?? 0;
  }

  @override
  Future<SimulationStatus> loadSimulation({bool verbal = false}) async {
    final row =
        await _rpc(
              verbal ? 'get_verbal_golden_simulation' : 'get_golden_simulation',
            )
            as Map<String, dynamic>;
    return (
      eligible: row['eligible'] == true,
      attempt: row['attempt'] == null ? null : _attempt(row['attempt']),
    );
  }

  @override
  Future<PracticeAttempt> startSimulation({bool verbal = false}) async =>
      _attempt(
        await _rpc(
          verbal ? 'start_verbal_golden_simulation' : 'start_golden_simulation',
        ),
      );

  @override
  Future<PracticeAttempt> saveSimulationAnswer(
    String attemptId,
    String questionId,
    String answer,
  ) async => _attempt(
    await _rpc('update_golden_simulation', {
      'p_attempt_id': attemptId,
      'p_question_id': questionId,
      'p_answer': answer,
    }),
  );

  @override
  Future<PracticeAttempt> finishSimulation(String attemptId) async => _attempt(
    await _rpc('update_golden_simulation', {
      'p_attempt_id': attemptId,
      'p_finish': true,
    }),
  );

  PracticeAttempt _attempt(Object? row) =>
      PracticeAttempt.fromJson(row as Map<String, dynamic>);
}
