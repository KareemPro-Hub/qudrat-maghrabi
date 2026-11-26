import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_gradients.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/domain/release_highlights.dart';
import 'package:qudrat_maghrabi_app/shared/widgets/qm_gradient_button.dart';

/// شاشة «الجديد في التحديث»: كروت لمزايا الإصدار، بهوية قدرات المغربي.
class WhatsNewScreen extends StatelessWidget {
  const WhatsNewScreen({
    required this.version,
    required this.highlights,
    super.key,
  });

  final String version;
  final List<ReleaseHighlight> highlights;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Scaffold(
      key: const Key('whats-new-screen'),
      body: DecoratedBox(
        decoration: BoxDecoration(gradient: QmGradients.softBackground),
        child: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: ListView(
                  physics: const BouncingScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(24, 36, 24, 24),
                  children: [
                    Center(
                      child: Container(
                        width: 84,
                        height: 84,
                        decoration: BoxDecoration(
                          gradient: QmGradients.brand,
                          borderRadius: BorderRadius.circular(28),
                          boxShadow: [
                            BoxShadow(
                              color: QmColors.pink.withValues(alpha: 0.28),
                              blurRadius: 30,
                              offset: const Offset(0, 14),
                            ),
                          ],
                        ),
                        child: const Icon(
                          Icons.rocket_launch_rounded,
                          color: Colors.white,
                          size: 42,
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
                    Text(
                      'الجديد في التحديث',
                      textAlign: TextAlign.center,
                      style: textTheme.headlineMedium?.copyWith(
                        color: QmColors.textPrimary,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'الإصدار $version — إضافات تقرّبك من الـ 100٪',
                      textAlign: TextAlign.center,
                      style: textTheme.bodyLarge?.copyWith(
                        color: QmColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 30),
                    for (var index = 0; index < highlights.length; index++)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: _HighlightCard(
                          highlight: highlights[index],
                          index: index,
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
                child: QmGradientButton(
                  key: const Key('whats-new-continue'),
                  label: 'متابعة',
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HighlightCard extends StatelessWidget {
  const _HighlightCard({required this.highlight, required this.index});

  final ReleaseHighlight highlight;
  final int index;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 420 + index * 140),
      curve: Curves.easeOutCubic,
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(0, (1 - value) * 18),
          child: child,
        ),
      ),
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: QmColors.surface,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: QmColors.border),
          boxShadow: [
            BoxShadow(
              color: QmColors.purple.withValues(alpha: 0.07),
              blurRadius: 22,
              offset: const Offset(0, 10),
            ),
          ],
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: QmColors.lavender,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Icon(highlight.icon, color: QmColors.accent, size: 28),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    highlight.title,
                    style: TextStyle(
                      color: QmColors.textPrimary,
                      fontSize: 17,
                      height: 1.35,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    highlight.description,
                    style: TextStyle(
                      color: QmColors.textSecondary,
                      fontSize: 14,
                      height: 1.6,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
