import 'package:flutter/material.dart';

/// ميزة واحدة في شاشة «الجديد في التحديث».
class ReleaseHighlight {
  const ReleaseHighlight({
    required this.icon,
    required this.title,
    required this.description,
    this.illustration,
  });

  final IconData icon;
  final String title;
  final String description;
  final String? illustration;
}

/// مزايا كل إصدار، بالاسم المطابق لـ `AppMetadata.versionName`.
///
/// مع كل إصدار جديد لـ iPhone وAndroid: أضف مدخلًا جديدًا بالمزايا المنفّذة فعلًا
/// في هذا الإصدار فقط، بلا إعادة مزايا قديمة. الإصدار اللي مالوش مدخل هنا
/// ما بتظهرش له الشاشة. ممنوع أيقونات الصلبان أو التصويب أو الخنازير.
abstract final class ReleaseHighlights {
  static const Map<String, List<ReleaseHighlight>> byVersion = {
    '1.1.18': [
      ReleaseHighlight(
        icon: Icons.workspace_premium_rounded,
        title: 'تدرّب على الأقسام الذهبية للفظي',
        description:
            'اختر من 146 قسمًا ضمن اشتراك اللفظي أو الباقة الشاملة، ثم اختبر سرعتك في تحدّي المحاكاة.',
      ),
      ReleaseHighlight(
        icon: Icons.insights_rounded,
        title: 'درجتك من أول نظرة',
        description:
            'شوف درجتك ودرجة النجاح من نفس مجموع محاولتك، حتى لو اختلف عدد الأسئلة بين الأقسام.',
      ),
    ],
    '1.1.17': [
      ReleaseHighlight(
        icon: Icons.workspace_premium_rounded,
        title: 'الأقسام الذهبية للفظي',
        description:
            'تدرّب على 146 قسمًا ضمن اشتراك اللفظي أو الباقة الشاملة. ابحث بالاسم أو الرقم، وراجع أخطاءك بعد كل اختبار.',
      ),
      ReleaseHighlight(
        icon: Icons.timer_outlined,
        title: 'تحدّي المحاكاة للفظي',
        description:
            'اختبر سرعتك في 11 سؤالًا من 5 أقسام خلال 11 دقيقة. كبّر النص واقرأ القطعة بوضوح قبل الإجابة.',
      ),
    ],
    '1.1.16': [
      ReleaseHighlight(
        icon: Icons.school_rounded,
        title: 'كورس التأسيس الفردي الخاص مع المعلم',
        description:
            'احجز أول حصة مجانية مباشرة مع أ. علي مغربي قبل الاشتراك في الكورس الفردي الخاص.',
      ),
      ReleaseHighlight(
        icon: Icons.calendar_month_rounded,
        title: 'جدول مواعيد مباشر (الأحد – الأربعاء)',
        description:
            'اختر الموعد المتاح من الساعة 7 إلى 8 مساءً بتوقيت السعودية مع تأكيد فوري ومتابعة على بريدك الإلكتروني.',
      ),
    ],
    '1.1.15': [
      ReleaseHighlight(
        icon: Icons.emoji_events_rounded,
        title: 'نقاطك ولوحة المتصدرين',
        description:
            'اجمع النقاط مع كل درس واختبار، ونافس ضمن أوائل 5 طلاب كل أسبوع.',
      ),
      ReleaseHighlight(
        icon: Icons.workspace_premium_rounded,
        title: 'مكافأة نجم القدرات',
        description:
            'عند 3,000 نقطة تفتح لك شهادة «نجم القدرات» وتمديد مجاني 30 يوم لاشتراكك.',
      ),
      ReleaseHighlight(
        icon: Icons.ondemand_video_rounded,
        title: 'حلول الأقسام وتحسينات الواجهة',
        description:
            'شاهد فيديو شرح القسم كامل وراجع حلولك مباشرة بواجهة أنعم وأوضح.',
      ),
    ],
    '1.1.14': [
      ReleaseHighlight(
        icon: Icons.menu_book_rounded,
        title: 'بابا اللفظي',
        description:
            'دروس اللفظي وبنوك المهارات.\nأكثر من 500 سؤال و30 اختبارًا شاملًا.',
        illustration: 'assets/whats_new/verbal.png',
      ),
      ReleaseHighlight(
        icon: Icons.fact_check_outlined,
        title: 'أخطائي',
        description:
            'كل غلطة فرصة ترفع مستواك.\nراجع أخطاءك في الكمي واللفظي، حلّ الأسئلة من جديد، وتابع اللي صحّحته.',
        illustration: 'assets/whats_new/mistakes.png',
      ),
      ReleaseHighlight(
        icon: Icons.timer_outlined,
        title: 'تحدّي المحاكاة',
        description:
            'حلّ 11 سؤالًا من الأقسام الذهبية في 11 دقيقة، مع مسودة لكل سؤال.',
        illustration: 'assets/whats_new/simulation.png',
      ),
    ],
    '1.1.13': [
      ReleaseHighlight(
        icon: Icons.menu_book_rounded,
        title: 'بابا اللفظي والاختبارات الشاملة',
        description: 'افتح دروس اللفظي وبنوك المهارات، وحلّ 30 نموذجًا شاملًا.',
      ),
      ReleaseHighlight(
        icon: Icons.fact_check_outlined,
        title: 'أخطائي',
        description:
            'تدرّب على أسئلتك السابقة في الكمي واللفظي، وتابع الأسئلة اللي صححتها.',
      ),
      ReleaseHighlight(
        icon: Icons.timer_outlined,
        title: 'تحدّي المحاكاة',
        description:
            'حلّ 11 سؤالًا من الأقسام الذهبية في 11 دقيقة مع مسودة لكل سؤال.',
      ),
    ],
    '1.1.12': [
      ReleaseHighlight(
        icon: Icons.menu_book_rounded,
        title: 'قسم اللفظي في التطبيق',
        description:
            'تصفّح دورات واختبارات قسم اللفظي وتابع تقدّمك مباشرة من التطبيق.',
      ),
    ],
    '1.1.11': [
      ReleaseHighlight(
        icon: Icons.calendar_month_rounded,
        title: 'خطة اختبارك',
        description:
            'حدّد موعد اختبارك وتابع مهامك اليومية من الموقع والتطبيق بنفس الحساب.',
      ),
    ],
    '1.1.10': [
      ReleaseHighlight(
        icon: Icons.videocam_rounded,
        title: 'دورة الأقسام الذهبية المباشرة',
        description:
            'سجّل مجانًا من التطبيق، وتابع مواعيد الحصص وانضم إليها على زوم.',
      ),
      ReleaseHighlight(
        icon: Icons.quiz_rounded,
        title: 'أول ثلاثة أقسام مجانًا',
        description:
            'افتح اختبارات الأقسام من الغلاف في الرئيسية أو من التبويب السفلي.',
      ),
    ],
    '1.1.9': [
      ReleaseHighlight(
        icon: Icons.notifications_active_rounded,
        title: 'إشعارات فورية على جوالك',
        description:
            'يصلك تنبيه مباشر فور نزول أي اختبار أو قسم أو درس جديد حتى والتطبيق مغلق.',
      ),
      ReleaseHighlight(
        icon: Icons.workspace_premium_rounded,
        title: 'الأقسام الذهبية في الواجهة',
        description:
            'ادخل إلى الأقسام الذهبية مباشرة من الشريط السفلي بدءًا من القسم الأول دون بحث.',
      ),
    ],
    '1.1.8': [
      ReleaseHighlight(
        icon: Icons.quiz_rounded,
        title: 'تصفّح بنوك الأسئلة قبل الاشتراك',
        description:
            'افتح بنوك الأسئلة واطّلع على محتواها كاملًا، '
            'واشترك حين تكون جاهزًا للبدء.',
      ),
      ReleaseHighlight(
        icon: Icons.new_releases_rounded,
        title: 'كل جديد أمامك أولًا بأول',
        description: 'بعد كل تحديث تظهر لك أبرز الإضافات في شاشة واحدة سريعة.',
      ),
    ],
  };

  static List<ReleaseHighlight> forVersion(String version) =>
      byVersion[version] ?? const [];
}
