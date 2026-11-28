import 'dart:async';

import 'package:flutter/services.dart';
import 'package:qudrat_maghrabi_app/core/config/app_metadata.dart';
import 'package:qudrat_maghrabi_app/features/notifications/data/notification_repository.dart';

/// جسر تسجيل جهاز الطالب لاستقبال الإشعارات الخارجية (APNs على iOS وFCM على Android).
/// يفشل بهدوء تام لو الطالب رفض الإذن أو المنصة غير مدعومة، ولا يعطّل الواجهة أبدًا.
class PushNotificationService {
  PushNotificationService({
    this.channel = const MethodChannel('qudrat/push_notifications'),
    this.appVersion = AppMetadata.versionName,
  });

  final MethodChannel channel;
  final String appVersion;

  String? _lastPlatform;
  String? _lastToken;
  NotificationRepository? _activeRepository;
  VoidCallback? _onNotificationTap;
  bool _handlerBound = false;

  Future<void> syncForStudent({
    required NotificationRepository repository,
    VoidCallback? onNotificationTap,
  }) async {
    _activeRepository = repository;
    _onNotificationTap = onNotificationTap;
    _bindChannelHandlerIfNeeded();

    try {
      final result = await channel.invokeMapMethod<Object?, Object?>(
        'registerForPush',
      );
      await _handleTokenMap(result, repository);
    } on MissingPluginException {
      // طبيعي في الاختبارات أو المنصات المكتبية.
    } on PlatformException {
      // لا نعطّل دخول الطالب بسبب خطأ نظام الإشعارات.
    } catch (_) {}
  }

  Future<void> unregisterCurrentDevice({
    required NotificationRepository repository,
  }) async {
    var platform = _lastPlatform;
    var token = _lastToken;
    if (platform == null || token == null) {
      try {
        final current = await channel.invokeMapMethod<Object?, Object?>(
          'getCurrentToken',
        );
        platform = _readString(current?['platform']);
        token = _readString(current?['token']);
      } catch (_) {
        return;
      }
    }
    if (platform == null || token == null) return;
    try {
      await repository.unregisterDevicePushToken(
        platform: platform,
        token: token,
      );
    } catch (_) {
      // فشل حذف الرمز لا يمنع تسجيل الخروج.
    } finally {
      _lastPlatform = null;
      _lastToken = null;
      _activeRepository = null;
    }
  }

  Future<void> clearBadge() async {
    try {
      await channel.invokeMethod<void>('clearBadge');
    } catch (_) {}
  }

  void _bindChannelHandlerIfNeeded() {
    if (_handlerBound) return;
    _handlerBound = true;
    channel.setMethodCallHandler((call) async {
      if (call.method == 'onToken') {
        final repository = _activeRepository;
        if (repository == null) return;
        final args = call.arguments;
        if (args is Map<Object?, Object?>) {
          await _handleTokenMap(args, repository);
        }
      } else if (call.method == 'onNotificationTap') {
        _onNotificationTap?.call();
      }
    });
  }

  Future<void> _handleTokenMap(
    Map<Object?, Object?>? payload,
    NotificationRepository repository,
  ) async {
    if (payload == null) return;
    final platform = _readString(payload['platform']);
    final token = _readString(payload['token']);
    if (platform == null || token == null) return;
    if (platform != 'ios' && platform != 'android') return;
    if (token.length < 20) return;

    _lastPlatform = platform;
    _lastToken = token;
    try {
      await repository.registerDevicePushToken(
        platform: platform,
        token: token,
        appVersion: appVersion,
      );
    } catch (_) {
      // عدم جاهزية الجدول أو انقطاع الشبكة لا يؤثران على تجربة الطالب.
    }
  }

  String? _readString(Object? value) {
    if (value is! String) return null;
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
}
