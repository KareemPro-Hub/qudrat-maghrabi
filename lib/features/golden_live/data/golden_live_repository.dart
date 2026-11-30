class GoldenLiveRegistration {
  const GoldenLiveRegistration.unregistered()
    : isRegistered = false,
      sessions = const [];

  const GoldenLiveRegistration.registered(this.sessions) : isRegistered = true;

  final bool isRegistered;
  final List<GoldenLiveSession> sessions;
}

class GoldenLiveSession {
  const GoldenLiveSession({
    required this.title,
    required this.startsAt,
    required this.zoomUrl,
  });

  final String title;
  final DateTime startsAt;
  final String zoomUrl;

  Uri? get zoomJoinUri {
    final uri = Uri.tryParse(zoomUrl);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.hasPort ||
        uri.userInfo.isNotEmpty ||
        !(uri.host == 'zoom.us' || uri.host.endsWith('.zoom.us')) ||
        !_joinPath.hasMatch(uri.path)) {
      return null;
    }
    return uri;
  }

  static final _joinPath = RegExp(
    r'^/(?:j|w|my|meeting/register|webinar/register)/\S+$',
  );
}

abstract interface class GoldenLiveRepository {
  Future<GoldenLiveRegistration> load();
  Future<void> register();
}
