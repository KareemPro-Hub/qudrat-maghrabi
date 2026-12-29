import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_models.dart';

void main() {
  test('formats Sun-Wed dates accurately in Arabic', () {
    // 2027-01-03 is Sunday
    expect(formatPrivateSlotDate('2027-01-03'), 'الأحد 3 يناير 2027');
    expect(formatPrivateSlotShort('2027-01-04'), '4 يناير');
    expect(arabicWeekdayName(0), 'الأحد');
    expect(arabicWeekdayName(3), 'الأربعاء');
  });

  test('groups slots by Sunday-starting week cleanly', () {
    final slots = [
      const PrivateTutoringSlot(
        slotDate: '2027-01-03',
        dayOfWeek: 0,
        startTimeLabel: '7:00 م',
        endTimeLabel: '8:00 م',
        isBooked: false,
        isMine: false,
      ),
      const PrivateTutoringSlot(
        slotDate: '2027-01-04',
        dayOfWeek: 1,
        startTimeLabel: '7:00 م',
        endTimeLabel: '8:00 م',
        isBooked: true,
        isMine: false,
      ),
      const PrivateTutoringSlot(
        slotDate: '2027-01-10',
        dayOfWeek: 0,
        startTimeLabel: '7:00 م',
        endTimeLabel: '8:00 م',
        isBooked: false,
        isMine: false,
      ),
    ];

    final grouped = groupPrivateSlotsByWeek(slots);
    expect(grouped.length, 2);
    expect(grouped[0].weekKey, '2027-01-03');
    expect(grouped[0].slots.length, 2);
    expect(grouped[1].weekKey, '2027-01-10');
    expect(grouped[1].slots.length, 1);
  });

  test('allows only https zoom.us and meet.google.com links', () {
    expect(
      parseSafeMeetingUri('https://us02web.zoom.us/j/123456789')?.host,
      'us02web.zoom.us',
    );
    expect(
      parseSafeMeetingUri('https://meet.google.com/abc-defg-hij')?.host,
      'meet.google.com',
    );
    expect(parseSafeMeetingUri('http://zoom.us/j/123'), isNull);
    expect(parseSafeMeetingUri('https://evil.example.com/j/123'), isNull);
    expect(parseSafeMeetingUri(''), isNull);
  });

  test('maps known booking errors into clear Arabic messages', () {
    expect(
      mapPrivateBookingError('slot_already_booked'),
      contains('تم حجز هذا الموعد'),
    );
    expect(
      mapPrivateBookingError('already_booked_trial'),
      contains('حجز سابق'),
    );
  });
}
