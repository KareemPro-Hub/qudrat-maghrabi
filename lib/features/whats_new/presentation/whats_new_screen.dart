import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/domain/release_highlights.dart';

class WhatsNewScreen extends StatefulWidget {
  const WhatsNewScreen({
    required this.version,
    required this.highlights,
    super.key,
  });

  final String version;
  final List<ReleaseHighlight> highlights;

  @override
  State<WhatsNewScreen> createState() => _WhatsNewScreenState();
}

class _WhatsNewScreenState extends State<WhatsNewScreen> {
  final _controller = PageController();
  var _pageIndex = 0;

  int get _pageCount => widget.highlights.length + 1;
  bool get _lastPage => _pageIndex == _pageCount - 1;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _advance() {
    if (_lastPage) {
      Navigator.of(context).pop();
      return;
    }
    final next = _pageIndex + 1;
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.jumpToPage(next);
    } else {
      _controller.animateToPage(
        next,
        duration: const Duration(milliseconds: 320),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          key: const Key('whats-new-screen'),
          backgroundColor: const Color(0xFF5520AB),
          body: DecoratedBox(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                stops: [0, .42, .74, 1],
                colors: [
                  Color(0xFF5322AB),
                  Color(0xFF7631BF),
                  Color(0xFFB43283),
                  Color(0xFFCC535B),
                ],
              ),
            ),
            child: SafeArea(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 540),
                  child: Column(
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(24, 18, 24, 0),
                        child: Semantics(
                          label: 'الشاشة ${_pageIndex + 1} من $_pageCount',
                          child: ExcludeSemantics(
                            child: Row(
                              spacing: 6,
                              children: List.generate(_pageCount, (index) {
                                return Expanded(
                                  child: Container(
                                    height: 4,
                                    decoration: BoxDecoration(
                                      color: index == _pageIndex
                                          ? Colors.white
                                          : const Color(0x56FFFFFF),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                );
                              }),
                            ),
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
                        child: Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            onPressed: () => Navigator.of(context).pop(),
                            style: TextButton.styleFrom(
                              backgroundColor: const Color(0x2EFFFFFF),
                              foregroundColor: Colors.white,
                              side: const BorderSide(color: Color(0x48FFFFFF)),
                              minimumSize: const Size(0, 42),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                              ),
                              textStyle: Theme.of(context).textTheme.titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                            child: const Text('إغلاق'),
                          ),
                        ),
                      ),
                      Expanded(
                        child: PageView.builder(
                          key: const Key('whats-new-stories'),
                          controller: _controller,
                          itemCount: _pageCount,
                          onPageChanged: (index) =>
                              setState(() => _pageIndex = index),
                          itemBuilder: (context, index) {
                            if (index == 0) {
                              return _StoryPage(
                                key: const PageStorageKey('whats-new-welcome'),
                                title: 'الجديد في التحديث',
                                description:
                                    'تعرّف على إضافات المذاكرة والتدريب في تطبيقك.',
                                version: widget.version,
                                illustration: 'assets/whats_new/welcome.png',
                              );
                            }
                            final highlight = widget.highlights[index - 1];
                            return _StoryPage(
                              key: PageStorageKey('whats-new-feature-$index'),
                              title: highlight.title,
                              description: highlight.description,
                              illustration: highlight.illustration,
                              icon: highlight.icon,
                            );
                          },
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(24, 10, 24, 18),
                        child: FilledButton(
                          key: const Key('whats-new-continue'),
                          onPressed: _advance,
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFFFD260),
                            foregroundColor: const Color(0xFF301832),
                            minimumSize: const Size(double.infinity, 56),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 28,
                              vertical: 12,
                            ),
                            side: const BorderSide(color: Color(0xFFFFE7A3)),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(18),
                            ),
                            textStyle: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w900,
                                ),
                          ),
                          child: Row(
                            children: [
                              const SizedBox(width: 22),
                              Expanded(
                                child: Text(
                                  _lastPage ? 'ابدأ' : 'التالي',
                                  textAlign: TextAlign.center,
                                ),
                              ),
                              const Icon(Icons.arrow_forward_rounded, size: 22),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _StoryPage extends StatelessWidget {
  const _StoryPage({
    required this.title,
    required this.description,
    this.illustration,
    this.icon = Icons.rocket_launch_rounded,
    this.version,
    super.key,
  });

  final String title;
  final String description;
  final String? illustration;
  final IconData icon;
  final String? version;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context).textTheme;
    final asset = illustration;
    return LayoutBuilder(
      builder: (context, constraints) {
        final artSize = (constraints.maxHeight * .57).clamp(110.0, 338.0);
        return SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 12),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: math.max(0.0, constraints.maxHeight - 24),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SizedBox.square(
                  dimension: artSize,
                  child: DecoratedBox(
                    decoration: const BoxDecoration(
                      gradient: RadialGradient(
                        colors: [Color(0x42FFCC66), Color(0x00FFCC66)],
                      ),
                    ),
                    child: asset == null
                        ? Icon(icon, color: const Color(0xFFFFD260), size: 96)
                        : Image.asset(asset, excludeFromSemantics: true),
                  ),
                ),
                const SizedBox(height: 14),
                if (version case final String version) ...[
                  Text(
                    'قدرات المغربي',
                    textAlign: TextAlign.center,
                    style: theme.titleMedium?.copyWith(
                      color: const Color(0xFFFFE3A1),
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  Text(
                    'الإصدار $version',
                    textAlign: TextAlign.center,
                    style: theme.bodyMedium?.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: 12),
                ],
                Semantics(
                  header: true,
                  child: Text(
                    title,
                    textAlign: TextAlign.center,
                    style: theme.headlineMedium?.copyWith(
                      color: Colors.white,
                      fontWeight: FontWeight.w900,
                      height: 1.2,
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 370),
                  child: Text(
                    description,
                    textAlign: TextAlign.center,
                    style: theme.bodyLarge?.copyWith(
                      color: const Color(0xFFFDF0FA),
                      height: 1.6,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
