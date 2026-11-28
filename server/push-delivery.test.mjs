import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
  buildApnsRequestBody,
  buildFcmRequestBody,
  createApnsJwt,
  createGoogleOAuthJwt,
  dispatchPushNotifications,
  isApnsTokenInvalid,
  isFcmTokenInvalid,
  normalizePemKey,
  parseFirebaseServiceAccount,
  readPushProviderConfig,
} from './push-delivery.ts'

function generateEcPrivateKeyPem() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  return {
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey,
  }
}

function generateRsaPrivateKeyPem() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  return {
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey,
  }
}

test('normalizePemKey supports escaped newlines and base64-encoded PEM', () => {
  const { privateKeyPem } = generateEcPrivateKeyPem()
  const escaped = privateKeyPem.replace(/\n/g, '\\n')
  assert.equal(normalizePemKey(escaped), privateKeyPem.trim())

  const base64 = Buffer.from(privateKeyPem, 'utf8').toString('base64')
  assert.equal(normalizePemKey(base64), privateKeyPem.trim())

  assert.equal(normalizePemKey('not-a-key'), null)
  assert.equal(normalizePemKey(''), null)
})

test('createApnsJwt produces a valid ES256 IEEE-P1363 JWT verifiable with the EC public key', () => {
  const { privateKeyPem, publicKey } = generateEcPrivateKeyPem()
  const jwt = createApnsJwt({
    keyId: 'ABC1234567',
    teamId: 'ZJ9N48228T',
    bundleId: 'com.alimaghrabi.qudrat.ios',
    privateKeyPem,
    sandbox: false,
  }, 1795890000)

  const parts = jwt.split('.')
  assert.equal(parts.length, 3)

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  const signature = Buffer.from(parts[2], 'base64url')

  assert.deepEqual(header, { alg: 'ES256', kid: 'ABC1234567' })
  assert.deepEqual(payload, { iss: 'ZJ9N48228T', iat: 1795890000 })
  assert.equal(signature.length, 64)

  const verified = crypto.verify(
    'sha256',
    Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8'),
    { key: publicKey, dsaEncoding: 'ieee-p1363' },
    signature,
  )
  assert.equal(verified, true)
})

test('createGoogleOAuthJwt produces a verifiable RS256 assertion for FCM scope', () => {
  const { privateKeyPem, publicKey } = generateRsaPrivateKeyPem()
  const config = parseFirebaseServiceAccount(JSON.stringify({
    project_id: 'qudrat-maghrabi',
    client_email: 'push@qudrat-maghrabi.iam.gserviceaccount.com',
    private_key: privateKeyPem,
  }))
  assert.ok(config)

  const jwt = createGoogleOAuthJwt(config, 1795890000)
  const [h, p, s] = jwt.split('.')
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'))
  assert.equal(payload.iss, 'push@qudrat-maghrabi.iam.gserviceaccount.com')
  assert.equal(payload.scope, 'https://www.googleapis.com/auth/firebase.messaging')
  assert.equal(payload.exp, 1795893600)

  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${h}.${p}`, 'utf8'),
    publicKey,
    Buffer.from(s, 'base64url'),
  )
  assert.equal(verified, true)
})

test('readPushProviderConfig detects partial configuration cleanly', () => {
  const { privateKeyPem } = generateEcPrivateKeyPem()
  const iosOnly = readPushProviderConfig({
    APPLE_APNS_KEY_ID: 'KEY1234567',
    APPLE_APNS_PRIVATE_KEY: privateKeyPem,
  })
  assert.ok(iosOnly.apns)
  assert.equal(iosOnly.apns.teamId, 'ZJ9N48228T')
  assert.equal(iosOnly.apns.bundleId, 'com.alimaghrabi.qudrat.ios')
  assert.equal(iosOnly.fcm, null)

  const empty = readPushProviderConfig({})
  assert.equal(empty.apns, null)
  assert.equal(empty.fcm, null)
})

test('dispatchPushNotifications sends to configured platforms, skips unconfigured, and prunes dead tokens', async () => {
  const { privateKeyPem } = generateEcPrivateKeyPem()
  const config = readPushProviderConfig({
    APPLE_APNS_KEY_ID: 'KEY1234567',
    APPLE_APNS_PRIVATE_KEY: privateKeyPem,
  })

  const pruned = []
  const summary = await dispatchPushNotifications(
    config,
    [
      { id: 't1', user_id: 'u1', platform: 'ios', token: 'a'.repeat(64) },
      { id: 't2', user_id: 'u2', platform: 'ios', token: 'b'.repeat(64) },
      { id: 't3', user_id: 'u3', platform: 'android', token: 'c'.repeat(64) },
    ],
    { title: 'قسم جديد نزل', body: 'القسم الخامس متاح الآن في الأقسام الذهبية' },
    {
      async sendIos(_cfg, devices) {
        assert.equal(devices.length, 2)
        return [
          { tokenId: 't1', platform: 'ios', ok: true },
          { tokenId: 't2', platform: 'ios', ok: false, invalidToken: true, error: 'Unregistered' },
        ]
      },
      async pruneInvalidTokenIds(ids) {
        pruned.push(...ids)
      },
    },
  )

  assert.equal(summary.configured, true)
  assert.equal(summary.iosConfigured, true)
  assert.equal(summary.androidConfigured, false)
  assert.equal(summary.targetedDevices, 3)
  assert.equal(summary.sent, 1)
  assert.equal(summary.failed, 1)
  assert.equal(summary.skippedUnconfigured, 1)
  assert.equal(summary.prunedTokens, 1)
  assert.deepEqual(pruned, ['t2'])
})

test('payload builders and invalid-token detectors handle edge cases', () => {
  const apns = JSON.parse(buildApnsRequestBody({ title: 'اختبار جديد', body: 'افتح الأقسام الذهبية', type: 'info' }))
  assert.equal(apns.aps.alert.title, 'اختبار جديد')
  assert.equal(apns.aps.sound, 'default')
  assert.equal(apns.aps.badge, 1)

  const fcm = JSON.parse(buildFcmRequestBody('tok123', { title: 'اختبار جديد', body: 'افتح الأقسام الذهبية' }))
  assert.equal(fcm.message.token, 'tok123')
  assert.equal(fcm.message.android.notification.channel_id, 'qudrat_general')

  assert.equal(isApnsTokenInvalid(410, 'Unregistered'), true)
  assert.equal(isApnsTokenInvalid(400, 'BadDeviceToken'), true)
  assert.equal(isApnsTokenInvalid(500, 'InternalServerError'), false)

  assert.equal(isFcmTokenInvalid(404, 'UNREGISTERED'), true)
  assert.equal(isFcmTokenInvalid(503, 'UNAVAILABLE'), false)
})
