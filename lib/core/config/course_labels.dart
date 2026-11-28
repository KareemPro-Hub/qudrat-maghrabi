abstract final class CourseLabels {
  static const foundationCourseId = '40176e62-f9e8-4a85-82ce-5cfb8e65c15c';
  static const goldenSectionsCourseId = '6aab68b7-eab2-401f-b98e-8f7e9689835e';
  static const goldenSectionsTitle = 'الأقسام الذهبية';

  /// يوحّد اسم كورس «بنوك الأسئلة والاختبارات» إلى «الأقسام الذهبية» في كل شاشات التطبيق.
  static String normalizeTitle(String rawTitle, {String? courseId}) {
    final trimmed = rawTitle.trim();
    if (courseId == goldenSectionsCourseId ||
        trimmed == 'بنوك الأسئلة والاختبارات' ||
        trimmed == 'بنوك الأسئلة') {
      return goldenSectionsTitle;
    }
    return trimmed;
  }
}
