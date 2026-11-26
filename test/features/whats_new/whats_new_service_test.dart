import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qudrat_maghrabi_app/core/config/app_metadata.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/data/whats_new_service.dart';
import 'package:qudrat_maghrabi_app/features/whats_new/domain/release_highlights.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../fakes/fake_auth_repository.dart';
import '../../widget_test.dart' show createTestApp;

void main() {
  const service = WhatsNewService(currentVersion: '1.1.8');

  test('the current app version ships its own release highlights', () {
    final highlights = ReleaseHighlights.forVersion(AppMetadata.versionName);
    expect(highlights, isNotEmpty);
    for (final highlight in highlights) {
      expect(highlight.title.trim(), isNotEmpty);
      expect(highlight.description.trim(), isNotEmpty);
    }
  });

  test('a fresh install does not see the update highlights', () async {
    SharedPreferences.setMockInitialValues({});
    await service.recordLaunch();
    expect(await service.takePendingHighlights(), isEmpty);
  });

  test('an updated install sees the highlights exactly once', () async {
    SharedPreferences.setMockInitialValues({'remember_me': true});
    await service.recordLaunch();
    expect(await service.takePendingHighlights(), isNotEmpty);
    expect(await service.takePendingHighlights(), isEmpty);

    // إقلاع جديد لنفس الإصدار ما يرجّعش الشاشة.
    await service.recordLaunch();
    expect(await service.takePendingHighlights(), isEmpty);
  });

  test('the next version shows again after an earlier one was seen', () async {
    SharedPreferences.setMockInitialValues({WhatsNewService.prefKey: '1.1.7'});
    await service.recordLaunch();
    expect(await service.takePendingHighlights(), isNotEmpty);
  });

  test('a version without highlights stays silent', () async {
    SharedPreferences.setMockInitialValues({'remember_me': true});
    const unknown = WhatsNewService(currentVersion: '0.0.1');
    await unknown.recordLaunch();
    expect(await unknown.takePendingHighlights(), isEmpty);
  });

  testWidgets('updated student sees the highlights once, then home', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({'remember_me': true});
    final repository = FakeAuthRepository(
      restoredProfile: FakeAuthRepository.studentProfile,
    );
    await tester.pumpWidget(createTestApp(repository));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('whats-new-screen')), findsOneWidget);
    expect(find.text('الجديد في التحديث'), findsOneWidget);
    for (final highlight in ReleaseHighlights.forVersion(
      AppMetadata.versionName,
    )) {
      expect(find.text(highlight.title), findsOneWidget);
    }

    await tester.tap(find.byKey(const Key('whats-new-continue')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('whats-new-screen')), findsNothing);
    expect(find.text('هدية البداية'), findsOneWidget);

    // فتح التطبيق مرة تانية على نفس الإصدار.
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(createTestApp(repository));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('whats-new-screen')), findsNothing);
  });

  testWidgets('new student after a fresh install goes straight home', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final repository = FakeAuthRepository(
      restoredProfile: FakeAuthRepository.studentProfile,
    );
    await tester.pumpWidget(createTestApp(repository));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('whats-new-screen')), findsNothing);
    expect(find.text('هدية البداية'), findsOneWidget);
  });
}
