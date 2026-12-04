import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:qudrat_maghrabi_app/core/config/error_monitoring.dart';
import 'package:qudrat_maghrabi_app/features/auth/data/auth_repository.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/account_role.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/auth_failure.dart';
import 'package:qudrat_maghrabi_app/features/auth/domain/auth_profile.dart';

class SupabaseAuthRepository implements AuthRepository {
  SupabaseAuthRepository(
    this._client, {
    void Function(AuthDiagnosticEvent event)? onDiagnostic,
  }) : _onDiagnostic = onDiagnostic ?? ErrorMonitoring.reportAuthDiagnostic;

  static const _mobileAuthCallback = 'qudratmaghrabi://reset-password';

  final SupabaseClient _client;
  final void Function(AuthDiagnosticEvent event) _onDiagnostic;

  @override
  Stream<void> get passwordRecoveryEvents => _client.auth.onAuthStateChange
      .where((data) => data.event == AuthChangeEvent.passwordRecovery)
      .map((_) {});

  @override
  bool get hasStoredSession => _client.auth.currentSession != null;

  /// عدد محاولات استعادة الجلسة عند أخطاء الشبكة المؤقتة.
  static const int _restoreAttempts = 3;
  static const Duration _restoreRetryDelay = Duration(milliseconds: 700);

  @override
  Future<AuthProfile?> restoreSession() async {
    var session = _client.auth.currentSession;
    if (session == null) return null;

    if (session.isExpired) {
      try {
        session = (await _client.auth.refreshSession().timeout(
          const Duration(seconds: 10),
        )).session;
      } on AuthException catch (error) {
        _reportAuthException(
          operation: 'restore_session_refresh',
          error: error,
        );
        return null;
      } catch (_) {
        // فشل التحديث غالبًا بيكون انقطاع نت أو مهلة، ومش سبب لمسح الجلسة.
        // بنرجع بدون ملف، والطالب يقدر يعيد المحاولة بالبصمة أو يخرج بنفسه.
        return null;
      }
    }

    final user = session?.user;
    if (user == null) return null;

    for (var attempt = 1; attempt <= _restoreAttempts; attempt++) {
      try {
        final profile = await _fetchProfile(
          user.id,
        ).timeout(const Duration(seconds: 6));
        if (profile.role != AccountRole.student ||
            profile.primaryRole != AccountRole.student ||
            !profile.isActive) {
          await _safeSignOut();
          return null;
        }
        return profile;
      } on AuthFailure catch (failure) {
        if (failure.code == 'unsupported_role') {
          await _safeSignOut();
          return null;
        }
        if (attempt == _restoreAttempts) return null;
        await Future<void>.delayed(_restoreRetryDelay);
      } on PostgrestException catch (error) {
        if (attempt == _restoreAttempts) {
          _reportPostgrestException(
            operation: 'restore_session_profile',
            error: error,
          );
          return null;
        }
        await Future<void>.delayed(_restoreRetryDelay);
      } catch (_) {
        // أي فشل آخر (شبكة، مهلة، خطأ مؤقت من القاعدة) يستاهل إعادة محاولة،
        // ولو فشل في الآخر بنحافظ على الجلسة بدل ما نطرد الطالب.
        if (attempt == _restoreAttempts) return null;
        await Future<void>.delayed(_restoreRetryDelay);
      }
    }
    return null;
  }

  @override
  Future<AuthProfile> signIn({
    required String identifier,
    required String password,
  }) async {
    final normalizedIdentifier = identifier.trim();

    try {
      final AuthResponse response;
      if (normalizedIdentifier.contains('@')) {
        response = await _client.auth.signInWithPassword(
          email: normalizedIdentifier.toLowerCase(),
          password: password,
        );
      } else {
        response = await _client.auth.signInWithPassword(
          phone: _normalizePhone(normalizedIdentifier),
          password: password,
        );
      }

      final user = response.user;
      if (user == null) {
        throw const AuthFailure(
          code: 'missing_user',
          message: 'تعذّر قراءة بيانات الحساب. حاول مرة أخرى',
        );
      }

      final currentProfile = await _fetchProfile(user.id);
      if (!currentProfile.isActive) {
        await _safeSignOut();
        throw const AuthFailure(
          code: 'account_disabled',
          message: 'هذا الحساب موقوف. تواصل مع إدارة المنصة',
        );
      }

      if (currentProfile.role != AccountRole.student ||
          currentProfile.primaryRole != AccountRole.student) {
        await _safeSignOut();
        throw const AuthFailure(
          code: 'student_only',
          message: 'هذه المنصة مخصّصة لحسابات الطلاب فقط',
        );
      }

      await _client.rpc(
        'set_my_active_portal',
        params: {'p_portal': AccountRole.student.databaseValue},
      );
      return await _fetchProfile(user.id);
    } on AuthFailure {
      rethrow;
    } on AuthException catch (error) {
      _reportAuthException(operation: 'sign_in', error: error);
      throw AuthFailure(
        code: error.code ?? 'auth_error',
        message: _arabicAuthMessage(error),
      );
    } on PostgrestException catch (error) {
      _reportPostgrestException(operation: 'sign_in_profile', error: error);
      await _safeSignOut();
      throw const AuthFailure(
        code: 'profile_unavailable',
        message: 'تم التحقق من الحساب لكن تعذّر تحميل ملفه. حاول مجددًا',
      );
    } catch (_) {
      throw const AuthFailure(
        code: 'network_error',
        message: 'تعذّر الاتصال بالمنصة. تحقق من الإنترنت وحاول مجددًا',
      );
    }
  }

  @override
  Future<AuthProfile> signUp({
    required String fullName,
    required String email,
    required String phone,
    required String password,
  }) async {
    try {
      final response = await _client.auth.signUp(
        email: email.trim().toLowerCase(),
        password: password,
        data: {
          'full_name': fullName.trim(),
          'phone': _normalizePhone(phone),
          'role': AccountRole.student.databaseValue,
        },
      );

      if (response.user == null) {
        throw const AuthFailure(
          code: 'signup_failed',
          message: 'تعذّر إنشاء الحساب. حاول مرة أخرى',
        );
      }

      // مع تفعيل تأكيد البريد، Supabase مابيرجعش خطأ لو الإيميل مسجّل قبل كده
      // (حماية ضد تعداد الحسابات)؛ بيرجع مستخدم بـ identities فاضية. من غير
      // الفحص ده كان الطالب يشوف "تم إنشاء الحساب" وما توصلهوش رسالة ولا يقدر
      // يسجّل دخول بالباسورد اللي كتبه.
      if (response.user!.identities?.isEmpty ?? false) {
        throw const AuthFailure(
          code: 'user_already_exists',
          message:
              'البريد الإلكتروني مسجّل مسبقًا. سجّل الدخول أو استخدم "نسيت كلمة المرور"',
        );
      }

      if (response.session == null) {
        throw const AuthFailure(
          code: 'signup_session_unavailable',
          message:
              'تعذّر فتح الحساب تلقائيًا. جرّب تسجيل الدخول أو تواصل مع الدعم.',
        );
      }
      final profile = await restoreSession();
      if (profile == null) {
        throw const AuthFailure(
          code: 'signup_profile_unavailable',
          message:
              'تم إنشاء الحساب. تعذّر تحميل بياناته الآن، جرّب تسجيل الدخول مجددًا.',
        );
      }
      return profile;
    } on AuthFailure {
      rethrow;
    } on AuthException catch (error) {
      _reportAuthException(operation: 'sign_up', error: error);
      throw AuthFailure(
        code: error.code ?? 'signup_error',
        message: _arabicSignUpMessage(error),
      );
    } catch (_) {
      throw const AuthFailure(
        code: 'network_error',
        message: 'تعذّر الاتصال بالمنصة. تحقق من الإنترنت وحاول مجددًا',
      );
    }
  }

  @override
  Future<void> sendPasswordReset({required String email}) async {
    try {
      await _client.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        redirectTo: _mobileAuthCallback,
      );
    } on AuthException catch (error) {
      _reportAuthException(operation: 'password_reset', error: error);
      throw AuthFailure(
        code: error.code ?? 'recovery_error',
        message: _arabicRecoveryMessage(error),
      );
    } catch (_) {
      throw const AuthFailure(
        code: 'network_error',
        message: 'تعذّر إرسال رابط الاستعادة. تحقق من الإنترنت وحاول مجددًا',
      );
    }
  }

  @override
  Future<void> updateRecoveredPassword({required String password}) async {
    try {
      final response = await _client.auth.updateUser(
        UserAttributes(password: password),
      );
      if (response.user == null) {
        throw const AuthFailure(
          code: 'password_update_failed',
          message: 'تعذّر تحديث كلمة المرور. اطلب رابطًا جديدًا وحاول مجددًا',
        );
      }
      await _safeSignOut();
    } on AuthFailure {
      rethrow;
    } on AuthException catch (error) {
      _reportAuthException(operation: 'password_update', error: error);
      throw AuthFailure(
        code: error.code ?? 'password_update_error',
        message: _arabicPasswordUpdateMessage(error),
      );
    } catch (_) {
      throw const AuthFailure(
        code: 'network_error',
        message: 'تعذّر تحديث كلمة المرور. تحقق من الإنترنت وحاول مجددًا',
      );
    }
  }

  @override
  Future<void> signOut() => _client.auth.signOut();

  Future<AuthProfile> _fetchProfile(String userId) async {
    final Map<String, dynamic>? data = await _client
        .rpc('get_my_access_profile')
        .maybeSingle();

    if (data == null) {
      throw const AuthFailure(
        code: 'profile_missing',
        message: 'الحساب موجود لكن ملف المستخدم غير مكتمل. تواصل مع الإدارة',
      );
    }

    final role = AccountRole.fromDatabase(data['role'] as String?);
    final primaryRole = AccountRole.fromDatabase(
      data['primary_role'] as String?,
    );
    if (role == null || primaryRole == null) {
      throw const AuthFailure(
        code: 'unsupported_role',
        message: 'هذا التطبيق مخصّص لحسابات الطلاب فقط',
      );
    }

    return AuthProfile(
      id: data['id'] as String,
      fullName: (data['full_name'] as String?)?.trim() ?? '',
      email: (data['email'] as String?)?.trim() ?? '',
      phone: (data['phone'] as String?)?.trim() ?? '',
      role: role,
      primaryRole: primaryRole,
      isActive: data['is_active'] as bool? ?? true,
    );
  }

  Future<void> _safeSignOut() async {
    try {
      await _client.auth.signOut();
    } catch (_) {
      // Local session cleanup failures must not hide the original auth error.
    }
  }

  String _normalizePhone(String value) {
    final compact = value.replaceAll(RegExp(r'[\s()-]'), '');
    if (compact.startsWith('+')) return compact;
    if (compact.startsWith('9665') && compact.length == 12) {
      return '+$compact';
    }
    if (compact.startsWith('20') && compact.length == 12) {
      return '+$compact';
    }
    if (compact.startsWith('05') && compact.length == 10) {
      return '+966${compact.substring(1)}';
    }
    if (compact.startsWith('01') && compact.length == 11) {
      return '+20${compact.substring(1)}';
    }
    return compact;
  }

  String _arabicAuthMessage(AuthException error) {
    switch (error.code) {
      case 'invalid_credentials':
        return 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
      case 'email_not_confirmed':
        return 'تعذّر فتح الحساب. تواصل مع دعم المنصة';
      case 'phone_not_confirmed':
        return 'رقم الجوال غير مؤكّد بعد';
      case 'user_banned':
        return 'هذا الحساب موقوف. تواصل مع إدارة المنصة';
      case 'over_request_rate_limit':
      case 'request_timeout':
        return 'هناك محاولات كثيرة أو بطء في الاتصال. انتظر قليلًا ثم حاول';
      case 'email_provider_disabled':
      case 'phone_provider_disabled':
        return 'طريقة تسجيل الدخول هذه غير مفعّلة حاليًا';
      default:
        return 'تعذّر تسجيل الدخول. تحقق من البيانات والاتصال ثم حاول مجددًا';
    }
  }

  String _arabicSignUpMessage(AuthException error) {
    switch (error.code) {
      case 'user_already_exists':
        return 'البريد الإلكتروني مسجّل مسبقًا';
      case 'email_address_invalid':
        return 'أدخل بريدًا إلكترونيًا صحيحًا';
      case 'weak_password':
        return 'كلمة المرور ضعيفة. استخدم 8 أحرف على الأقل';
      case 'email_provider_disabled':
      case 'signup_disabled':
        return 'إنشاء الحسابات غير متاح حاليًا';
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return 'تمت محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا';
      default:
        return 'تعذّر إنشاء الحساب. تحقق من البيانات وحاول مجددًا';
    }
  }

  String _arabicRecoveryMessage(AuthException error) {
    switch (error.code) {
      case 'email_address_invalid':
        return 'أدخل بريدًا إلكترونيًا صحيحًا';
      case 'over_email_send_rate_limit':
      case 'over_request_rate_limit':
        return 'تم إرسال طلبات كثيرة. انتظر قليلًا ثم حاول مجددًا';
      case 'email_provider_disabled':
        return 'استعادة كلمة المرور عبر البريد غير متاحة حاليًا';
      default:
        return 'تعذّر إرسال رابط الاستعادة. حاول مجددًا';
    }
  }

  String _arabicPasswordUpdateMessage(AuthException error) {
    switch (error.code) {
      case 'same_password':
        return 'اختر كلمة مرور مختلفة عن كلمة المرور الحالية';
      case 'weak_password':
        return 'كلمة المرور ضعيفة. استخدم 8 أحرف على الأقل';
      case 'session_not_found':
      case 'bad_jwt':
        return 'انتهت صلاحية رابط الاستعادة. اطلب رابطًا جديدًا';
      default:
        return 'تعذّر تحديث كلمة المرور. اطلب رابطًا جديدًا وحاول مجددًا';
    }
  }

  void _reportAuthException({
    required String operation,
    required AuthException error,
  }) {
    if (error is AuthRetryableFetchException) return;
    if (_isExpectedUserAuthError(error.code)) return;

    final lowerMsg = error.message.toLowerCase();
    final isInvalidApiKey =
        lowerMsg.contains('invalid api key') ||
        lowerMsg.contains('unregistered api key');
    final diagnosticCode = isInvalidApiKey
        ? 'invalid_api_key'
        : (error.code?.isNotEmpty == true
              ? error.code!
              : 'auth_gateway_rejection');

    _emitDiagnostic(
      AuthDiagnosticEvent(
        operation: operation,
        errorType: error.runtimeType.toString(),
        errorCode: ErrorMonitoring.sanitizeDiagnosticText(diagnosticCode),
        statusCode: error.statusCode,
        reason: isInvalidApiKey
            ? 'Invalid API key rejection'
            : 'Unexpected authentication service failure',
      ),
    );
  }

  void _reportPostgrestException({
    required String operation,
    required PostgrestException error,
  }) {
    final lowerMsg = error.message.toLowerCase();
    final diagnosticCode = lowerMsg.contains('invalid api key')
        ? 'invalid_api_key'
        : (error.code?.isNotEmpty == true ? error.code! : 'postgrest_error');

    _emitDiagnostic(
      AuthDiagnosticEvent(
        operation: operation,
        errorType: 'PostgrestException',
        errorCode: ErrorMonitoring.sanitizeDiagnosticText(diagnosticCode),
        statusCode: error.code,
        reason: 'Access profile request failed',
      ),
    );
  }

  void _emitDiagnostic(AuthDiagnosticEvent event) {
    try {
      _onDiagnostic(event);
    } catch (_) {
      // Reporting must preserve the original authentication failure.
    }
  }

  bool _isExpectedUserAuthError(String? code) {
    if (code == null || code.isEmpty) return false;
    switch (code) {
      case 'invalid_credentials':
      case 'email_not_confirmed':
      case 'phone_not_confirmed':
      case 'user_banned':
      case 'user_already_exists':
      case 'email_address_invalid':
      case 'weak_password':
      case 'same_password':
      case 'session_not_found':
      case 'bad_jwt':
      case 'refresh_token_not_found':
      case 'refresh_token_already_used':
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
      case 'request_timeout':
      case 'validation_failed':
        return true;
      default:
        return false;
    }
  }
}
