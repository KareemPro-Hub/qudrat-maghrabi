import 'package:qudrat_maghrabi_app/core/config/app_metadata.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/domain/release_highlights.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// يحدد متى تظهر شاشة «الجديد في التحديث»: مرة واحدة لكل إصدار، بعد التحديث.
///
/// التثبيت الجديد مش تحديث، فما بتظهرش له الشاشة. الإصدارات القديمة ما كانتش
/// بتخزّن رقم الإصدار، فالتفرقة بتتم عند الإقلاع قبل الدخول: لو التخزين المحلي
/// فاضي تمامًا فده تثبيت جديد ويتسجّل الإصدار الحالي كمعروض؛ ولو فيه بيانات
/// سابقة (تذكرني، المظهر، الجلسة...) فده مستخدم حدّث التطبيق فتظهر له الشاشة.
class WhatsNewService {
  const WhatsNewService({this.currentVersion = AppMetadata.versionName});

  static const String prefKey = 'whats_new_seen_version';
  static const _examIntroKey = 'exam_plan_intro_seen_version';
  static const _examPlanRelease = '1.1.11';

  bool get isExamPlanRelease => currentVersion == _examPlanRelease;

  Future<bool> shouldShowExamPlanIntro() async {
    if (!isExamPlanRelease) return false;
    try {
      final prefs = await SharedPreferences.getInstance().timeout(
        const Duration(seconds: 2),
      );
      return prefs.getString(_examIntroKey) != currentVersion;
    } catch (_) {
      return false;
    }
  }

  Future<void> markExamPlanIntroSeen() async {
    try {
      final prefs = await SharedPreferences.getInstance().timeout(
        const Duration(seconds: 2),
      );
      await prefs.setString(_examIntroKey, currentVersion);
      await prefs.setString(prefKey, currentVersion);
    } catch (_) {
      // A storage failure should never block opening the plan.
    }
  }

  static Future<void>? _launchBaseline;

  final String currentVersion;

  /// يُستدعى مرة عند إقلاع التطبيق، قبل أي تسجيل دخول.
  Future<void> recordLaunch() {
    return _launchBaseline = _recordLaunch();
  }

  Future<void> _recordLaunch() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getString(prefKey) != null) return;
      final hasPreviousData = prefs.getKeys().any((key) => key != prefKey);
      if (!hasPreviousData) {
        await prefs.setString(prefKey, currentVersion);
      }
    } catch (_) {
      // التخزين غير متاح — ما نعرضش الشاشة بدل ما نعرضها بالغلط.
    }
  }

  /// يرجّع مزايا الإصدار الحالي لو لسه ما اتعرضتش، ويسجّلها كمعروضة فورًا
  /// علشان ما تتكررش حتى لو التطبيق اتقفل والشاشة مفتوحة.
  Future<List<ReleaseHighlight>> takePendingHighlights() async {
    try {
      await _launchBaseline;
      final highlights = ReleaseHighlights.forVersion(currentVersion);
      if (highlights.isEmpty) return const [];
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getString(prefKey) == currentVersion) return const [];
      await prefs.setString(prefKey, currentVersion);
      return highlights;
    } catch (_) {
      return const [];
    }
  }
}
