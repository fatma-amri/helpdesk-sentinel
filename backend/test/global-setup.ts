import { execSync } from 'node:child_process'

// Recrée le schéma et les données de démo avant la suite de tests.
export default function setup() {
  const env = { ...process.env }
  execSync('npx tsx src/db/migrate.ts && npx tsx src/db/seed.ts', { stdio: 'inherit', env })
}
