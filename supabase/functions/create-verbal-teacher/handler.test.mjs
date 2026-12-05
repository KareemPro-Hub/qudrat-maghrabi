import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('./handler.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const { createVerbalTeacherHandler } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))

const fixture = { email: ' Teacher@example.invalid ', full_name: ' مدرس تجريبي ', phone: '+1 (202) 555-0100', password: 'SyntheticPassword42!' }
function request(body = fixture, authorized = true) {
  return new Request('https://example.invalid/create-verbal-teacher', {
    method: 'POST',
    headers: authorized ? { Authorization: 'Bearer synthetic-session' } : {},
    body: JSON.stringify(body),
  })
}

test('active admin creates an account directly and receives no credential or invite link', async () => {
  const handler = createVerbalTeacherHandler({
    canCreateTeacher: async () => 'admin',
    createTeacher: async (account) => {
      assert.deepEqual(account, {
        email: 'teacher@example.invalid', fullName: 'مدرس تجريبي',
        phone: '+12025550100', password: fixture.password,
      })
      return 'created'
    },
  })
  const res = await handler(request())
  assert.equal(res.status, 201)
  assert.deepEqual(await res.json(), { success: true })
})

test('missing session, insufficient role and invalid passwords cannot create accounts', async () => {
  let role = 'forbidden'
  const handler = createVerbalTeacherHandler({
    canCreateTeacher: async () => role,
    createTeacher: async () => assert.fail('Unexpected account creation'),
  })
  assert.equal((await handler(request(fixture, false))).status, 401)
  assert.equal((await handler(request())).status, 403)
  role = 'admin'
  assert.equal((await handler(request({ ...fixture, password: '' }))).status, 400)
})
