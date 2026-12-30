import 'package:flutter/material.dart';

/// Keep the original resolution available for reading a multi-paragraph passage.
class QuestionImage extends StatelessWidget {
  const QuestionImage(this.url, {super.key});
  final String url;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'تكبير صورة السؤال',
    child: InkWell(
      onTap: () => showDialog<void>(
        context: context,
        builder: (context) => Dialog.fullscreen(
          child: Scaffold(
            appBar: AppBar(
              leading: const BackButton(),
              title: const Text('صورة السؤال'),
            ),
            body: SafeArea(
              child: InteractiveViewer(
                maxScale: 8,
                child: Center(
                  child: Image.network(
                    url,
                    fit: BoxFit.contain,
                    errorBuilder: (_, _, _) =>
                        const Text('تعذّر عرض صورة السؤال.'),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
      child: Image.network(
        url,
        width: double.infinity,
        fit: BoxFit.contain,
        cacheWidth: 1080,
        errorBuilder: (_, _, _) =>
            const Text('تعذّر عرض صورة السؤال. اضغط للمحاولة مرة أخرى.'),
      ),
    ),
  );
}
