import pg from 'pg'
import { config } from '../config.js'

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 })

/**
 * Toutes les requêtes passent par ici, avec des paramètres ($1, $2…).
 * Ne jamais construire une requête par concaténation de chaînes.
 */
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  return pool.query<T>(text, params)
}

export async function one<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const r = await pool.query<T>(text, params)
  return r.rows[0] ?? null
}
