import 'package:flutter/material.dart';
import 'package:qudrat_maghrabi_app/core/theme/qm_colors.dart';
import 'package:qudrat_maghrabi_app/features/golden_live/data/golden_live_repository.dart';
import 'package:url_launcher/url_launcher.dart';

const _coverAsset = 'assets/brand/golden_live_cover.webp';
const _coverRatio = 1670 / 942;

class GoldenLiveCourseCard extends StatelessWidget {
  const GoldenLiveCourseCard({required this.onTap, super.key});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(17));
    return Material(
      color: QmColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: radius,
        side: BorderSide(color: QmColors.border),
      ),
      child: InkWell(
        borderRadius: radius,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            children: [
              Flexible(
                flex: 2,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: const AspectRatio(
                    aspectRatio: _coverRatio,
                    child: Image(
                      image: AssetImage(_coverAsset),
                      fit: BoxFit.contain,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'دورة الأقسام الذهبية',
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'حصص مجانية على زوم',
                      style: TextStyle(color: QmColors.accent),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_left_rounded, color: QmColors.accent),
            ],
          ),
        ),
      ),
    );
  }
}

class GoldenLiveScreen extends StatefulWidget {
  const GoldenLiveScreen({required this.repository, super.key});

  final GoldenLiveRepository repository;

  @override
  State<GoldenLiveScreen> createState() => _GoldenLiveScreenState();
}

class _GoldenLiveScreenState extends State<GoldenLiveScreen> {
  late Future<GoldenLiveRegistration> _registration;
  bool _registering = false;

  @override
  void initState() {
    super.initState();
    _registration = widget.repository.load();
  }

  void _reload() => setState(() => _registration = widget.repository.load());

  Future<void> _register() async {
    if (_registering) return;
    setState(() => _registering = true);
    try {
      await widget.repository.register();
      if (mounted) _reload();
    } catch (_) {
      if (mounted) _showMessage('تعذّر التسجيل. تقدر تحاول مرة ثانية.');
    } finally {
      if (mounted) setState(() => _registering = false);
    }
  }

  Future<void> _join(Uri uri) async {
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // The device may have no app that can open the link.
    }
    if (mounted) _showMessage('تعذّر فتح رابط زوم.');
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: QmColors.background,
      appBar: AppBar(
        title: const Text('دورة الأقسام الذهبية'),
        actions: [
          Padding(
            padding: const EdgeInsetsDirectional.only(end: 14),
            child: Image.asset(
              'assets/brand/qudrat_maghrabi_logo.png',
              width: 44,
              height: 38,
              semanticLabel: 'قدرات المغربي',
            ),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: FutureBuilder<GoldenLiveRegistration>(
              future: _registration,
              builder: (context, snapshot) {
                final registration = snapshot.data;
                return ListView(
                  padding: const EdgeInsets.fromLTRB(18, 12, 18, 32),
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(20),
                      child: const AspectRatio(
                        aspectRatio: _coverRatio,
                        child: Image(
                          image: AssetImage(_coverAsset),
                          fit: BoxFit.contain,
                          semanticLabel: 'غلاف دورة الأقسام الذهبية المجانية',
                        ),
                      ),
                    ),
                    const SizedBox(height: 17),
                    Text(
                      'تدرّب على القسم الكمي في حصص مباشرة مجانية على زوم.',
                      style: Theme.of(context).textTheme.bodyLarge,
                    ),
                    const SizedBox(height: 16),
                    if (snapshot.connectionState != ConnectionState.done)
                      const Center(
                        child: CircularProgressIndicator(
                          semanticsLabel: 'جاري تحميل الدورة',
                        ),
                      )
                    else if (snapshot.hasError || registration == null) ...[
                      const Text('تعذّر تحميل الدورة.'),
                      TextButton.icon(
                        onPressed: _reload,
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ] else if (!registration.isRegistered)
                      FilledButton(
                        onPressed: _registering ? null : _register,
                        child: Text(
                          _registering
                              ? 'جاري التسجيل…'
                              : 'سجّل في الدورة مجانًا',
                        ),
                      )
                    else ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: QmColors.successTint,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Row(
                          children: [
                            Icon(
                              Icons.check_circle_outline_rounded,
                              color: QmColors.success,
                            ),
                            SizedBox(width: 8),
                            Expanded(child: Text('تم تسجيلك في الدورة.')),
                          ],
                        ),
                      ),
                      const SizedBox(height: 18),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'مواعيد الحصص',
                              style: Theme.of(context).textTheme.titleLarge
                                  ?.copyWith(fontWeight: FontWeight.w900),
                            ),
                          ),
                          IconButton(
                            tooltip: 'تحديث المواعيد',
                            onPressed: _reload,
                            icon: const Icon(Icons.refresh_rounded),
                          ),
                        ],
                      ),
                      if (registration.sessions.isEmpty)
                        const Text('سيظهر موعد الحصة هنا عند نشره.'),
                      for (final session in registration.sessions)
                        _SessionCard(session: session, onJoin: _join),
                    ],
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _SessionCard extends StatelessWidget {
  const _SessionCard({required this.session, required this.onJoin});

  final GoldenLiveSession session;
  final ValueChanged<Uri> onJoin;

  @override
  Widget build(BuildContext context) {
    final zoomUri = session.zoomJoinUri;
    final localizations = MaterialLocalizations.of(context);
    final riyadh = session.startsAt.toUtc().add(const Duration(hours: 3));
    final date = localizations.formatFullDate(riyadh);
    final time = localizations.formatTimeOfDay(TimeOfDay.fromDateTime(riyadh));
    return Card(
      margin: const EdgeInsets.only(top: 8, bottom: 4),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              session.title,
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 5),
            Text(
              '$date، $time · بتوقيت السعودية',
              style: TextStyle(color: QmColors.textSecondary),
            ),
            if (zoomUri != null) ...[
              const SizedBox(height: 10),
              FilledButton.icon(
                onPressed: () => onJoin(zoomUri),
                icon: const Icon(Icons.videocam_outlined),
                label: const Text('انضم للحصة على زوم'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
