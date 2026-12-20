import 'package:supabase_flutter/supabase_flutter.dart';

import 'student_points_models.dart';

abstract interface class StudentPointsRepository {
  Future<StudentPointsSummary?> loadSummary();
  Future<ClaimStarRewardResult> claimStarReward();
  Future<void> recordExamPlanDay();
}

class SupabaseStudentPointsRepository implements StudentPointsRepository {
  SupabaseStudentPointsRepository(this._client);

  final SupabaseClient _client;

  @override
  Future<StudentPointsSummary?> loadSummary() async {
    try {
      final response = await _client.rpc('get_student_points_summary');
      if (response is Map) {
        return StudentPointsSummary.fromJson(
          Map<String, dynamic>.from(response),
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<ClaimStarRewardResult> claimStarReward() async {
    try {
      final response = await _client.rpc('claim_star_points_reward');
      if (response is Map) {
        return ClaimStarRewardResult.fromJson(
          Map<String, dynamic>.from(response),
        );
      }
      return const ClaimStarRewardResult(
        success: false,
        code: 'error',
        message: 'تعذّر تفعيل المكافأة الآن. حاول مرة أخرى.',
      );
    } catch (_) {
      return const ClaimStarRewardResult(
        success: false,
        code: 'error',
        message: 'تعذّر تفعيل المكافأة الآن. تأكد من الإنترنت وحاول مرة أخرى.',
      );
    }
  }

  @override
  Future<void> recordExamPlanDay() async {
    try {
      await _client.rpc('record_exam_plan_day_points');
    } catch (_) {
      // لا نُعطّل شاشة خطة اختبارك عند عدم توفر الشبكة.
    }
  }
}
