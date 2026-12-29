import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_models.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_repository.dart';
import 'package:url_launcher/url_launcher.dart';

final Uri _privateCheckoutUri = Uri.parse(
  'https://www.qudratmaghrabi.com/checkout?plan=private_tutoring',
);

class PrivateTutoringBannerCard extends StatelessWidget {
  const PrivateTutoringBannerCard({required this.onTap, super.key});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(20));
    return Material(
      borderRadius: radius,
      clipBehavior: Clip.antiAlias,
      child: Ink(
        decoration: const BoxDecoration(
          borderRadius: radius,
          gradient: LinearGradient(
            begin: AlignmentDirectional.topStart,
            end: AlignmentDirectional.bottomEnd,
            colors: [Color(0xFF2D1254), Color(0xFF5B1FA6), Color(0xFFC72886)],
          ),
        ),
        child: InkWell(
          borderRadius: radius,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.school_outlined,
                    color: Color(0xFFFFD86B),
                    size: 26,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFC337).withValues(alpha: 0.22),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Text(
                          'أول حصة مجانية قبل الاشتراك · 2500 ريال',
                          style: TextStyle(
                            color: Color(0xFFFFE598),
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'كورس التأسيس الفردي الخاص مع المعلم',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 15,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'احجز حصتك المجانية (الأحد – الأربعاء · 7–8 م)',
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.88),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                const Icon(
                  Icons.chevron_left_rounded,
                  color: Color(0xFFFFD86B),
                  size: 26,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class PrivateTutoringScreen extends StatefulWidget {
  const PrivateTutoringScreen({
    required this.repository,
    this.initialPhone = '',
    this.studentEmail = '',
    super.key,
  });

  final PrivateTutoringRepository repository;
  final String initialPhone;
  final String studentEmail;

  @override
  State<PrivateTutoringScreen> createState() => _PrivateTutoringScreenState();
}

class _PrivateTutoringScreenState extends State<PrivateTutoringScreen> {
  late Future<PrivateTutoringSnapshot> _future;
  bool _bookingBusy = false;

  @override
  void initState() {
    super.initState();
    _future = widget.repository.load();
  }

  Future<void> _reload() async {
    final next = widget.repository.load();
    setState(() => _future = next);
    await next;
  }

  Future<void> _openExternal(Uri uri, String errorMessage) async {
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(errorMessage)));
    }
  }

  Future<void> _confirmAndBook(PrivateTutoringSlot slot) async {
    if (_bookingBusy) return;
    final controller = TextEditingController(text: widget.initialPhone);
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: QmColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        final bottomInset = MediaQuery.of(ctx).viewInsets.bottom;
        return Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, 24 + bottomInset),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'تأكيد حجز الحصة المجانية',
                style: Theme.of(
                  ctx,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 8),
              Text(
                'الموعد: ${formatPrivateSlotDate(slot.slotDate)} · من 7:00 إلى 8:00 مساءً بتوقيت السعودية.',
                style: TextStyle(color: QmColors.textSecondary, height: 1.5),
              ),
              if (widget.studentEmail.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'ستصلك تفاصيل الحجز ومتابعة دورتك على: ${widget.studentEmail}',
                  style: TextStyle(
                    color: QmColors.accent,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
              const SizedBox(height: 14),
              TextField(
                controller: controller,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(
                  labelText: 'رقم الجوال / الواتساب (اختياري)',
                  hintText: '05XXXXXXXX',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('تأكيد حجز الموعد المجاني'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء'),
              ),
            ],
          ),
        );
      },
    );

    final phone = controller.text.trim();
    controller.dispose();
    if (confirmed != true || !mounted) return;

    setState(() => _bookingBusy = true);
    try {
      await widget.repository.bookTrial(slotDate: slot.slotDate, phone: phone);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'تم تأكيد حجز حصتك المجانية وإرسال التفاصيل على بريدك الإلكتروني',
          ),
        ),
      );
      await _reload();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(mapPrivateBookingError(error))));
      await _reload();
    } finally {
      if (mounted) setState(() => _bookingBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: QmColors.background,
      appBar: AppBar(
        title: const Text('الكورس الفردي الخاص'),
        actions: [
          IconButton(
            tooltip: 'تحديث المواعيد',
            onPressed: _reload,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: FutureBuilder<PrivateTutoringSnapshot>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError || !snapshot.hasData) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('تعذّر تحميل مواعيد الكورس الفردي.'),
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: _reload,
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ],
                  ),
                ),
              );
            }

            final data = snapshot.data!;
            final weeks = groupPrivateSlotsByWeek(data.slots);
            final booking = data.booking;

            return RefreshIndicator(
              onRefresh: _reload,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
                children: [
                  _HeroOverviewCard(isEnrolled: data.isEnrolled),
                  const SizedBox(height: 16),
                  if (booking != null) ...[
                    _MyBookingCard(
                      booking: booking,
                      isEnrolled: data.isEnrolled,
                      onJoinMeeting: (uri) =>
                          _openExternal(uri, 'تعذّر فتح رابط اللقاء.'),
                      onCheckout: () => _openExternal(
                        _privateCheckoutUri,
                        'تعذّر فتح صفحة الاشتراك.',
                      ),
                    ),
                    const SizedBox(height: 18),
                  ],
                  Text(
                    'جدول الحصة المجانية (الأحد – الأربعاء)',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'يوميًا من 7:00 إلى 8:00 مساءً بتوقيت السعودية. الموعد المحجوز يظهر «محجوز» تلقائيًا للآخرين.',
                    style: TextStyle(
                      color: QmColors.textSecondary,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_bookingBusy)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Center(child: CircularProgressIndicator()),
                    ),
                  for (final week in weeks) ...[
                    Padding(
                      padding: const EdgeInsets.only(top: 10, bottom: 8),
                      child: Text(
                        week.label,
                        style: TextStyle(
                          color: QmColors.accent,
                          fontWeight: FontWeight.w900,
                          fontSize: 13,
                        ),
                      ),
                    ),
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        for (final slot in week.slots)
                          _SlotTile(
                            slot: slot,
                            disabled:
                                slot.isBooked || data.hasBooked || _bookingBusy,
                            onTap: () => _confirmAndBook(slot),
                          ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 22),
                  _EnrollmentCard(
                    canEnroll: data.canEnroll,
                    isEnrolled: data.isEnrolled,
                    onCheckout: () => _openExternal(
                      _privateCheckoutUri,
                      'تعذّر فتح صفحة السداد.',
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _HeroOverviewCard extends StatelessWidget {
  const _HeroOverviewCard({required this.isEnrolled});

  final bool isEnrolled;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
          colors: [Color(0xFF2D1254), Color(0xFF5B1FA6), Color(0xFFC72886)],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(999),
            ),
            child: const Text(
              'أول حصة مجانية قبل الاشتراك · تأسيس فردي 1 إلى 1',
              style: TextStyle(
                color: Color(0xFFFFE598),
                fontSize: 11,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(height: 10),
          const Text(
            'كورس التأسيس الفردي الخاص مع أ. علي مغربي',
            style: TextStyle(
              color: Colors.white,
              fontSize: 19,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'سعر الكورس 2500 ريال — احجز حصتك المجانية الأولى الآن، وتصلك كل تفاصيل الموعد ومتابعة دورتك على بريدك الإلكتروني.',
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.9),
              height: 1.55,
              fontSize: 13,
            ),
          ),
          if (isEnrolled) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: QmColors.success,
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.check_circle_rounded, color: Colors.white, size: 18),
                  SizedBox(width: 6),
                  Text(
                    'أنت مشترك في الكورس الفردي الخاص',
                    style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _MyBookingCard extends StatelessWidget {
  const _MyBookingCard({
    required this.booking,
    required this.isEnrolled,
    required this.onJoinMeeting,
    required this.onCheckout,
  });

  final PrivateTutoringBooking booking;
  final bool isEnrolled;
  final ValueChanged<Uri> onJoinMeeting;
  final VoidCallback onCheckout;

  @override
  Widget build(BuildContext context) {
    final uri = booking.meetingUri;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: QmColors.accent, width: 1.4),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.event_available_rounded, color: QmColors.accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  booking.status == 'completed'
                      ? 'اكتملت حصتك المجانية'
                      : 'تم تأكيد موعد حصتك المجانية',
                  style: const TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 15,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '${formatPrivateSlotDate(booking.slotDate)} · 7:00 م – 8:00 م (بتوقيت السعودية)',
            style: TextStyle(
              color: QmColors.textSecondary,
              fontWeight: FontWeight.w700,
            ),
          ),
          if (booking.teacherNotes.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: QmColors.background,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                'ملاحظة المعلم: ${booking.teacherNotes}',
                style: const TextStyle(fontSize: 13, height: 1.5),
              ),
            ),
          ],
          if (uri != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () => onJoinMeeting(uri),
              icon: const Icon(Icons.videocam_outlined),
              label: const Text('الدخول إلى الحصة المباشرة'),
            ),
          ],
          if (!isEnrolled) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: onCheckout,
              icon: const Icon(Icons.payments_outlined),
              label: const Text('اشترك في الكورس الفردي الخاص (2500 ريال)'),
            ),
          ],
        ],
      ),
    );
  }
}

class _SlotTile extends StatelessWidget {
  const _SlotTile({
    required this.slot,
    required this.disabled,
    required this.onTap,
  });

  final PrivateTutoringSlot slot;
  final bool disabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final width = (MediaQuery.of(context).size.width - 42) / 2;
    final bgColor = slot.isMine
        ? QmColors.accent.withValues(alpha: 0.12)
        : slot.isBooked
            ? QmColors.border.withValues(alpha: 0.35)
            : QmColors.surface;
    final borderColor = slot.isMine
        ? QmColors.accent
        : slot.isBooked
            ? QmColors.border
            : QmColors.accent.withValues(alpha: 0.35);

    return SizedBox(
      width: width.clamp(140, 260),
      child: Material(
        color: bgColor,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: borderColor),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: disabled ? null : onTap,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        arabicWeekdayName(slot.dayOfWeek),
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          color: slot.isBooked && !slot.isMine
                              ? QmColors.textSecondary
                              : QmColors.textPrimary,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: slot.isMine
                            ? QmColors.accent
                            : slot.isBooked
                                ? QmColors.border
                                : QmColors.successTint,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        slot.isMine
                            ? 'موعدك'
                            : slot.isBooked
                                ? 'محجوز'
                                : 'متاح',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: slot.isMine
                              ? Colors.white
                              : slot.isBooked
                                  ? QmColors.textSecondary
                                  : QmColors.success,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  formatPrivateSlotShort(slot.slotDate),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: QmColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${slot.startTimeLabel} – ${slot.endTimeLabel}',
                  style: TextStyle(
                    fontSize: 12,
                    color: QmColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _EnrollmentCard extends StatelessWidget {
  const _EnrollmentCard({
    required this.canEnroll,
    required this.isEnrolled,
    required this.onCheckout,
  });

  final bool canEnroll;
  final bool isEnrolled;
  final VoidCallback onCheckout;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: QmColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: QmColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'الاشتراك في الكورس الفردي الخاص — 2500 ريال',
            style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15),
          ),
          const SizedBox(height: 6),
          Text(
            'يشمل المتابعة الفردية الكاملة مع أ. علي مغربي بالإضافة إلى فتح كامل محتوى «بابا الكمي» في حسابك.',
            style: TextStyle(
              color: QmColors.textSecondary,
              fontSize: 13,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 12),
          if (isEnrolled)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: QmColors.successTint,
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                children: [
                  Icon(Icons.check_circle_outline_rounded, color: QmColors.success),
                  SizedBox(width: 8),
                  Expanded(child: Text('تم تفعيل اشتراكك في الكورس الفردي بنجاح.')),
                ],
              ),
            )
          else if (canEnroll)
            FilledButton(
              onPressed: onCheckout,
              child: const Text('اشترك الآن — 2500 ريال'),
            )
          else
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: QmColors.background,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Icon(Icons.lock_outline_rounded, color: QmColors.accent, size: 18),
                  const SizedBox(width: 8),
                  const Expanded(
                    child: Text(
                      'احجز الحصة المجانية الأولى من الجدول أعلاه أولًا، وسيُفتح لك زر الاشتراك فورًا بعدها.',
                      style: TextStyle(fontSize: 12, height: 1.45),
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
