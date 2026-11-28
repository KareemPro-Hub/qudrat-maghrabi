import 'package:qudrat_maghrabi_app/features/notifications/domain/app_notification.dart';

abstract interface class NotificationRepository {
  Future<List<AppNotification>> load({required String userId});

  Future<void> markAllRead({required String userId});

  Future<void> registerDevicePushToken({
    required String platform,
    required String token,
    String? appVersion,
  });

  Future<void> unregisterDevicePushToken({
    required String platform,
    required String token,
  });
}

class EmptyNotificationRepository implements NotificationRepository {
  const EmptyNotificationRepository();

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
  }) async {}

  @override
  Future<void> unregisterDevicePushToken({
    required String platform,
    required String token,
  }) async {}
}
