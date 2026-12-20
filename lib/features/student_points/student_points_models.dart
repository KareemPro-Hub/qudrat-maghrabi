class PointsLeaderboardEntry {
  const PointsLeaderboardEntry({
    required this.rank,
    required this.displayName,
    required this.weeklyPoints,
    required this.totalPoints,
    required this.levelLabel,
    required this.isStar,
    required this.isMe,
  });

  final int rank;
  final String displayName;
  final int weeklyPoints;
  final int totalPoints;
  final String levelLabel;
  final bool isStar;
  final bool isMe;

  factory PointsLeaderboardEntry.fromJson(Map<String, dynamic> json) {
    return PointsLeaderboardEntry(
      rank: _asInt(json['rank']),
      displayName: _asText(json['display_name']) ?? 'طالب مجتهد',
      weeklyPoints: _asInt(json['weekly_points']),
      totalPoints: _asInt(json['total_points']),
      levelLabel: _asText(json['level_label']) ?? 'مبتدئ واعد',
      isStar: json['is_star'] == true,
      isMe: json['is_me'] == true,
    );
  }
}

class PointEventEntry {
  const PointEventEntry({
    required this.id,
    required this.eventType,
    required this.points,
    required this.labelAr,
    required this.createdAt,
  });

  final String id;
  final String eventType;
  final int points;
  final String labelAr;
  final DateTime? createdAt;

  factory PointEventEntry.fromJson(Map<String, dynamic> json) {
    return PointEventEntry(
      id: _asText(json['id']) ?? '',
      eventType: _asText(json['event_type']) ?? '',
      points: _asInt(json['points']),
      labelAr: _asText(json['label_ar']) ?? 'نقاط تفوّق',
      createdAt: DateTime.tryParse(json['created_at']?.toString() ?? ''),
    );
  }
}

class StudentPointsSummary {
  const StudentPointsSummary({
    required this.studentName,
    required this.totalPoints,
    required this.weeklyPoints,
    required this.levelKey,
    required this.levelLabel,
    required this.nextLevelLabel,
    required this.nextLevelPoints,
    required this.progressPercent,
    required this.streakDays,
    required this.starThreshold,
    required this.isStar,
    required this.starAchievedAt,
    required this.starRewardClaimed,
    required this.starRewardExtendedUntil,
    required this.myWeeklyRank,
    required this.pointsToTop5,
    required this.leaderboardTop5,
    required this.recentEvents,
  });

  final String studentName;
  final int totalPoints;
  final int weeklyPoints;
  final String levelKey;
  final String levelLabel;
  final String? nextLevelLabel;
  final int nextLevelPoints;
  final int progressPercent;
  final int streakDays;
  final int starThreshold;
  final bool isStar;
  final DateTime? starAchievedAt;
  final bool starRewardClaimed;
  final DateTime? starRewardExtendedUntil;
  final int? myWeeklyRank;
  final int pointsToTop5;
  final List<PointsLeaderboardEntry> leaderboardTop5;
  final List<PointEventEntry> recentEvents;

  int get remainingToNextLevel =>
      (nextLevelPoints - totalPoints).clamp(0, nextLevelPoints);

  int get remainingToStar =>
      (starThreshold - totalPoints).clamp(0, starThreshold);

  factory StudentPointsSummary.fromJson(Map<String, dynamic> json) {
    final top5Raw = json['leaderboard_top5'];
    final eventsRaw = json['recent_events'];
    return StudentPointsSummary(
      studentName: _asText(json['student_name']) ?? 'طالب قدرات المغربي',
      totalPoints: _asInt(json['total_points']),
      weeklyPoints: _asInt(json['weekly_points']),
      levelKey: _asText(json['level_key']) ?? 'beginner',
      levelLabel: _asText(json['level_label']) ?? 'مبتدئ واعد',
      nextLevelLabel: _asText(json['next_level_label']),
      nextLevelPoints: _asInt(json['next_level_points'], fallback: 200),
      progressPercent: _asInt(json['progress_percent']).clamp(0, 100),
      streakDays: _asInt(json['streak_days']),
      starThreshold: _asInt(json['star_threshold'], fallback: 3000),
      isStar: json['is_star'] == true,
      starAchievedAt: DateTime.tryParse(
        json['star_achieved_at']?.toString() ?? '',
      ),
      starRewardClaimed: json['star_reward_claimed'] == true,
      starRewardExtendedUntil: DateTime.tryParse(
        json['star_reward_extended_until']?.toString() ?? '',
      ),
      myWeeklyRank: json['my_weekly_rank'] == null
          ? null
          : _asInt(json['my_weekly_rank']),
      pointsToTop5: _asInt(json['points_to_top5']),
      leaderboardTop5: top5Raw is List
          ? top5Raw
                .whereType<Map>()
                .take(5)
                .map(
                  (row) => PointsLeaderboardEntry.fromJson(
                    Map<String, dynamic>.from(row),
                  ),
                )
                .toList(growable: false)
          : const [],
      recentEvents: eventsRaw is List
          ? eventsRaw
                .whereType<Map>()
                .map(
                  (row) =>
                      PointEventEntry.fromJson(Map<String, dynamic>.from(row)),
                )
                .toList(growable: false)
          : const [],
    );
  }
}

class ClaimStarRewardResult {
  const ClaimStarRewardResult({
    required this.success,
    required this.code,
    required this.message,
    this.newExpiresAt,
  });

  final bool success;
  final String code;
  final String message;
  final DateTime? newExpiresAt;

  factory ClaimStarRewardResult.fromJson(Map<String, dynamic> json) {
    return ClaimStarRewardResult(
      success: json['success'] == true,
      code: _asText(json['code']) ?? 'unknown',
      message:
          _asText(json['message']) ??
          (json['success'] == true
              ? 'تم تمديد اشتراكك 30 يوم مجانًا!'
              : 'تعذّر تفعيل المكافأة الآن.'),
      newExpiresAt: DateTime.tryParse(
        json['new_expires_at']?.toString() ?? '',
      ),
    );
  }
}

class PointsLevelSpec {
  const PointsLevelSpec({
    required this.key,
    required this.label,
    required this.minPoints,
    required this.rangeLabel,
  });

  final String key;
  final String label;
  final int minPoints;
  final String rangeLabel;
}

class PointsRuleSpec {
  const PointsRuleSpec({
    required this.title,
    required this.points,
    required this.note,
  });

  final String title;
  final String points;
  final String note;
}

const kPointsLevels = <PointsLevelSpec>[
  PointsLevelSpec(
    key: 'beginner',
    label: 'مبتدئ واعد',
    minPoints: 0,
    rangeLabel: '0 – 199 نقطة',
  ),
  PointsLevelSpec(
    key: 'diligent',
    label: 'مجتهد',
    minPoints: 200,
    rangeLabel: '200 – 599 نقطة',
  ),
  PointsLevelSpec(
    key: 'achiever',
    label: 'متفوّق',
    minPoints: 600,
    rangeLabel: '600 – 1,499 نقطة',
  ),
  PointsLevelSpec(
    key: 'champion',
    label: 'بطل القدرات',
    minPoints: 1500,
    rangeLabel: '1,500 – 2,999 نقطة',
  ),
  PointsLevelSpec(
    key: 'star',
    label: 'نجم القدرات',
    minPoints: 3000,
    rangeLabel: '3,000 نقطة فأكثر',
  ),
];

const kPointsRules = <PointsRuleSpec>[
  PointsRuleSpec(
    title: 'إكمال درس فيديو',
    points: '+10 نقاط',
    note: 'تُحتسب تلقائيًا عند إتمام الدرس',
  ),
  PointsRuleSpec(
    title: 'إكمال اختبار درس أو قسم ذهبي',
    points: '+20 نقطة',
    note: 'ومكافأة +15 نقطة عند 90% فأعلى',
  ),
  PointsRuleSpec(
    title: 'إكمال تحدّي المحاكاة',
    points: '+30 نقطة',
    note: 'ومكافأة +20 نقطة عند 90% فأعلى',
  ),
  PointsRuleSpec(
    title: 'تصحيح سؤال من «أخطائي»',
    points: '+5 نقاط',
    note: 'لكل سؤال تجتازه بنجاح',
  ),
  PointsRuleSpec(
    title: 'إنجاز مهام اليوم في «خطة اختبارك»',
    points: '+15 نقطة',
    note: 'مرة يوميًا عند إكمال مهام يومك',
  ),
  PointsRuleSpec(
    title: 'سلسلة التزام متواصلة',
    points: '+25 / +100',
    note: '25 نقطة لـ 7 أيام، و100 نقطة لـ 30 يوم',
  ),
];

int _asInt(dynamic value, {int fallback = 0}) {
  if (value is int) return value;
  if (value is num) return value.round();
  return int.tryParse(value?.toString() ?? '') ?? fallback;
}

String? _asText(dynamic value) {
  final text = value?.toString().trim();
  return text == null || text.isEmpty ? null : text;
}
