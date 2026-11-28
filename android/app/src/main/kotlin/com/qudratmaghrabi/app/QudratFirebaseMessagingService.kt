package com.qudratmaghrabi.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import io.flutter.plugin.common.MethodChannel

object PushBridge {
  const val CHANNEL_NAME = "qudrat/push_notifications"
  const val ANDROID_CHANNEL_ID = "qudrat_general"
  const val ANDROID_CHANNEL_NAME = "إشعارات قدرات المغربي"

  @Volatile
  var currentToken: String? = null

  @Volatile
  var methodChannel: MethodChannel? = null

  private val mainHandler = Handler(Looper.getMainLooper())

  fun ensureNotificationChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      ?: return
    val channel = NotificationChannel(
      ANDROID_CHANNEL_ID,
      ANDROID_CHANNEL_NAME,
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = "تنبيهات الاختبارات والأقسام والدروس الجديدة"
      enableVibration(true)
    }
    manager.createNotificationChannel(channel)
  }

  fun notifyToken(token: String) {
    val clean = token.trim()
    if (clean.isEmpty()) return
    currentToken = clean
    mainHandler.post {
      methodChannel?.invokeMethod(
        "onToken",
        mapOf("platform" to "android", "token" to clean),
      )
    }
  }
}

class QudratFirebaseMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    super.onNewToken(token)
    PushBridge.notifyToken(token)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    super.onMessageReceived(message)
    PushBridge.ensureNotificationChannel(this)
    val title = message.notification?.title ?: message.data["title"] ?: "قدرات المغربي"
    val body = message.notification?.body ?: message.data["body"] ?: return

    val launchIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags)

    val notification = NotificationCompat.Builder(this, PushBridge.ANDROID_CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    manager.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
  }
}
