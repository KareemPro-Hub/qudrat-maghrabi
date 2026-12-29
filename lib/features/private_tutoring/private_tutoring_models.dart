class PrivateTutoringSlot {
  const PrivateTutoringSlot({
    required this.slotDate,
    required this.dayOfWeek,
    required this.startTimeLabel,
    required this.endTimeLabel,
    required this.isBooked,
    required this.isMine,
    this.myBookingId,
    this.myStatus,
    this.myZoomUrl,
  });

  final String slotDate;
  final int dayOfWeek;
  final String startTimeLabel;
  final String endTimeLabel;
  final bool isBooked;
  final bool isMine;
  final String? myBookingId;
  final String? myStatus;
  final String? myZoomUrl;

  factory PrivateTutoringSlot.fromJson(Map<String, dynamic> json) {
    return PrivateTutoringSlot(
      slotDate: (json['slot_date'] ?? '').toString(),
      dayOfWeek: (json['day_of_week'] as num?)?.toInt() ?? 0,
      startTimeLabel: (json['start_time_label'] ?? '7:00 م').toString(),
      endTimeLabel: (json['end_time_label'] ?? '8:00 م').toString(),
      isBooked: json['is_booked'] == true,
      isMine: json['is_mine'] == true,
      myBookingId: json['my_booking_id']?.toString(),
      myStatus: json['my_status']?.toString(),
      myZoomUrl: json['my_zoom_url']?.toString(),
    );
  }
}

class PrivateTutoringBooking {
  const PrivateTutoringBooking({
    required this.id,
    required this.slotDate,
    required this.dayOfWeek,
    required this.status,
    required this.zoomUrl,
    required this.teacherNotes,
    required this.studentName,
    required this.studentEmail,
    required this.studentPhone,
  });

  final String id;
  final String slotDate;
  final int dayOfWeek;
  final String status;
  final String zoomUrl;
  final String teacherNotes;
  final String studentName;
  final String studentEmail;
  final String studentPhone;

  Uri? get meetingUri => parseSafeMeetingUri(zoomUrl);

  factory PrivateTutoringBooking.fromJson(Map<String, dynamic> json) {
    return PrivateTutoringBooking(
      id: (json['id'] ?? '').toString(),
      slotDate: (json['slot_date'] ?? '').toString(),
      dayOfWeek: (json['day_of_week'] as num?)?.toInt() ?? 0,
      status: (json['status'] ?? 'booked').toString(),
      zoomUrl: (json['zoom_url'] ?? '').toString(),
      teacherNotes: (json['teacher_notes'] ?? '').toString(),
      studentName: (json['student_name'] ?? '').toString(),
      studentEmail: (json['student_email'] ?? '').toString(),
      studentPhone: (json['student_phone'] ?? '').toString(),
    );
  }
}

class PrivateTutoringSnapshot {
  const PrivateTutoringSnapshot({
    required this.slots,
    required this.hasBooked,
    required this.canEnroll,
    required this.isEnrolled,
    this.booking,
  });

  final List<PrivateTutoringSlot> slots;
  final bool hasBooked;
  final bool canEnroll;
  final bool isEnrolled;
  final PrivateTutoringBooking? booking;
}

class PrivateTutoringWeekGroup {
  const PrivateTutoringWeekGroup({
    required this.weekKey,
    required this.label,
    required this.slots,
  });

  final String weekKey;
  final String label;
  final List<PrivateTutoringSlot> slots;
}

const _arabicWeekdays = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const _arabicMonths = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

String arabicWeekdayName(int dayOfWeek) {
  if (dayOfWeek < 0 || dayOfWeek >= _arabicWeekdays.length) return '';
  return _arabicWeekdays[dayOfWeek];
}

String formatPrivateSlotDate(String slotDate) {
  final parts = slotDate.split('-');
  if (parts.length != 3) return slotDate;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  final day = int.tryParse(parts[2]);
  if (year == null || month == null || day == null || month < 1 || month > 12) {
    return slotDate;
  }
  final dt = DateTime.utc(year, month, day);
  // DateTime.weekday: Monday=1..Sunday=7 -> Sunday=0..Saturday=6
  final dow = dt.weekday % 7;
  return '${_arabicWeekdays[dow]} $day ${_arabicMonths[month - 1]} $year';
}

String formatPrivateSlotShort(String slotDate) {
  final parts = slotDate.split('-');
  if (parts.length != 3) return slotDate;
  final month = int.tryParse(parts[1]);
  final day = int.tryParse(parts[2]);
  if (month == null || day == null || month < 1 || month > 12) return slotDate;
  return '$day ${_arabicMonths[month - 1]}';
}

List<PrivateTutoringWeekGroup> groupPrivateSlotsByWeek(
  List<PrivateTutoringSlot> slots,
) {
  final groups = <PrivateTutoringWeekGroup>[];
  final buckets = <String, List<PrivateTutoringSlot>>{};

  for (final slot in slots) {
    final parts = slot.slotDate.split('-');
    if (parts.length != 3) continue;
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y == null || m == null || d == null) continue;
    final dt = DateTime.utc(y, m, d);
    final dow = dt.weekday % 7; // Sunday=0
    final sunday = dt.subtract(Duration(days: dow));
    final key =
        '${sunday.year.toString().padLeft(4, '0')}-${sunday.month.toString().padLeft(2, '0')}-${sunday.day.toString().padLeft(2, '0')}';

    final existing = buckets[key];
    if (existing != null) {
      existing.add(slot);
    } else {
      final list = <PrivateTutoringSlot>[slot];
      buckets[key] = list;
      groups.add(
        PrivateTutoringWeekGroup(
          weekKey: key,
          label: 'أسبوع ${formatPrivateSlotShort(key)}',
          slots: list,
        ),
      );
    }
  }
  return groups;
}

Uri? parseSafeMeetingUri(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;
  final uri = Uri.tryParse(trimmed);
  if (uri == null ||
      uri.scheme != 'https' ||
      uri.hasPort ||
      uri.userInfo.isNotEmpty) {
    return null;
  }
  final host = uri.host.toLowerCase();
  final allowedHost =
      host == 'zoom.us' ||
      host.endsWith('.zoom.us') ||
      host == 'meet.google.com';
  return allowedHost ? uri : null;
}

String mapPrivateBookingError(Object error) {
  final text = error.toString().toLowerCase();
  if (text.contains('slot_already_booked')) {
    return 'عذرًا، تم حجز هذا الموعد للتو من طالب آخر. اختر يومًا آخر متاحًا.';
  }
  if (text.contains('already_booked_trial')) {
    return 'لديك بالفعل حجز سابق للحصة المجانية الأولى.';
  }
  if (text.contains('invalid_slot_day') || text.contains('invalid_slot_date')) {
    return 'هذا الموعد غير متاح حاليًا. اختر موعدًا متاحًا من الأحد إلى الأربعاء.';
  }
  return 'تعذّر إتمام الحجز حاليًا. حاول مرة أخرى بعد قليل.';
}
