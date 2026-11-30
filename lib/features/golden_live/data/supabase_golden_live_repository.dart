import 'package:qudrat_maghrabi_app/features/golden_live/data/golden_live_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class SupabaseGoldenLiveRepository implements GoldenLiveRepository {
  SupabaseGoldenLiveRepository(this._client);

  final SupabaseClient _client;

  String get _studentId {
    final user = _client.auth.currentUser;
    if (user == null) throw StateError('A student session is required');
    return user.id;
  }

  @override
  Future<GoldenLiveRegistration> load() async {
    final registration = await _client
        .from('golden_live_registrations')
        .select('student_id')
        .eq('student_id', _studentId)
        .maybeSingle();
    if (registration == null) {
      return const GoldenLiveRegistration.unregistered();
    }
    final schedule = await _client
        .from('golden_live_sessions')
        .select('title, starts_at, zoom_url')
        .eq('is_published', true)
        .order('starts_at', ascending: true)
        .order('id', ascending: true);
    return GoldenLiveRegistration.registered([
      for (final row in schedule)
        GoldenLiveSession(
          title: row['title'] as String,
          startsAt: DateTime.parse(row['starts_at'] as String),
          zoomUrl: row['zoom_url'] as String,
        ),
    ]);
  }

  @override
  Future<void> register() async {
    try {
      await _client.from('golden_live_registrations').insert({
        'student_id': _studentId,
      });
    } on PostgrestException catch (error) {
      // The student may already have joined from the website or another device.
      if (error.code != '23505') rethrow;
    }
  }
}
