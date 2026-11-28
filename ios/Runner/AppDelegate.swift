import Flutter
import UIKit
import UserNotifications

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate, UNUserNotificationCenterDelegate {
  // أبل ما بتتيحش منع تسجيل الشاشة، فأقصى المتاح إننا نكشفه ونغطّي المحتوى
  // فورًا لحد ما التسجيل يقف. الغطاء بيتحط فوق النافذة نفسها عشان يشمل كل
  // الشاشات من غير أي تعديل في كود Flutter.
  private var captureOverlay: UIView?
  private var overlayRetries = 0
  private var screenCaptureChannel: FlutterMethodChannel?
  private var pushChannel: FlutterMethodChannel?
  private var currentApnsToken: String?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleScreenCaptureChange),
      name: UIScreen.capturedDidChangeNotification,
      object: nil
    )
    // أبل مابتتيحش منع لقطة الشاشة، بس بتبلّغنا بعد حدوثها — فبنمرّرها لـ Flutter
    // عشان يحذّر الطالب ويسجّل الواقعة باسمه.
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleScreenshotTaken),
      name: UIApplication.userDidTakeScreenshotNotification,
      object: nil
    )
    let result = super.application(application, didFinishLaunchingWithOptions: launchOptions)
    handleScreenCaptureChange()
    return result
  }

  override func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    let token = deviceToken.map { String(format: "%02x", $0) }.joined()
    currentApnsToken = token
    pushChannel?.invokeMethod("onToken", arguments: [
      "platform": "ios",
      "token": token,
    ])
    super.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
  }

  override func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    super.application(application, didFailToRegisterForRemoteNotificationsWithError: error)
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    if #available(iOS 14.0, *) {
      completionHandler([.banner, .list, .sound, .badge])
    } else {
      completionHandler([.alert, .sound, .badge])
    }
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    clearApplicationBadge()
    let userInfo = response.notification.request.content.userInfo
    let route = userInfo["route"] as? String ?? "notifications"
    pushChannel?.invokeMethod("onNotificationTap", arguments: ["route": route])
    completionHandler()
  }

  private func clearApplicationBadge() {
    DispatchQueue.main.async {
      if #available(iOS 16.0, *) {
        UNUserNotificationCenter.current().setBadgeCount(0) { _ in }
      } else {
        UIApplication.shared.applicationIconBadgeNumber = 0
      }
    }
  }

  private func handlePushChannelCall(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "registerForPush":
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { [weak self] granted, _ in
        DispatchQueue.main.async {
          if granted {
            UIApplication.shared.registerForRemoteNotifications()
          }
          if let token = self?.currentApnsToken {
            result(["platform": "ios", "token": token, "granted": granted])
          } else {
            result(["platform": "ios", "granted": granted])
          }
        }
      }
    case "getCurrentToken":
      if let token = currentApnsToken {
        result(["platform": "ios", "token": token])
      } else {
        result(nil)
      }
    case "clearBadge":
      clearApplicationBadge()
      result(nil)
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  @objc private func handleScreenCaptureChange() {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      if UIScreen.main.isCaptured {
        self.showCaptureOverlay()
      } else {
        self.hideCaptureOverlay()
      }
    }
  }

  /// في دورة حياة UIScene (اللي التطبيق بيستخدمها — شوف SceneDelegate.swift و
  /// UIApplicationSceneManifest في Info.plist) بترجع `self.window` **nil** لأن
  /// النافذة بتخص الـ SceneDelegate مش الـ AppDelegate. ده كان بيخلّي الغطاء
  /// ما يظهرش خالص، فكشف تسجيل الشاشة على iOS كان بلا أي أثر.
  private func activeWindow() -> UIWindow? {
    if let window = self.window { return window }
    let windowScenes = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
    if let key = windowScenes
      .first(where: { $0.activationState == .foregroundActive })?
      .windows.first(where: { $0.isKeyWindow }) {
      return key
    }
    return windowScenes.flatMap { $0.windows }.first
  }

  private func showCaptureOverlay() {
    guard captureOverlay == nil else { return }
    guard let window = activeWindow() else {
      // النافذة لسه ما اتجهّزتش (بيحصل لو التسجيل شغّال وقت الإقلاع) — نعيد
      // المحاولة بعد لحظة بدل ما نسيب الشاشة مكشوفة، بحد أقصى 10 محاولات.
      guard overlayRetries < 10 else { return }
      overlayRetries += 1
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
        self?.handleScreenCaptureChange()
      }
      return
    }
    overlayRetries = 0

    let overlay = UIView(frame: window.bounds)
    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    overlay.backgroundColor = UIColor.black

    let label = UILabel()
    label.text = "تسجيل الشاشة غير مسموح داخل التطبيق"
    label.textColor = UIColor.white
    label.textAlignment = .center
    label.numberOfLines = 0
    label.font = UIFont.systemFont(ofSize: 17, weight: .semibold)
    label.translatesAutoresizingMaskIntoConstraints = false
    overlay.addSubview(label)
    NSLayoutConstraint.activate([
      label.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
      label.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
      label.leadingAnchor.constraint(greaterThanOrEqualTo: overlay.leadingAnchor, constant: 24),
      label.trailingAnchor.constraint(lessThanOrEqualTo: overlay.trailingAnchor, constant: -24),
    ])

    window.addSubview(overlay)
    window.bringSubviewToFront(overlay)
    captureOverlay = overlay
  }

  private func hideCaptureOverlay() {
    captureOverlay?.removeFromSuperview()
    captureOverlay = nil
  }

  @objc private func handleScreenshotTaken() {
    screenCaptureChannel?.invokeMethod("screenshotTaken", arguments: nil)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    // بناخد الـ messenger من الـ registrar لأنه المسار الموثّق والمستقر.
    if let registrar = engineBridge.pluginRegistry.registrar(
      forPlugin: "QudratScreenCapture"
    ) {
      screenCaptureChannel = FlutterMethodChannel(
        name: "qudrat/screen_capture",
        binaryMessenger: registrar.messenger()
      )
    }
    if let pushRegistrar = engineBridge.pluginRegistry.registrar(
      forPlugin: "QudratPushNotifications"
    ) {
      let channel = FlutterMethodChannel(
        name: "qudrat/push_notifications",
        binaryMessenger: pushRegistrar.messenger()
      )
      channel.setMethodCallHandler { [weak self] call, result in
        self?.handlePushChannelCall(call, result: result)
      }
      pushChannel = channel
      if let token = currentApnsToken {
        channel.invokeMethod("onToken", arguments: [
          "platform": "ios",
          "token": token,
        ])
      }
    }
  }
}
