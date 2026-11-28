import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/notification_repository.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/push_notification_service.dart';
import 'package:qudrat_maghrabi_app/features/notifications/domain/app_notification.dart';

class _RecordingNotificationRepository implements NotificationRepository {
  final List<({String platform, String token, String? appVersion})> registered =
      [];
  final List<({String platform, String token})> unregistered = [];

  @override
  Future<List<AppNotification>> load({required String userId}) async =>
      const [];

  @override
  Future<void> markAllRead({required String userId}) async {}

  @override
  Future<void> registerDevicePushToken({
    required String platform,
    required String token,
    String? appVersion,
  }) async {
    registered.add((platform: platform, token: token, appVersion: appVersion));
  }

  @override
  Future<void> unregisterDevicePushToken({
    required String platform,
    required String token,
  }) async {
    unregistered.add((platform: platform, token: token));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('qudrat/push_notifications_test');

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test(
    'syncForStudent registers returned token and unregisters on sign out',
    () async {
      final fakeToken = 'a' * 64;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            if (call.method == 'registerForPush') {
              return {'platform': 'ios', 'token': fakeToken, 'granted': true};
            }
            if (call.method == 'getCurrentToken') {
              return {'platform': 'ios', 'token': fakeToken};
            }
            return null;
          });

      final repo = _RecordingNotificationRepository();
      final service = PushNotificationService(
        channel: channel,
        appVersion: '1.1.9',
      );

      await service.syncForStudent(repository: repo);
      expect(repo.registered.length, 1);
      expect(repo.registered.first.platform, 'ios');
      expect(repo.registered.first.token, fakeToken);
      expect(repo.registered.first.appVersion, '1.1.9');

      await service.unregisterCurrentDevice(repository: repo);
      expect(repo.unregistered.length, 1);
      expect(repo.unregistered.first.platform, 'ios');
      expect(repo.unregistered.first.token, fakeToken);
    },
  );

  test(
    'syncForStudent fails silently when platform channel is missing',
    () async {
      final repo = _RecordingNotificationRepository();
      final service = PushNotificationService(
        channel: const MethodChannel('qudrat/push_notifications_missing'),
        appVersion: '1.1.9',
      );

      await service.syncForStudent(repository: repo);
      expect(repo.registered, isEmpty);
    },
  );
}
