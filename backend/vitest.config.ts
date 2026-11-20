import { readFileSync, existsSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

// Charge .env.test (base de test locale). En CI, les variables viennent du pipeline.
const env: Record<string, string> = {}
if (existsSync('.env.test')) {
  for (const line of readFileSync('.env.test', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/)
    if (m) env[m[1]] = m[2]
  }
}

Object.assign(process.env, env)

export default defineConfig({
  test: {
    env,
    globalSetup: './test/global-setup.ts',
    fileParallelism: false,
    testTimeout: 20_000,
  },
})
