import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const compiled = ts.transpileModule(
  await readFile('server/student-recovery.ts', 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
).outputText

const {
  buildStudentRecoveryEmail,
  buildStudentRecoveryNotification,
  processStudentRecoveryReminder,
  sanitizeResumeUrl,
} = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const token = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const baseAbandoned = {
  id,
  event_key: 'abandoned_checkout:student1:2026121501',
  reminder_kind: 'abandoned_checkout',
  student_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  student_name: 'أحمد الطالب',
  student_email: 'student@example.test',
  course_id: '2f752859-5987-40f8-8e1d-6ae6763dae7c',
  plan_code: 'combo_6m',
  plan_name: 'الباكدج الشامل',
  price_sar: 199,
  subject: 'quantitative',
  resume_url: 'https://www.qudratmaghrabi.com/checkout?plan=combo_6m',
  status: 'pending',
  attempts: 0,
  is_test: false,
}

function makeFixture(options = {}) {
  const row = { ...baseAbandoned, ...(options.row || {}) }
  const calls = []
  const deps = {
    async find(i, t) {
      calls.push('find')
      return i === id && t === token ? { ...row } : null
    },
    async claim() {
      calls.push('claim')
      if (options.locked || row.status === 'processing') return null
      row.status = 'processing'
      return { ...row }
    },
    async isAlreadySubscribed() {
      calls.push('check_subscribed')
      return Boolean(options.alreadySubscribed)
    },
    async markCancelled() {
      calls.push('cancelled')
      row.status = 'cancelled'
    },
    async markSent(_id, summary) {
      calls.push(['sent', summary])
      row.status = 'sent'
    },
    async markFailed(_id, reason) {
      calls.push(['retry', reason])
      row.status = 'pending'
    },
    async createInApp() {
      calls.push('in_app')
      if (options.inAppFails) throw new Error('db error')
      return true
    },
    async sendPush() {
      calls.push('push')
      if (options.pushFails) throw new Error('push error')
      return { sent: options.pushSent ?? 1, failed: 0 }
    },
    async sendEmail() {
      calls.push('email')
      if (options.emailThrows) throw new Error('network')
      if (options.emailFails) return { ok: false, error: 'RESEND_HTTP_500' }
      if (options.emailSkipped) return { ok: false, skipped: true }
      return { ok: true, providerId: 're_test_123' }
    },
  }
  return { row, calls, deps }
}

test('rejects invalid or missing reminder_id / token without touching dependencies', async () => {
  for (const body of [null, {}, { reminder_id: 'bad', token }, { reminder_id: id, token: 'bad' }]) {
    const f = makeFixture()
    const res = await processStudentRecoveryReminder(body, f.deps)
    assert.equal(res.status, 401)
    assert.deepEqual(f.calls, [])
  }
})

test('rejects mismatched token after find', async () => {
  const f = makeFixture()
  const res = await processStudentRecoveryReminder(
    { reminder_id: id, token: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
    f.deps,
  )
  assert.equal(res.status, 401)
  assert.deepEqual(f.calls, ['find'])
})

test('auto-cancels without sending anything when student already subscribed', async () => {
  const f = makeFixture({ alreadySubscribed: true })
  const res = await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  assert.deepEqual(res, { status: 200, body: { state: 'cancelled', reason: 'already_subscribed' } })
  assert.equal(f.row.status, 'cancelled')
  assert.equal(f.calls.includes('email'), false)
  assert.equal(f.calls.includes('push'), false)
  assert.equal(f.calls.includes('in_app'), false)
})

test('dispatches in-app + mobile push + email on abandoned checkout', async () => {
  const f = makeFixture({ pushSent: 2 })
  const res = await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  assert.deepEqual(res, {
    status: 200,
    body: { state: 'sent', emailSent: true, pushSentCount: 2, inAppSent: true },
  })
  assert.equal(f.row.status, 'sent')
})

test('does not send twice if replayed after sent or cancelled', async () => {
  const f = makeFixture()
  await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  const replay = await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  assert.deepEqual(replay, { status: 200, body: { state: 'sent', duplicate: true } })
  assert.equal(f.calls.filter((c) => c === 'email').length, 1)
})

test('retries when email fails and no push device was reached', async () => {
  const f = makeFixture({ emailFails: true, pushSent: 0 })
  const res = await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  assert.equal(res.status, 502)
  assert.equal(res.body.state, 'retry_pending')
  assert.equal(f.row.status, 'pending')
})

test('succeeds if push delivered even when email fails transiently', async () => {
  const f = makeFixture({ emailFails: true, pushSent: 1 })
  const res = await processStudentRecoveryReminder({ reminder_id: id, token }, f.deps)
  assert.equal(res.status, 200)
  assert.equal(res.body.state, 'sent')
  assert.equal(res.body.pushSentCount, 1)
})

test('sanitizes external/malicious resume URLs back to platform pricing', () => {
  assert.equal(
    sanitizeResumeUrl('https://evil.example/phish'),
    'https://www.qudratmaghrabi.com/#qm-prices',
  )
  assert.equal(
    sanitizeResumeUrl('javascript:alert(1)'),
    'https://www.qudratmaghrabi.com/#qm-prices',
  )
  assert.equal(
    sanitizeResumeUrl('https://www.qudratmaghrabi.com/checkout?plan=combo_6m'),
    'https://www.qudratmaghrabi.com/checkout?plan=combo_6m',
  )
})

test('escapes XSS payloads in student name and plan name for HTML emails', () => {
  const email = buildStudentRecoveryEmail({
    ...baseAbandoned,
    student_name: '<script>alert(1)</script>',
    plan_name: '<img src=x onerror=alert(1)>',
  })
  assert.equal(email.html.includes('<script>'), false)
  assert.equal(email.html.includes('<img src=x'), false)
  assert.ok(email.html.includes('&lt;script&gt;'))
})

test('builds distinct messaging for signup_no_purchase vs abandoned_checkout', () => {
  const abandonedNotif = buildStudentRecoveryNotification(baseAbandoned)
  assert.equal(abandonedNotif.type, 'payment')
  assert.match(abandonedNotif.title, /الباكدج الشامل/)

  const signupRow = {
    ...baseAbandoned,
    reminder_kind: 'signup_no_purchase',
    plan_name: 'قدرات المغربي',
    price_sar: null,
    resume_url: 'https://www.qudratmaghrabi.com/#qm-prices',
  }
  const signupNotif = buildStudentRecoveryNotification(signupRow)
  assert.equal(signupNotif.type, 'info')
  assert.match(signupNotif.body, /6 حصص مجانية/)

  const signupEmail = buildStudentRecoveryEmail(signupRow)
  assert.match(signupEmail.html, /6 حصص مجانية/)
  assert.match(signupEmail.html, /#qm-prices/)
})
