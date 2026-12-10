import 'package:flutter/foundation.dart';

@immutable
class SubscriptionBenefit {
  const SubscriptionBenefit(this.text, {this.included = true});

  final String text;
  final bool included;
}

enum SubscriptionPlanScope { quantitative, verbal, combo }

@immutable
class SubscriptionPlan {
  const SubscriptionPlan({
    required this.id,
    required this.productId,
    required this.name,
    required this.duration,
    required this.durationDays,
    required this.fallbackPriceSar,
    required this.benefits,
    this.scope = SubscriptionPlanScope.quantitative,
    this.popular = false,
  });

  final String id;
  final String productId;
  final String name;
  final String duration;
  final int durationDays;
  final double fallbackPriceSar;
  final List<SubscriptionBenefit> benefits;
  final SubscriptionPlanScope scope;
  final bool popular;

  /// السعر الاحتياطي كنص: بدون كسور إذا كان رقمًا صحيحًا، وبمنزلتين غير ذلك.
  String get fallbackPriceLabel {
    return fallbackPriceSar == fallbackPriceSar.roundToDouble()
        ? fallbackPriceSar.toStringAsFixed(0)
        : fallbackPriceSar.toStringAsFixed(2);
  }

  static const monthly = SubscriptionPlan(
    id: 'monthly',
    productId: 'com.qudratmaghrabi.app.subscription.monthly',
    name: 'الأساسية',
    duration: 'شهر واحد',
    durationDays: 30,
    fallbackPriceSar: 19.99,
    benefits: [
      SubscriptionBenefit('تأسيس قوي يبدأ بك من الصفر'),
      SubscriptionBenefit('فيديوهات احترافية بجودة عالية'),
      SubscriptionBenefit('اختبار تطبيقي بعد كل درس'),
      SubscriptionBenefit('تحليل إجاباتك بالذكاء الاصطناعي', included: false),
      SubscriptionBenefit('تقارير تكشف مستواك بدقة', included: false),
    ],
  );

  static const quarterly = SubscriptionPlan(
    id: 'quarterly',
    productId: 'com.qudratmaghrabi.app.subscription.quarterly',
    name: 'المميزة',
    duration: '3 أشهر',
    durationDays: 90,
    fallbackPriceSar: 39.99,
    popular: true,
    benefits: [
      SubscriptionBenefit('جميع مزايا الباقة الأساسية'),
      SubscriptionBenefit('أحدث بنوك أسئلة المحوسب'),
      SubscriptionBenefit('محاكاة مكثفة بلا حدود'),
      SubscriptionBenefit('حلول التجميعات بأسرع الاستراتيجيات'),
      SubscriptionBenefit('خطة ذكية تناسب نقاط ضعفك', included: false),
    ],
  );

  static const semiannual = SubscriptionPlan(
    id: 'semiannual',
    productId: 'com.qudratmaghrabi.app.subscription.semiannual',
    name: 'الاحترافية',
    duration: '6 أشهر',
    durationDays: 180,
    fallbackPriceSar: 59.99,
    benefits: [
      SubscriptionBenefit('جميع مزايا الباقة المميزة'),
      SubscriptionBenefit('بث مباشر أسبوعي مع الطلاب'),
      SubscriptionBenefit('قروب تفاعلي للدعم المستمر'),
      SubscriptionBenefit('جلسات مراجعة مركزة ومباشرة'),
      SubscriptionBenefit('تحليل شامل وخطة تفوق شخصية'),
    ],
  );

  static const verbalSemiannual = SubscriptionPlan(
    id: 'verbal_semiannual',
    productId: 'com.qudratmaghrabi.app.subscription.verbal.semiannual',
    name: 'بابا اللفظي',
    duration: '6 أشهر',
    durationDays: 180,
    fallbackPriceSar: 119,
    scope: SubscriptionPlanScope.verbal,
    benefits: [
      SubscriptionBenefit('3 حصص مجانية للتجربة قبل الاشتراك'),
      SubscriptionBenefit('شرح مهارات اللفظي كاملة بأسلوب مبسّط'),
      SubscriptionBenefit('أكثر من 1000 سؤال وتدريب على بنوك اللفظي'),
      SubscriptionBenefit('30 اختبارًا شاملًا للمحاكاة والتقييم'),
      SubscriptionBenefit('وصول كامل لدروس واختبارات اللفظي لمدة 6 أشهر'),
    ],
  );

  static const comboSemiannual = SubscriptionPlan(
    id: 'combo_semiannual',
    productId: 'com.qudratmaghrabi.app.subscription.combo.semiannual',
    name: 'الباكدج الشامل',
    duration: '6 أشهر',
    durationDays: 180,
    fallbackPriceSar: 199,
    scope: SubscriptionPlanScope.combo,
    popular: true,
    benefits: [
      SubscriptionBenefit('6 حصص مجانية للتجربة (3 كمي + 3 لفظي)'),
      SubscriptionBenefit('كورس بابا الكمي كاملًا (تأسيس + بنوك + أقسام ذهبية)'),
      SubscriptionBenefit('كورس بابا اللفظي كاملًا مع 30 اختبارًا شاملًا'),
      SubscriptionBenefit('أكثر من 3000 سؤال وميزة أخطائي وخطة اختبارك'),
      SubscriptionBenefit('وصول شامل للقسمين معًا لمدة 6 أشهر بأوفر سعر'),
    ],
  );

  static const quantitativePlans = [monthly, quarterly, semiannual];
  static const verbalAndComboPlans = [comboSemiannual, verbalSemiannual];
  static const all = [
    monthly,
    quarterly,
    semiannual,
    comboSemiannual,
    verbalSemiannual,
  ];

  static SubscriptionPlan? fromProductId(String productId) {
    for (final plan in all) {
      if (plan.productId == productId) return plan;
    }
    return null;
  }
}
