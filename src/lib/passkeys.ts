// الدخول بالبصمة على المنصة (Passkeys / WebAuthn).
// الجهاز بيحتفظ بالمفتاح الخاص، والمنصة بتتحقق منه — من غير كلمة مرور.

export function isPasskeySupported() {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof window.PublicKeyCredential !== 'undefined'
    && typeof navigator !== 'undefined'
    && typeof navigator.credentials?.create === 'function'
    && typeof navigator.credentials?.get === 'function'
}

export const PASSKEY_SETUP_HINT = 'أول مرة تستخدم البصمة ؟ ادخل بكلمة المرور، ثم فعّلها من الملف الشخصي.'

const PASSKEY_ERRORS: Record<string, string> = {
  passkey_disabled: 'الدخول بالبصمة غير مفعّل حاليًا',
  too_many_passkeys: 'وصلت للحد الأقصى من البصمات المسجّلة على حسابك',
  webauthn_credential_exists: 'هذا الجهاز مسجّل بالفعل على حسابك',
  webauthn_credential_not_found: PASSKEY_SETUP_HINT,
  webauthn_challenge_not_found: 'انتهت صلاحية المحاولة. جرّب مرة أخرى',
  webauthn_challenge_expired: 'انتهت صلاحية المحاولة. جرّب مرة أخرى',
  webauthn_verification_failed: 'تعذّر التحقق من البصمة. جرّب مرة أخرى',
  email_not_confirmed: 'أكّد بريدك الإلكتروني أولًا',
  user_banned: 'هذا الحساب موقوف',
  ERROR_INVALID_DOMAIN: 'افتح المنصة في Safari أو Chrome ثم جرّب البصمة',
  ERROR_INVALID_RP_ID: 'افتح المنصة في Safari أو Chrome ثم جرّب البصمة',
}

export function passkeyErrorMessage(error: unknown, fallback: string, onNotAllowed = fallback) {
  const { name, code, cause } = (error ?? {}) as { name?: string; code?: string; cause?: { name?: string } }
  const browserError = cause?.name ?? name
  if (browserError === 'AbortError' || code === 'ERROR_CEREMONY_ABORTED') return ''
  if (code && PASSKEY_ERRORS[code]) return PASSKEY_ERRORS[code]
  // Browsers also use NotAllowedError when no matching passkey is available.
  if (browserError === 'NotAllowedError') return onNotAllowed
  return fallback
}
