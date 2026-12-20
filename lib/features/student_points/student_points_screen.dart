import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';

import 'student_points_models.dart';
import 'student_points_repository.dart';
import 'student_points_widgets.dart';

const _goldLight = Color(0xFFFDE68A);
const _goldMid = Color(0xFFF59E0B);
const _royalDeep = Color(0xFF240B47);
const _royalMid = Color(0xFF4C1D95);
const _royalBright = Color(0xFF6D28D9);

class StudentPointsScreen extends StatefulWidget {
  const StudentPointsScreen({
    required this.repository,
    this.initialSummary,
    super.key,
  });

  final StudentPointsRepository repository;
  final StudentPointsSummary? initialSummary;

  @override
  State<StudentPointsScreen> createState() => _StudentPointsScreenState();
}

class _StudentPointsScreenState extends State<StudentPointsScreen> {
  StudentPointsSummary? _summary;
  bool _loading = true;
  bool _claiming = false;

  @override
  void initState() {
    super.initState();
    _summary = widget.initialSummary;
    _loading = widget.initialSummary == null;
    _reload();
  }

  Future<void> _reload() async {
    final next = await widget.repository.loadSummary();
    if (!mounted) return;
    setState(() {
      if (next != null) _summary = next;
      _loading = false;
    });
  }

  Future<void> _claimReward() async {
    if (_claiming) return;
    setState(() => _claiming = true);
    final result = await widget.repository.claimStarReward();
    if (!mounted) return;
    setState(() => _claiming = false);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(result.message, textAlign: TextAlign.center),
          behavior: SnackBarBehavior.floating,
          backgroundColor: result.success
              ? QmColors.success
              : QmColors.deepPurple,
        ),
      );
    if (result.success) await _reload();
  }

  void _openFullCertificate(StudentPointsSummary summary) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => Dialog(
        insetPadding: const EdgeInsets.all(16),
        backgroundColor: Colors.transparent,
        child: _StarCertificateVisual(
          summary: summary,
          fullScreen: true,
          onClose: () => Navigator.of(dialogContext).pop(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final summary = _summary;
    return Scaffold(
      backgroundColor: QmColors.background,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        title: const Text(
          'نقاطي والمتصدرين',
          style: TextStyle(fontWeight: FontWeight.w900),
        ),
      ),
      body: SafeArea(
        top: false,
        child: _loading && summary == null
            ? const Center(
                child: CircularProgressIndicator(color: QmColors.pink),
              )
            : summary == null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.emoji_events_rounded,
                        color: _goldMid,
                        size: 56,
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'تعذّر تحميل بيانات النقاط حاليًا.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 14),
                      FilledButton.icon(
                        onPressed: () {
                          setState(() => _loading = true);
                          _reload();
                        },
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ],
                  ),
                ),
              )
            : RefreshIndicator(
                color: QmColors.pink,
                onRefresh: _reload,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(
                    parent: BouncingScrollPhysics(),
                  ),
                  padding: const EdgeInsets.fromLTRB(18, 8, 18, 36),
                  children: [
                    _PointsHeroCard(summary: summary),
                    const SizedBox(height: 18),
                    _StarRewardsCard(
                      summary: summary,
                      claiming: _claiming,
                      onClaim: _claimReward,
                      onOpenCertificate: () => _openFullCertificate(summary),
                    ),
                    const SizedBox(height: 18),
                    _FullLeaderboardSection(summary: summary),
                    const SizedBox(height: 18),
                    _LevelsRoadmapSection(summary: summary),
                    const SizedBox(height: 18),
                    const _EarningRulesSection(),
                    if (summary.recentEvents.isNotEmpty) ...[
                      const SizedBox(height: 18),
                      _RecentEventsSection(events: summary.recentEvents),
                    ],
                  ],
                ),
              ),
      ),
    );
  }
}

class _PointsHeroCard extends StatelessWidget {
  const _PointsHeroCard({required this.summary});

  final StudentPointsSummary summary;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [_royalDeep, _royalMid, _royalBright],
        ),
        borderRadius: BorderRadius.circular(28),
        boxShadow: const [
          BoxShadow(
            color: Color(0x30240B47),
            blurRadius: 24,
            offset: Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 60,
                height: 60,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [_goldLight, _goldMid],
                  ),
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Icon(
                  summary.isStar
                      ? Icons.workspace_premium_rounded
                      : Icons.emoji_events_rounded,
                  color: _royalDeep,
                  size: 34,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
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
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${summary.totalPoints} نقطة',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _MiniHeroStat(
                label: 'هذا الأسبوع',
                value: '${summary.weeklyPoints}',
              ),
              const SizedBox(width: 8),
              _MiniHeroStat(
                label: 'الالتزام',
                value:
                    '${summary.streakDays} ${summary.streakDays == 1 ? 'يوم' : 'أيام'}',
              ),
              const SizedBox(width: 8),
              _MiniHeroStat(
                label: 'الترتيب',
                value: summary.myWeeklyRank != null
                    ? '#${summary.myWeeklyRank}'
                    : '—',
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Text(
                  summary.isStar
                      ? 'أنت الآن في مستوى نجم القدرات!'
                      : 'المستوى القادم: ${summary.nextLevelLabel ?? 'نجم القدرات'} (متبقّي ${summary.remainingToNextLevel} نقطة)',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: .9),
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '${summary.progressPercent}%',
                style: const TextStyle(
                  color: _goldLight,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              minHeight: 9,
              value: (summary.progressPercent / 100).clamp(0.04, 1.0),
              color: _goldMid,
              backgroundColor: Colors.white.withValues(alpha: .16),
            ),
          ),
        ],
      ),
    );
  }
}

class _MiniHeroStat extends StatelessWidget {
  const _MiniHeroStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: .12),
          borderRadius: BorderRadius.circular(15),
          border: Border.all(color: Colors.white.withValues(alpha: .16)),
        ),
        child: Column(
          children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Color(0xD0FFFFFF), fontSize: 11),
            ),
          ],
        ),
      ),
    );
  }
}

class _StarRewardsCard extends StatelessWidget {
  const _StarRewardsCard({
    required this.summary,
    required this.claiming,
    required this.onClaim,
    required this.onOpenCertificate,
  });

  final StudentPointsSummary summary;
  final bool claiming;
  final VoidCallback onClaim;
  final VoidCallback onOpenCertificate;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xFF210B42), Color(0xFF361466), Color(0xFF1A0933)],
        ),
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: _goldMid.withValues(alpha: .55)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [_goldLight, _goldMid],
                  ),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(
                  Icons.workspace_premium_rounded,
                  color: _royalDeep,
                  size: 26,
                ),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'مكافآت «نجم القدرات»',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    Text(
                      summary.isStar
                          ? 'مفتوحة لك الآن · 3,000 نقطة'
                          : 'متبقّي ${summary.remainingToStar} نقطة لفتح المكافأتين',
                      style: const TextStyle(
                        color: _goldLight,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: .09),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: Colors.white.withValues(alpha: .15)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Row(
                  children: [
                    Icon(
                      Icons.card_giftcard_rounded,
                      color: _goldLight,
                      size: 20,
                    ),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'تمديد مجاني 30 يوم على اشتراكك',
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w900,
                          fontSize: 14.5,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  summary.starRewardClaimed
                      ? 'تم تفعيل مكافأة التمديد المجاني 30 يوم بنجاح.'
                      : 'عند وصولك إلى 3,000 نقطة تفعّل 30 يوم إضافية مجانًا على اشتراكك الفعّال.',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: .8),
                    fontSize: 12.5,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed:
                      summary.isStar && !summary.starRewardClaimed && !claiming
                      ? onClaim
                      : null,
                  style: FilledButton.styleFrom(
                    backgroundColor: _goldMid,
                    foregroundColor: _royalDeep,
                    disabledBackgroundColor: Colors.white.withValues(
                      alpha: .14,
                    ),
                    disabledForegroundColor: Colors.white.withValues(alpha: .6),
                  ),
                  icon: Icon(
                    summary.starRewardClaimed
                        ? Icons.check_circle_rounded
                        : Icons.card_giftcard_rounded,
                  ),
                  label: Text(
                    summary.starRewardClaimed
                        ? 'تم تفعيل التمديد المجاني'
                        : claiming
                        ? 'جاري التفعيل…'
                        : 'فعّل التمديد المجاني 30 يوم',
                    style: const TextStyle(fontWeight: FontWeight.w900),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          _StarCertificateVisual(summary: summary, fullScreen: false),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: summary.isStar ? onOpenCertificate : null,
            style: OutlinedButton.styleFrom(
              foregroundColor: _goldLight,
              disabledForegroundColor: Colors.white.withValues(alpha: .45),
              side: BorderSide(
                color: summary.isStar
                    ? _goldLight.withValues(alpha: .65)
                    : Colors.white.withValues(alpha: .16),
              ),
            ),
            icon: const Icon(Icons.fullscreen_rounded),
            label: Text(
              summary.isStar
                  ? 'عرض شهادة نجم القدرات بالحجم الكامل'
                  : 'تُفتح الشهادة عند 3,000 نقطة',
              style: const TextStyle(fontWeight: FontWeight.w900),
            ),
          ),
        ],
      ),
    );
  }
}

class _StarCertificateVisual extends StatelessWidget {
  const _StarCertificateVisual({
    required this.summary,
    required this.fullScreen,
    this.onClose,
  });

  final StudentPointsSummary summary;
  final bool fullScreen;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    final achieved = summary.starAchievedAt?.toLocal();
    final dateText = achieved == null
        ? 'منصة قدرات المغربي'
        : '${achieved.day}/${achieved.month}/${achieved.year}';
    return Container(
      padding: EdgeInsets.all(fullScreen ? 24 : 16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xFF2B1154), Color(0xFF1A0835)],
        ),
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: _goldLight.withValues(alpha: .7), width: 1.8),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (fullScreen && onClose != null)
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: IconButton(
                onPressed: onClose,
                icon: const Icon(Icons.close_rounded, color: Colors.white),
              ),
            ),
          Container(
            width: fullScreen ? 64 : 48,
            height: fullScreen ? 64 : 48,
            decoration: const BoxDecoration(
              gradient: LinearGradient(colors: [_goldLight, _goldMid]),
              shape: BoxShape.circle,
            ),
            child: Icon(
              Icons.emoji_events_rounded,
              color: _royalDeep,
              size: fullScreen ? 34 : 26,
            ),
          ),
          const SizedBox(height: 10),
          const Text(
            'منصة قدرات المغربي',
            style: TextStyle(
              color: _goldLight,
              fontSize: 12,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'شهادة تميّز — نجم القدرات',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Colors.white,
              fontSize: fullScreen ? 22 : 17,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 8),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: .09),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: _goldLight.withValues(alpha: .4)),
            ),
            child: Text(
              summary.studentName,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: _goldLight,
                fontSize: fullScreen ? 22 : 17,
                fontWeight: FontWeight.w900,
              ),
            ),
          ),
          const SizedBox(height: 10),
          Text(
            summary.isStar
                ? 'حقّق لقب «نجم القدرات» بجدارة بعد تجاوزه ${summary.totalPoints} نقطة تفوّق ($dateText)'
                : 'تُمنح هذه الشهادة الرسمية باسمك فور وصولك إلى 3,000 نقطة تفوّق',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Colors.white.withValues(alpha: .82),
              fontSize: 12.5,
              height: 1.5,
            ),
          ),
          if (fullScreen) ...[
            const SizedBox(height: 16),
            const Divider(color: Color(0x44FDE68A)),
            const SizedBox(height: 8),
            const Text(
              'الأستاذ علي المغربي · قدرات المغربي',
              style: TextStyle(
                color: _goldLight,
                fontWeight: FontWeight.w800,
                fontSize: 13,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _FullLeaderboardSection extends StatelessWidget {
  const _FullLeaderboardSection({required this.summary});

  final StudentPointsSummary summary;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.emoji_events_rounded, color: _goldMid, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'لوحة المتصدرين · أوائل 5 طلاب',
                  style: TextStyle(
                    color: QmColors.textPrimary,
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (summary.leaderboardTop5.isEmpty)
            Text(
              'لم تُسجَّل نقاط بعد هذا الأسبوع — ابدأ الآن لتتصدّر القائمة!',
              textAlign: TextAlign.center,
              style: TextStyle(color: QmColors.textSecondary),
            )
          else
            for (final entry in summary.leaderboardTop5)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: PointsLeaderboardRow(entry: entry),
              ),
        ],
      ),
    );
  }
}

class _LevelsRoadmapSection extends StatelessWidget {
  const _LevelsRoadmapSection({required this.summary});

  final StudentPointsSummary summary;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'مستويات التحفيز الخمسة',
            style: TextStyle(
              color: QmColors.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 12),
          for (final level in kPointsLevels)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 11,
                ),
                decoration: BoxDecoration(
                  color: summary.levelKey == level.key
                      ? QmColors.lavender
                      : QmColors.surfaceSoft,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: summary.levelKey == level.key
                        ? QmColors.accent
                        : QmColors.border,
                  ),
                ),
                child: Row(
                  children: [
                    Icon(
                      level.key == 'star'
                          ? Icons.workspace_premium_rounded
                          : summary.totalPoints >= level.minPoints
                          ? Icons.check_circle_rounded
                          : Icons.emoji_events_outlined,
                      color: level.key == 'star'
                          ? _goldMid
                          : summary.totalPoints >= level.minPoints
                          ? QmColors.success
                          : QmColors.textMuted,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            level.label,
                            style: TextStyle(
                              color: QmColors.textPrimary,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          Text(
                            level.rangeLabel,
                            style: TextStyle(
                              color: QmColors.textSecondary,
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (level.key == 'star')
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: _goldMid.withValues(alpha: .18),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: const Text(
                          'شهادة + 30 يوم',
                          style: TextStyle(
                            color: Color(0xFFB45309),
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _EarningRulesSection extends StatelessWidget {
  const _EarningRulesSection();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'كيف تجمع النقاط ؟',
            style: TextStyle(
              color: QmColors.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 12),
          for (final rule in kPointsRules)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: QmColors.surfaceSoft,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            rule.title,
                            style: TextStyle(
                              color: QmColors.textPrimary,
                              fontWeight: FontWeight.w800,
                              fontSize: 13.5,
                            ),
                          ),
                          Text(
                            rule.note,
                            style: TextStyle(
                              color: QmColors.textSecondary,
                              fontSize: 11.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: _goldMid.withValues(alpha: .16),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        rule.points,
                        style: const TextStyle(
                          color: Color(0xFFB45309),
                          fontSize: 11.5,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _RecentEventsSection extends StatelessWidget {
  const _RecentEventsSection({required this.events});

  final List<PointEventEntry> events;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'أحدث النقاط المكتسبة',
            style: TextStyle(
              color: QmColors.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 10),
          for (final event in events)
            Padding(
              padding: const EdgeInsets.only(bottom: 7),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      event.labelAr,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 9,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: QmColors.successTint,
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      '+${event.points}',
                      textDirection: TextDirection.ltr,
                      style: const TextStyle(
                        color: QmColors.success,
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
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
