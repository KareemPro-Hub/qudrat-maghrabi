import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'student_practice_repository.dart';

class PracticeQuestionView extends StatelessWidget {
  const PracticeQuestionView({
    required this.question,
    required this.selected,
    this.onAnswer,
    this.review = false,
    this.onVideo,
    super.key,
  });

  final PracticeQuestion question;
  final String? selected;
  final ValueChanged<String>? onAnswer;
  final bool review;
  final VoidCallback? onVideo;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final image = question.image;
    final link = Uri.tryParse(question.link ?? '');
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (question.quizTitle case final String title
                when title.isNotEmpty)
              Text(
                title,
                style: theme.textTheme.labelLarge?.copyWith(
                  color: theme.colorScheme.primary,
                ),
              ),
            if (question.text.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Text(question.text, style: theme.textTheme.titleMedium),
              ),
            if (image != null && image.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Image.network(
                  image,
                  width: double.infinity,
                  fit: BoxFit.contain,
                  semanticLabel: 'صورة السؤال',
                  errorBuilder: (_, _, _) =>
                      const Text('تعذّر عرض صورة السؤال.'),
                ),
              ),
            if (link != null && link.scheme == 'https' && link.hasAuthority)
              TextButton.icon(
                onPressed: () async {
                  try {
                    if (await launchUrl(
                      link,
                      mode: LaunchMode.externalApplication,
                    )) {
                      return;
                    }
                  } catch (_) {
                    // Display the same message as an unavailable launcher.
                  }
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('تعذّر فتح المرفق.')),
                    );
                  }
                },
                icon: const Icon(Icons.open_in_new),
                label: Text(question.linkText ?? 'عرض مرفق السؤال'),
              ),
            for (final entry in practiceChoices.entries)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: OutlinedButton(
                  key: ValueKey('choice-${entry.key}'),
                  onPressed: onAnswer == null
                      ? null
                      : () => onAnswer!(entry.key),
                  style: OutlinedButton.styleFrom(
                    backgroundColor: _choiceColor(theme.colorScheme, entry.key),
                    disabledBackgroundColor: _choiceColor(
                      theme.colorScheme,
                      entry.key,
                    ),
                    disabledForegroundColor: theme.colorScheme.onSurface,
                    alignment: AlignmentDirectional.centerStart,
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          [
                            entry.value,
                            if (question.options[entry.key]
                                case final String option when option.isNotEmpty)
                              option,
                          ].join('  '),
                        ),
                      ),
                      if (review && entry.key == question.answer)
                        const Icon(Icons.check_circle_outline),
                      if (entry.key == selected && entry.key != question.answer)
                        Icon(
                          review
                              ? Icons.cancel_outlined
                              : Icons.radio_button_checked,
                        ),
                    ],
                  ),
                ),
              ),
            if (review && selected == null)
              const Text('لم تُجب عن هذا السؤال.'),
            if (review)
              if (question.explanation case final String explanation
                  when explanation.isNotEmpty)
                Text(explanation),
            if (review && onVideo != null)
              TextButton.icon(
                onPressed: onVideo,
                icon: const Icon(Icons.play_circle_outline),
                label: const Text('شرح الإجابة'),
              ),
          ],
        ),
      ),
    );
  }

  Color? _choiceColor(ColorScheme colors, String key) {
    if (review && question.answer == key) return colors.tertiaryContainer;
    if (key == selected) {
      return review ? colors.errorContainer : colors.primaryContainer;
    }
    return null;
  }
}

class PracticeNavigator extends StatelessWidget {
  const PracticeNavigator({
    required this.questions,
    required this.position,
    required this.answers,
    required this.onSelect,
    super.key,
  });

  final List<PracticeQuestion> questions;
  final int position;
  final Map<String, String> answers;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Wrap(
      spacing: 6,
      runSpacing: 4,
      children: [
        for (final (index, question) in questions.indexed)
          Semantics(
            label:
                'السؤال ${index + 1}، ${answers.containsKey(question.id) ? 'تمت الإجابة' : 'بدون إجابة'}',
            selected: index == position,
            child: OutlinedButton(
              onPressed: () => onSelect(index),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(44, 44),
                padding: EdgeInsets.zero,
                foregroundColor: colors.onSurface,
                backgroundColor: answers.containsKey(question.id)
                    ? (Theme.of(context).brightness == Brightness.dark
                          ? Colors.green.shade900
                          : Colors.green.shade100)
                    : colors.errorContainer,
                side: index == position
                    ? BorderSide(color: colors.primary, width: 2)
                    : const BorderSide(color: Colors.transparent),
              ),
              child: Text('${index + 1}'),
            ),
          ),
      ],
    );
  }
}

class PracticeRetry extends StatelessWidget {
  const PracticeRetry({
    required this.message,
    required this.onRetry,
    super.key,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(message, textAlign: TextAlign.center),
        TextButton(onPressed: onRetry, child: const Text('إعادة المحاولة')),
      ],
    ),
  );
}
