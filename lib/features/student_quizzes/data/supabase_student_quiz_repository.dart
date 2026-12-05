import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:qudrat_maghrabi_app/core/config/app_environment.dart';
import 'package:qudrat_maghrabi_app/core/config/course_labels.dart';
import 'package:qudrat_maghrabi_app/features/student_learning/domain/course_learning_content.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/data/student_quiz_repository.dart';
import 'package:qudrat_maghrabi_app/features/student_quizzes/domain/student_quiz.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class SupabaseStudentQuizRepository implements StudentQuizRepository {
  SupabaseStudentQuizRepository(this._client, {http.Client? httpClient})
    : _httpClient = httpClient ?? http.Client();

  final SupabaseClient _client;
  final http.Client _httpClient;

  @override
  Future<List<StudentQuiz>> loadAvailableQuizzes() async {
    try {
      final response = await _client.rpc('get_available_quizzes_for_student');
      return _rows(response).map(_quizFromRow).toList();
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  @override
  Future<List<StudentQuiz>> loadGoldenSections() async {
    try {
      final responses = await Future.wait([
        _client.rpc('get_golden_section_catalog'),
        _client.rpc('get_available_quizzes_for_student'),
      ]);
      final available = {for (final row in _rows(responses[1])) row['id']: row};
      return _rows(responses[0]).map((section) {
        final details = available[section['id']];
        return _quizFromRow({
          ...?details,
          'id': section['id'],
          'title': section['title'],
          'course_id': CourseLabels.goldenSectionsCourseId,
          'course_title': CourseLabels.goldenSectionsTitle,
          'is_free': section['is_free'],
          'is_locked': section['can_access'] != true,
          'section_video_id': section['section_video_id'],
        });
      }).toList();
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  @override
  Future<List<QuizAttemptHistoryEntry>> loadAttemptHistory() async {
    try {
      final response = await _client.rpc(
        'get_quiz_attempt_history_for_student',
      );
      return _rows(response).map(_historyEntryFromRow).toList();
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  @override
  Future<List<QuizQuestion>> loadQuestions({required String quizId}) async {
    try {
      final response = await _client.rpc(
        'get_quiz_questions_for_student',
        params: {'p_quiz_id': quizId},
      );
      return _rows(response).map(_questionFromRow).toList();
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  @override
  Future<QuizAttemptResult> submitAttempt({
    required String quizId,
    required Map<String, String> answers,
  }) async {
    try {
      final response = await _client.rpc(
        'submit_quiz_attempt',
        params: {'p_quiz_id': quizId, 'p_answers': answers},
      );
      final rows = _rows(response);
      if (rows.isEmpty) {
        throw const QuizFailure('تعذّر حفظ النتيجة. حاول مرة أخرى');
      }
      return _resultFromRow(rows.first);
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  @override
  Future<QuizReview> loadReview({
    required StudentQuiz quiz,
    required QuizAttemptResult result,
  }) async {
    try {
      final response = await _client.rpc(
        'get_quiz_review',
        params: {'p_quiz_id': quiz.id, 'p_result_id': result.id},
      );
      final questions = _rows(response).map(_reviewQuestionFromRow).toList();
      return QuizReview(quiz: quiz, result: result, questions: questions);
    } on PostgrestException catch (error) {
      throw QuizFailure(_messageFor(error));
    }
  }

  StudentQuiz _quizFromRow(Map<String, dynamic> row) {
    final resultId = _text(row['last_result_id']);
    final result = resultId == null
        ? null
        : QuizAttemptResult(
            id: resultId,
            quizId: row['id'] as String,
            score: _int(row['last_score']),
            totalMarks: _int(row['last_total_marks']),
            passed: row['last_passed'] as bool? ?? false,
            answers: const {},
            takenAt:
                DateTime.tryParse(row['last_taken_at']?.toString() ?? '') ??
                DateTime.fromMillisecondsSinceEpoch(0),
          );
    return StudentQuiz(
      id: row['id'] as String,
      title: _text(row['title']) ?? '',
      description: _text(row['description']) ?? '',
      courseId: row['course_id'] as String,
      courseTitle: CourseLabels.normalizeTitle(
        _text(row['course_title']) ?? '',
        courseId: row['course_id'] as String?,
      ),
      lessonId: _text(row['lesson_id']),
      lessonTitle: _text(row['lesson_title']),
      sectionVideoId: _text(row['section_video_id']),
      timeLimitMinutes: row['time_limit_minutes'] == null
          ? null
          : _int(row['time_limit_minutes']),
      totalMarks: _int(row['total_marks']),
      passMarks: _int(row['pass_marks']),
      questionCount: _int(row['question_count']),
      attemptCount: _int(row['attempt_count']),
      bestPercentage: row['best_percentage'] == null
          ? null
          : _int(row['best_percentage']).clamp(0, 100),
      lastResult: result,
      isFree: row['is_free'] == true,
      isLocked: row['is_locked'] == true,
    );
  }

  @override
  Future<BunnyEmbedCredentials> requestExplanationVideo({
    required String courseId,
    required String videoId,
  }) async {
    final session = _client.auth.currentSession;
    if (session == null) {
      throw const QuizFailure('انتهت جلسة الدخول. سجّل دخولك مرة أخرى');
    }
    final http.Response response;
    try {
      // من غير مهلة، لو الشبكة علّقت كانت الشاشة تفضل بتحمّل بلا نهاية.
      response = await _httpClient
          .post(
            Uri.parse('${AppEnvironment.platformBaseUrl}/api/bunny-token'),
            headers: {
              'Authorization': 'Bearer ${session.accessToken}',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({'videoId': videoId, 'courseId': courseId}),
          )
          .timeout(const Duration(seconds: 20));
    } on TimeoutException {
      throw const QuizFailure('الاتصال بطيء. تأكد من الإنترنت وحاول مرة أخرى');
    } catch (_) {
      throw const QuizFailure('تعذّر الاتصال بالخادم. تأكد من الإنترنت');
    }
    if (response.statusCode != 200) {
      throw QuizFailure(
        response.statusCode == 403
            ? 'الفيديو متاح للمشتركين في الكورس فقط'
            : 'تعذّر تجهيز فيديو الشرح. حاول مرة أخرى',
      );
    }
    final decoded = jsonDecode(response.body);
    final body = decoded is Map<String, dynamic>
        ? decoded
        : <String, dynamic>{};
    final libraryId = body['libraryId']?.toString();
    final token = body['token']?.toString();
    final expires = _int(body['expires']);
    if (libraryId == null || token == null || expires == 0) {
      throw const QuizFailure('تعذّر تجهيز فيديو الشرح. حاول مرة أخرى');
    }
    return BunnyEmbedCredentials(
      libraryId: libraryId,
      token: token,
      expires: expires,
    );
  }

  QuizQuestion _questionFromRow(Map<String, dynamic> row) {
    return QuizQuestion(
      id: row['id'] as String,
      quizId: row['quiz_id'] as String,
      text: _text(row['question_text']) ?? '',
      options: _options(row),
      marks: _int(row['marks']),
      orderIndex: _int(row['order_index']),
      imageUrl: _text(row['question_image_url']),
      linkUrl: _text(row['question_link_url']),
      linkText: _text(row['question_link_text']),
      explanationVideoId: _text(row['explanation_video_id']),
    );
  }

  QuizReviewQuestion _reviewQuestionFromRow(Map<String, dynamic> row) {
    return QuizReviewQuestion(
      id: row['id'] as String,
      text: _text(row['question_text']) ?? '',
      options: _options(row),
      correctAnswer: _text(row['correct_answer']) ?? '',
      marks: _int(row['marks']),
      orderIndex: _int(row['order_index']),
      explanation: _text(row['explanation']),
      explanationVideoId: _text(row['explanation_video_id']),
      imageUrl: _text(row['question_image_url']),
      linkUrl: _text(row['question_link_url']),
      linkText: _text(row['question_link_text']),
    );
  }

  QuizAttemptResult _resultFromRow(Map<String, dynamic> row) {
    final answersValue = row['answers'];
    final answers = <String, String>{};
    if (answersValue is Map) {
      for (final entry in answersValue.entries) {
        answers[entry.key.toString()] = entry.value.toString();
      }
    }
    return QuizAttemptResult(
      id: row['id'] as String,
      quizId: row['quiz_id'] as String,
      score: _int(row['score']),
      totalMarks: _int(row['total_marks']),
      passed: row['passed'] as bool? ?? false,
      answers: answers,
      takenAt:
          DateTime.tryParse(row['taken_at']?.toString() ?? '') ??
          DateTime.now(),
    );
  }

  QuizAttemptHistoryEntry _historyEntryFromRow(Map<String, dynamic> row) {
    return QuizAttemptHistoryEntry(
      result: _resultFromRow(row),
      quizTitle: _text(row['quiz_title']) ?? 'اختبار',
      courseTitle: CourseLabels.normalizeTitle(
        _text(row['course_title']) ?? '',
      ),
      lessonTitle: _text(row['lesson_title']),
    );
  }

  Map<String, String> _options(Map<String, dynamic> row) {
    // السؤال قد يكون بثلاثة خيارات فقط؛ الخيار الفارغ كان يظهر للطالب كخيار
    // رابع بلا نص. نُسقط أي خيار فارغ بدل عرضه.
    final options = <String, String>{
      'a': _text(row['option_a']) ?? '',
      'b': _text(row['option_b']) ?? '',
      'c': _text(row['option_c']) ?? '',
      'd': _text(row['option_d']) ?? '',
    };
    options.removeWhere((_, value) => value.trim().isEmpty);
    return options;
  }

  List<Map<String, dynamic>> _rows(dynamic value) {
    return (value as List).cast<Map<String, dynamic>>();
  }

  String _messageFor(PostgrestException error) {
    if (error.code == '42501') {
      return 'هذا الاختبار غير متاح لحسابك حاليًا';
    }
    if (error.code == 'PGRST202') {
      return 'خدمة الاختبارات قيد التحديث. حاول بعد قليل';
    }
    return 'تعذّر تحميل الاختبارات. تحقق من الإنترنت وحاول مجددًا';
  }

  int _int(dynamic value) {
    if (value is int) return value;
    if (value is num) return value.round();
    return int.tryParse(value?.toString() ?? '') ?? 0;
  }

  String? _text(dynamic value) {
    final text = value?.toString().trim();
    return text == null || text.isEmpty ? null : text;
  }
}
