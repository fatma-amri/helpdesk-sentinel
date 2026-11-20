import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { pool } from '../lib/db.js'
import { logger } from '../lib/logger.js'

const sql = await readFile(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8')
await pool.query(sql)
logger.info('migration_done')
await pool.end()
