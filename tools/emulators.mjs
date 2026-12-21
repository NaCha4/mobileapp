import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve, delimiter, dirname } from 'node:path'

export async function withEmulators(command, backend) {
  const cli = ['.tools/firebase/', ''].map(prefix =>
    prefix + 'node_modules/firebase-tools/lib/bin/firebase.js').find(existsSync)
  if (!cli) throw Error('Firebase CLI가 필요합니다. npm install --prefix .tools/firebase firebase-tools@15')
  const env = { ...process.env, BACKEND:backend, MODE:'demo', CI:'true',
    XDG_CONFIG_HOME:resolve('.tools/emulator-config'),
    FIREBASE_CLI_DISABLE_UPDATE_CHECK:'true', FIREBASE_EMULATORS_PATH:resolve('.tools/emulators') }
  const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH') || 'PATH'
  env[pathKey] = [dirname(process.execPath), existsSync('.tools/java/bin') && resolve('.tools/java/bin'),
    env[pathKey]].filter(Boolean).join(delimiter)
  const child = spawn(process.execPath,[cli,'emulators:exec','--project','demo-erica-share',
    '--only','auth,firestore',command], { env, stdio:'inherit' })
  const [code] = await once(child,'exit')
  process.exitCode = code ?? 1
}

if (import.meta.main) {
  // Start each suite with fresh demo data. Member listings must not change the NPC catalog.
  for (const suite of ['node --test tests.mjs && node ui-test.cjs && node web-test.cjs',
    'node account-test.cjs', 'node npc-test.mjs', 'node local-test.mjs']) {
    await withEmulators(suite, 'emulator')
    if (process.exitCode) break
  }
}
