import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:qudrat_maghrabi_app/features/private_tutoring/private_tutoring_models.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

abstract interface class PrivateTutoringRepository {
  Future<PrivateTutoringSnapshot> load();
  Future<PrivateTutoringBooking> bookTrial({
    required String slotDate,
    String? phone,
  });
}

class SupabasePrivateTutoringRepository implements PrivateTutoringRepository {
  SupabasePrivateTutoringRepository(this._client);

  final SupabaseClient _client;

  static final Uri _sendEmailEndpoint = Uri.parse(
    'https://www.qudratmaghrabi.com/api/send-email',
  );

  @override
  Future<PrivateTutoringSnapshot> load() async {
    final results = await Future.wait<dynamic>([
      _client.rpc('get_private_tutoring_schedule', params: {'p_weeks': 4}),
      _client.rpc('get_my_private_tutoring_status'),
    ]);

    final rawSlots = results[0];
    final slots = <PrivateTutoringSlot>[];
    if (rawSlots is List) {
      for (final item in rawSlots) {
        if (item is Map) {
          slots.add(
            PrivateTutoringSlot.fromJson(Map<String, dynamic>.from(item)),
          );
        }
      }
    }

    final rawStatus = results[1];
    final statusMap = rawStatus is Map
        ? Map<String, dynamic>.from(rawStatus)
        : <String, dynamic>{};

    final rawBooking = statusMap['booking'];
    final booking = rawBooking is Map
        ? PrivateTutoringBooking.fromJson(Map<String, dynamic>.from(rawBooking))
        : null;

    return PrivateTutoringSnapshot(
      slots: slots,
      hasBooked: statusMap['has_booked'] == true,
      canEnroll: statusMap['can_enroll'] == true,
      isEnrolled: statusMap['is_enrolled'] == true,
      booking: booking,
    );
  }

  @override
  Future<PrivateTutoringBooking> bookTrial({
    required String slotDate,
    String? phone,
  }) async {
    final response = await _client.rpc(
      'book_private_tutoring_trial',
      params: {
        'p_slot_date': slotDate,
        'p_phone': phone?.trim().isEmpty == true ? null : phone?.trim(),
      },
    );

    if (response is! Map) {
      throw StateError('Invalid booking response');
    }

    final booking = PrivateTutoringBooking.fromJson(
      Map<String, dynamic>.from(response),
    );

    // إرسال إيميل الإشعار للمعلم (mr.ali.maths1@gmail.com) وإيميل التأكيد والمتابعة للطالب في الخلفية
    unawaited(_notifyBookingEmails(booking.id));
    return booking;
  }

  Future<void> _notifyBookingEmails(String bookingId) async {
    try {
      final token = _client.auth.currentSession?.accessToken;
      if (token == null || token.isEmpty || bookingId.isEmpty) return;

      await http
          .post(
            _sendEmailEndpoint,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            },
            body: jsonEncode({
              'type': 'private_tutoring_booking',
              'data': {'bookingId': bookingId},
            }),
          )
          .timeout(const Duration(seconds: 12));
    } catch (_) {
      // الحجز تم بالفعل في قاعدة البيانات؛ لا نعطّل تجربة الطالب لو تعثّر البريد مؤقتًا.
    }
  }
}
