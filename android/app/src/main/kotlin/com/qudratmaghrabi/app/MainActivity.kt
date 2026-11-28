package com.qudratmaghrabi.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// local_auth بيحتاج FragmentActivity عشان يعرض حوار البصمة على أندرويد.
class MainActivity : FlutterFragmentActivity() {
  companion object {
    private const val NOTIFICATION_PERMISSION_REQUEST_CODE = 1091
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // FLAG_SECURE بيمنع تصوير الشاشة وتسجيلها لكل شاشات التطبيق، وده اللي
    // بيحمي دروس الفيديو والاختبارات من التسريب على أندرويد.
    window.setFlags(
      WindowManager.LayoutParams.FLAG_SECURE,
      WindowManager.LayoutParams.FLAG_SECURE,
    )
    super.onCreate(savedInstanceState)
    PushBridge.ensureNotificationChannel(this)
  }

  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    val channel = MethodChannel(
      flutterEngine.dartExecutor.binaryMessenger,
      PushBridge.CHANNEL_NAME,
    )
    PushBridge.methodChannel = channel
    channel.setMethodCallHandler { call, result ->
      when (call.method) {
        "registerForPush" -> {
          val granted = requestNotificationPermissionIfNeeded()
          fetchFcmTokenIfConfigured()
          val response = mutableMapOf<String, Any>(
            "platform" to "android",
            "granted" to granted,
          )
          PushBridge.currentToken?.let { response["token"] = it }
          result.success(response)
        }
        "getCurrentToken" -> {
          val token = PushBridge.currentToken
          if (token != null) {
            result.success(mapOf("platform" to "android", "token" to token))
          } else {
            result.success(null)
          }
        }
        "clearBadge" -> result.success(null)
        else -> result.notImplemented()
      }
    }
  }

  private fun requestNotificationPermissionIfNeeded(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      return true
    }
    val granted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.POST_NOTIFICATIONS,
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
      ActivityCompat.requestPermissions(
        this,
        arrayOf(Manifest.permission.POST_NOTIFICATIONS),
        NOTIFICATION_PERMISSION_REQUEST_CODE,
      )
    }
    return granted
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == NOTIFICATION_PERMISSION_REQUEST_CODE &&
      grantResults.isNotEmpty() &&
      grantResults[0] == PackageManager.PERMISSION_GRANTED
    ) {
      fetchFcmTokenIfConfigured()
    }
  }

  private fun fetchFcmTokenIfConfigured() {
    try {
      if (FirebaseApp.getApps(this).isEmpty()) return
      FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
        if (!token.isNullOrBlank()) {
          PushBridge.notifyToken(token)
        }
      }
    } catch (_: Throwable) {
      // Safe no-op when google-services.json has not been bundled yet.
    }
  }
}
