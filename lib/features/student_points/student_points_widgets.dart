import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';

import 'student_points_models.dart';

const _goldLight = Color(0xFFFDE68A);
const _goldMid = Color(0xFFF59E0B);
const _goldDark = Color(0xFFB45309);
const _royalDeep = Color(0xFF240B47);
const _royalMid = Color(0xFF4C1D95);
const _royalBright = Color(0xFF6D28D9);

class PointsHeaderPill extends StatelessWidget {
  const PointsHeaderPill({
    required this.points,
    required this.isStar,
    required this.onTap,
    super.key,
  });

  final int points;
  final bool isStar;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: QmColors.useDarkPalette
          ? const Color(0xFF2B1D0A)
          : const Color(0xFFFFF8E1),
      borderRadius: BorderRadius.circular(99),
      child: InkWell(
        key: const Key('home-points-pill'),
        onTap: onTap,
        borderRadius: BorderRadius.circular(99),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(99),
            border: Border.all(color: _goldMid.withValues(alpha: .55)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 24,
                height: 24,
                decoration: const BoxDecoration(
                  gradient: LinearGradient(colors: [_goldLight, _goldMid]),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  isStar
                      ? Icons.workspace_premium_rounded
                      : Icons.emoji_events_rounded,
                  size: 15,
                  color: _royalDeep,
                ),
              ),
              const SizedBox(width: 6),
              Text(
                '$points',
                textDirection: TextDirection.ltr,
                style: TextStyle(
                  color: QmColors.useDarkPalette ? _goldLight : _goldDark,
                  fontSize: 13,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class StudentPointsLeaderboardCard extends StatelessWidget {
  const StudentPointsLeaderboardCard({
    required this.summary,
    required this.onOpenDetails,
    super.key,
  });

  final StudentPointsSummary summary;
  final VoidCallback onOpenDetails;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('student-points-leaderboard-card'),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: QmColors.border),
        boxShadow: const [
          BoxShadow(
            color: Color(0x160F0520),
            blurRadius: 24,
            offset: Offset(0, 12),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topRight,
                end: Alignment.bottomLeft,
                colors: [_royalDeep, _royalMid, _royalBright],
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 50,
                      height: 50,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [_goldLight, _goldMid],
                        ),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Icon(
                        summary.isStar
                            ? Icons.workspace_premium_rounded
                            : Icons.emoji_events_rounded,
                        color: _royalDeep,
                        size: 28,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 9,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: _goldMid.withValues(alpha: .24),
                                  borderRadius: BorderRadius.circular(99),
                                  border: Border.all(
                                    color: _goldLight.withValues(alpha: .45),
                                  ),
                                ),
                                child: Text(
                                  summary.levelLabel,
                                  style: const TextStyle(
                                    color: _goldLight,
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                              if (summary.streakDays > 0)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 3,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.deepOrange.withValues(
                                      alpha: .25,
                                    ),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(
                                        Icons.local_fire_department_rounded,
                                        size: 13,
                                        color: Color(0xFFFDBA74),
                                      ),
                                      const SizedBox(width: 3),
                                      Text(
                                        '${summary.streakDays} ${summary.streakDays == 1 ? 'يوم' : 'أيام'}',
                                        style: const TextStyle(
                                          color: Color(0xFFFED7AA),
                                          fontSize: 11,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 5),
                          Text(
                            '${summary.totalPoints} نقطة تفوّق',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 20,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: onOpenDetails,
                      style: FilledButton.styleFrom(
                        backgroundColor: _goldMid,
                        foregroundColor: _royalDeep,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        minimumSize: const Size(0, 40),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(
                        summary.isStar ? 'مكافأتك' : 'التفاصيل',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 12.5,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        summary.isStar
                            ? 'مبروك! وصلت إلى القمة: نجم القدرات'
                            : 'المستوى القادم: ${summary.nextLevelLabel ?? 'نجم القدرات'} (متبقّي ${summary.remainingToNextLevel} نقطة)',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: .88),
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${summary.progressPercent}%',
                      style: const TextStyle(
                        color: _goldLight,
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 7),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    minHeight: 8,
                    value: (summary.progressPercent / 100).clamp(0.04, 1.0),
                    color: _goldMid,
                    backgroundColor: Colors.white.withValues(alpha: .16),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 15, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.emoji_events_rounded,
                      color: _goldMid,
                      size: 20,
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        'لوحة المتصدرين هذا الأسبوع',
                        style: TextStyle(
                          color: QmColors.textPrimary,
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: QmColors.lavender,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        '5 طلاب',
                        style: TextStyle(
                          color: QmColors.accent,
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 11),
                if (summary.leaderboardTop5.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: QmColors.surfaceSoft,
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Text(
                      'كن أول متصدّر هذا الأسبوع! أكمل درسًا أو اختبارًا لتجمع أول نقاطك.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: QmColors.textSecondary,
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  )
                else
                  for (final entry in summary.leaderboardTop5)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 7),
                      child: PointsLeaderboardRow(entry: entry),
                    ),
                const SizedBox(height: 6),
                InkWell(
                  onTap: onOpenDetails,
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: QmColors.lavender,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            summary.myWeeklyRank != null &&
                                    summary.myWeeklyRank! <= 5
                                ? 'أنت في المركز #${summary.myWeeklyRank} هذا الأسبوع — استمر!'
                                : summary.myWeeklyRank != null
                                ? 'ترتيبك #${summary.myWeeklyRank} · يفصلك ${summary.pointsToTop5} نقطة عن الـ 5 الأوائل'
                                : 'ابدأ نشاطك اليوم لتدخل قائمة الـ 5 الأوائل!',
                            style: TextStyle(
                              color: QmColors.accent,
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        Icon(
                          Icons.arrow_back_ios_new_rounded,
                          size: 14,
                          color: QmColors.accent,
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class PointsLeaderboardRow extends StatelessWidget {
  const PointsLeaderboardRow({required this.entry, super.key});

  final PointsLeaderboardEntry entry;

  @override
  Widget build(BuildContext context) {
    final badgeBg = switch (entry.rank) {
      1 => _goldMid,
      2 => const Color(0xFF94A3B8),
      3 => const Color(0xFFD97706),
      _ => QmColors.lavender,
    };
    final badgeFg = entry.rank <= 3 ? Colors.white : QmColors.accent;
    final displayPoints = entry.weeklyPoints > 0
        ? entry.weeklyPoints
        : entry.totalPoints;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9),
      decoration: BoxDecoration(
        color: entry.isMe
            ? (QmColors.useDarkPalette
                  ? const Color(0xFF2B2110)
                  : const Color(0xFFFFFBEB))
            : QmColors.surfaceSoft,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(
          color: entry.isMe ? _goldMid.withValues(alpha: .7) : QmColors.border,
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: badgeBg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: entry.rank == 1
                ? const Icon(
                    Icons.workspace_premium_rounded,
                    size: 18,
                    color: Colors.white,
                  )
                : Text(
                    '${entry.rank}',
                    style: TextStyle(
                      color: badgeFg,
                      fontWeight: FontWeight.w900,
                      fontSize: 13,
                    ),
                  ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  entry.isMe ? '${entry.displayName} (أنت)' : entry.displayName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: QmColors.textPrimary,
                    fontWeight: FontWeight.w900,
                    fontSize: 13.5,
                  ),
                ),
                Text(
                  entry.levelLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: QmColors.textSecondary, fontSize: 11),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            '$displayPoints نقطة',
            style: TextStyle(
              color: QmColors.accent,
              fontWeight: FontWeight.w900,
              fontSize: 13,
            ),
          ),
        ],
      ),
    );
  }
}
