import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';

class ExamPlanIntroScreen extends StatelessWidget {
  const ExamPlanIntroScreen({
    required this.onStart,
    required this.onDismiss,
    super.key,
  });

  final VoidCallback onStart;
  final VoidCallback onDismiss;

  static const _benefits = [
    'اعرف كم يوم باقي على اختبارك',
    'اختر مسار المذاكرة المناسب لك',
    'تابع مهامك وإنجازك كل يوم',
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: QmColors.background,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(
                      height: 56,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          Image.asset(
                            'assets/brand/qudrat_maghrabi_logo.png',
                            width: 84,
                            height: 52,
                            fit: BoxFit.contain,
                          ),
                          Align(
                            alignment: AlignmentDirectional.centerEnd,
                            child: IconButton(
                              tooltip: 'إغلاق',
                              onPressed: onDismiss,
                              icon: const Icon(Icons.close_rounded),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Container(
                      constraints: BoxConstraints(
                        minHeight: (constraints.maxHeight - 98).clamp(
                          0.0,
                          680.0,
                        ),
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(25),
                        gradient: const RadialGradient(
                          center: Alignment(0, -0.98),
                          radius: 0.95,
                          colors: [Color(0xFF802CBE), Color(0xFF35145A)],
                        ),
                      ),
                      padding: const EdgeInsets.fromLTRB(20, 26, 20, 20),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Column(
                            children: [
                              const _CountdownExample(),
                              const SizedBox(height: 21),
                              Text(
                                'خطة اختبارك',
                                key: const Key('exam-plan-intro-title'),
                                textAlign: TextAlign.center,
                                style: Theme.of(context)
                                    .textTheme
                                    .headlineMedium
                                    ?.copyWith(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w900,
                                    ),
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'حدّد موعدك وابدأ الاستعداد من اليوم.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: Color(0xFFF1DEF9),
                                  fontSize: 15,
                                ),
                              ),
                              const SizedBox(height: 19),
                              for (final benefit in _benefits)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 9),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 23,
                                        height: 23,
                                        alignment: Alignment.center,
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF704598),
                                          borderRadius: BorderRadius.circular(
                                            7,
                                          ),
                                        ),
                                        child: const Icon(
                                          Icons.check_rounded,
                                          color: Colors.white,
                                          size: 17,
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          benefit,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                          Padding(
                            padding: const EdgeInsets.only(top: 22),
                            child: Material(
                              color: Colors.transparent,
                              clipBehavior: Clip.antiAlias,
                              borderRadius: BorderRadius.circular(13),
                              child: Ink(
                                decoration: const BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [
                                      Color(0xFFFFBC83),
                                      Color(0xFFFF88B2),
                                    ],
                                  ),
                                ),
                                child: InkWell(
                                  key: const Key('exam-plan-intro-start'),
                                  onTap: onStart,
                                  child: const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 13),
                                    child: Text(
                                      'لنبدأ  ←',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        color: QmColors.deepPurple,
                                        fontWeight: FontWeight.w900,
                                        fontSize: 18,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CountdownExample extends StatelessWidget {
  const _CountdownExample();

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'مثال: 18 يومًا على الاختبار',
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: 144,
        child: CustomPaint(
          painter: _CountdownRing(),
          child: const Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '18',
                  textDirection: TextDirection.ltr,
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 46,
                    height: 1,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'يومًا على الاختبار',
                  style: TextStyle(color: Color(0xFFF2E0F7), fontSize: 13),
                ),
                Text(
                  'مثال',
                  style: TextStyle(color: Color(0xFFE5C8F5), fontSize: 11),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _CountdownRing extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.shortestSide / 2 - 5;
    const start = -math.pi / 3;
    final rect = Rect.fromCircle(center: center, radius: radius);
    canvas.drawCircle(center, radius, Paint()..color = const Color(0xFF44216C));
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 8
      ..color = const Color(0xFF7943A1);
    canvas.drawCircle(center, radius, stroke);
    stroke.shader = const SweepGradient(
      colors: [QmColors.coral, QmColors.pink],
      endAngle: math.pi * 1.34,
      transform: GradientRotation(start),
    ).createShader(rect);
    canvas.drawArc(rect, start, math.pi * 1.34, false, stroke);
  }

  @override
  bool shouldRepaint(_CountdownRing oldDelegate) => false;
}
