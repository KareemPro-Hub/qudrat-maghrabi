import 'package:supabase_flutter/supabase_flutter.dart';

enum ExamTrack {
  combined('التأسيس والأقسام الذهبية'),
  foundation('التأسيس فقط'),
  golden('الأقسام الذهبية فقط');

  const ExamTrack(this.title);
  final String title;
}

DateTime examToday([DateTime? now]) {
  final riyadh = (now ?? DateTime.now()).toUtc().add(const Duration(hours: 3));
  return DateTime.utc(riyadh.year, riyadh.month, riyadh.day);
}

String examDateKey(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

class ExamPlan {
  const ExamPlan({
    required this.startsOn,
    required this.examDate,
    required this.track,
    required this.taskIds,
  });

  factory ExamPlan.fromRow(Map<String, dynamic> row) => ExamPlan(
    startsOn: DateTime.parse('${row['starts_on']}T00:00:00Z'),
    examDate: DateTime.parse('${row['exam_date']}T00:00:00Z'),
    track: ExamTrack.values.byName(row['track'] as String),
    taskIds: List<String>.from(row['task_ids'] as List),
  );

  final DateTime startsOn;
  final DateTime examDate;
  final ExamTrack track;
  final List<String> taskIds;

  DateTime taskDate(int index) {
    final studyDays = examDate.difference(startsOn).inDays;
    return startsOn.add(Duration(days: index * studyDays ~/ taskIds.length));
  }

  Map<String, Object> toRow(String studentId) => {
    'student_id': studentId,
    'starts_on': examDateKey(startsOn),
    'exam_date': examDateKey(examDate),
    'track': track.name,
    'task_ids': taskIds,
  };
}

abstract interface class ExamPlanRepository {
  Future<ExamPlan?> load();
  Future<void> save(ExamPlan plan);
}

class SupabaseExamPlanRepository implements ExamPlanRepository {
  const SupabaseExamPlanRepository(this.client);

  final SupabaseClient client;

  String get _studentId =>
      client.auth.currentUser?.id ??
      (throw StateError('Student session required'));

  @override
  Future<ExamPlan?> load() async {
    final row = await client
        .from('student_exam_plans')
        .select('starts_on, exam_date, track, task_ids')
        .eq('student_id', _studentId)
        .maybeSingle();
    return row == null ? null : ExamPlan.fromRow(row);
  }

  @override
  Future<void> save(ExamPlan plan) async {
    await client.from('student_exam_plans').upsert(plan.toRow(_studentId));
  }
}
