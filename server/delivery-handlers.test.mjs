import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { dispatchPushNotifications } from './push-delivery.ts'

// Exercise the actual handlers without reading deployment settings or sending anything.
function handler(path, modules) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const exports = {}
  runInNewContext(outputText, {
    exports, process: { env: {} }, console: { warn() {}, error() {} },
    require(name) {
      assert.ok(Object.hasOwn(modules, name), name)
      return modules[name]
    },
  })
  return exports
}

const response = { status: code => ({ json: body => ({ code, ...body }) }) }

test('recovery passes devices to both providers and prunes only rejected device IDs', async () => {
  const removed = []
  const delivered = []
  const devices = [{ id: 'i', platform: 'ios' }, { id: 'a', platform: 'android' }]
  const admin = {
    from(table) {
      assert.equal(table, 'device_push_tokens')
      return {
        select: () => ({ eq: async () => ({ data: devices }) }),
        delete: () => ({ in: async (field, ids) => {
          assert.equal(field, 'id')
          removed.push(...ids)
        } }),
      }
    },
  }
  const send = async (config, rows, payload) => {
    assert.equal(payload.title, 'reminder')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].platform, config.platform)
    delivered.push(config.platform)
    return [{ tokenId: rows[0].id, ok: rows[0].id === 'i', invalidToken: rows[0].id === 'a' }]
  }
  const { handleStudentRecoveryReminder } = handler('./student-recovery-handler.ts', {
    './paymob.js': { getSupabaseAdmin: () => admin },
    './push-delivery.js': {
      readPushProviderConfig: () => ({ apns: { platform: 'ios' }, fcm: { platform: 'android' } }),
      dispatchPushNotifications: (config, tokens, payload, deps) =>
        dispatchPushNotifications(config, tokens, payload, { ...deps, sendIos: send, sendAndroid: send }),
    },
    './student-recovery.js': {
      processStudentRecoveryReminder: async (_, deps) => ({
        status: 200, body: await deps.sendPush({ student_id: 'test' }, { title: 'reminder', body: 'test' }),
      }),
    },
  })
  const result = await handleStudentRecoveryReminder({ method: 'POST', body: {} }, response)
  assert.deepEqual(result, { code: 200, sent: 1, failed: 1 })
  assert.deepEqual(delivered.sort(), ['android', 'ios'])
  assert.deepEqual(removed, ['a'])
})

test('a late Paymob decline keeps a paid attempt paid and missing integration is rejected', async () => {
  const query = {
    select: () => query, eq: () => query,
    maybeSingle: async () => ({ data: { status: 'paid', currency: 'SAR', amount_minor: 900 } }),
  }
  const webhook = handler('../api/paymob/webhook.ts', {
    '../../server/paymob.js': {
      getSupabaseAdmin: () => ({ from: () => query }),
      getPaymobConfig: () => ({ integrationIds: [1] }),
      parseBody: x => x, asString: x => String(x ?? ''), asBoolean: x => x === true,
      getTransactionIntegrationId: x => x.integration_id, extractAttemptId: () => 'test',
      getQueryValue: () => 'fixture', verifyTransactionHmac: () => true,
    },
  }).default
  const call = integration_id => webhook({
    method: 'POST',
    body: { obj: { id: 't', currency: 'SAR', amount_cents: 900, integration_id, success: false } },
  }, response)
  assert.deepEqual(await call(1), { code: 200, received: true, status: 'paid' })
  assert.deepEqual(await call(null), { code: 409, error: 'PAYMENT_DATA_MISMATCH' })
})
