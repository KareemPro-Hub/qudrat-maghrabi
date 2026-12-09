import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> showSimulationScratchpad({
  required BuildContext context,
  required String studentId,
  required String attemptId,
  required String questionId,
}) async {
  final key = 'simulation_scratchpad_$studentId';
  SharedPreferences? preferences;
  Map<String, dynamic> questions = {};
  try {
    preferences = await SharedPreferences.getInstance();
    final saved = jsonDecode(preferences.getString(key) ?? '{}') as Map;
    if (saved['attempt'] == attemptId) {
      questions = Map<String, dynamic>.from(saved['questions'] as Map);
    }
  } catch (_) {
    // The scratchpad can still be used while the dialog is open.
  }

  if (!context.mounted) return;
  final result = await showDialog<Map<String, Object?>>(
    context: context,
    barrierDismissible: false,
    builder: (_) => _ScratchpadDialog(saved: questions[questionId] as Map?),
  );
  if (result == null) return;
  questions[questionId] = result;
  var saved = false;
  try {
    saved =
        await preferences?.setString(
          key,
          jsonEncode({'attempt': attemptId, 'questions': questions}),
        ) ??
        false;
  } catch (_) {
    // Report storage errors without interrupting the attempt.
  }
  if (!saved && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('تعذّر حفظ المسودة على هذا الجهاز.')),
    );
  }
}

class _ScratchpadDialog extends StatefulWidget {
  const _ScratchpadDialog({required this.saved});

  final Map? saved;

  @override
  State<_ScratchpadDialog> createState() => _ScratchpadDialogState();
}

class _ScratchpadDialogState extends State<_ScratchpadDialog> {
  late final _text = TextEditingController(
    text: widget.saved?['text'] as String?,
  );
  late final _strokes = [
    for (final stroke in (widget.saved?['strokes'] as List? ?? const []))
      [
        for (final point in stroke as List)
          Offset((point[0] as num).toDouble(), (point[1] as num).toDouble()),
      ],
  ];

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _addPoint(Offset point, Size size, {bool newStroke = false}) {
    final relative = Offset(
      (point.dx / size.width).clamp(0, 1),
      (point.dy / size.height).clamp(0, 1),
    );
    setState(() {
      if (newStroke || _strokes.isEmpty) {
        _strokes.add([relative]);
      } else {
        _strokes.last.add(relative);
      }
    });
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('مسودة السؤال'),
    content: SizedBox(
      width: 500,
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _text,
              decoration: const InputDecoration(labelText: 'ملاحظاتك'),
              minLines: 1,
              maxLines: 3,
            ),
            const SizedBox(height: 12),
            AspectRatio(
              aspectRatio: 1.4,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final size = constraints.biggest;
                  return GestureDetector(
                    key: const Key('simulation-drawing'),
                    behavior: HitTestBehavior.opaque,
                    onPanStart: (details) =>
                        _addPoint(details.localPosition, size, newStroke: true),
                    onPanUpdate: (details) =>
                        _addPoint(details.localPosition, size),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        border: Border.all(
                          color: Theme.of(context).colorScheme.outlineVariant,
                        ),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: CustomPaint(
                        painter: _ScratchPainter(
                          _strokes,
                          Theme.of(context).colorScheme.onSurface,
                        ),
                        child: const SizedBox.expand(),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => setState(() => _strokes.clear()),
        child: const Text('مسح الرسم'),
      ),
      FilledButton(
        onPressed: () => Navigator.pop(context, {
          'text': _text.text,
          'strokes': [
            for (final stroke in _strokes)
              [
                for (final point in stroke) [point.dx, point.dy],
              ],
          ],
        }),
        child: const Text('حفظ المسودة'),
      ),
    ],
  );
}

class _ScratchPainter extends CustomPainter {
  const _ScratchPainter(this.strokes, this.color);

  final List<List<Offset>> strokes;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.5
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    for (final stroke in strokes) {
      if (stroke.isEmpty) continue;
      final first = stroke.first;
      final path = Path()
        ..moveTo(first.dx * size.width, first.dy * size.height);
      for (final point in stroke.skip(1)) {
        path.lineTo(point.dx * size.width, point.dy * size.height);
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(_ScratchPainter oldDelegate) => true;
}
