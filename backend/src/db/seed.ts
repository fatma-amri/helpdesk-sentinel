// Données de démonstration. Le mot de passe des comptes de démo vient de SEED_PASSWORD (jamais écrit dans le code).
// Usage : SEED_PASSWORD='...' npm run db:seed   (efface puis recrée les données)
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { pool } from '../lib/db.js'
import { logger } from '../lib/logger.js'
import { strongPassword } from '../lib/validation.js'

const seedPassword = process.env.SEED_PASSWORD
if (!seedPassword || !strongPassword.safeParse(seedPassword).success) {
  console.error('SEED_PASSWORD manquant ou trop faible (12 caractères, majuscule, minuscule, chiffre, caractère spécial).')
  process.exit(1)
}

const hash = await bcrypt.hash(seedPassword, 12)
// Le compte piège reçoit un mot de passe aléatoire : il ne doit jamais servir.
const trapHash = await bcrypt.hash(randomBytes(24).toString('base64url'), 12)

const users = [
  // id, nom, e-mail, téléphone, rôle, mfa, piège
  [1, 'Hamdi Chouchen', 'hamdi.chouchen@sentinel.local', null, 'admin', true, false],
  [2, 'Sami Ben Salah', 'sami.bensalah@sentinel.local', null, 'agent', true, false],
  [3, 'Omar Allagui', 'omar.allagui@sentinel.local', null, 'agent', true, false],
  [12, 'Fatma Amri', 'fatma.amri@exemple.tn', '+216 20 555 017', 'client', false, false],
  [14, 'M. Trabelsi', 'm.trabelsi@exemple.tn', '+216 20 555 042', 'client', false, false],
  [15, 'N. Karoui', 'n.karoui@exemple.tn', '+216 20 555 063', 'client', false, false],
  [16, 'A. Chaabane', 'a.chaabane@exemple.tn', '+216 20 555 081', 'client', false, false],
  [17, 'L. Hamdi', 'l.hamdi@exemple.tn', '+216 20 555 094', 'client', false, false],
  [99, 'admin.backup', 'admin.backup@sentinel.local', null, 'admin', false, true],
] as const

// id, titre, statut, priorité, catégorie, données perso, client, assigné, créé il y a (min), SLA restant (min)
const tickets = [
  [1031, 'Changement d’adresse e-mail du compte', 'resolu', 'basse', 'Compte', true, 12, 2, 22000, 0],
  [1042, 'Double prélèvement sur l’abonnement', 'resolu', 'haute', 'Facturation', true, 12, 3, 9000, 0],
  [1043, 'Export de mes données personnelles', 'en_attente', 'basse', 'Compte', true, 17, 3, 595, 365],
  [1046, 'Erreur 500 lors de l’ajout d’une pièce jointe', 'en_cours', 'moyenne', 'Technique', false, 16, 3, 140, 100],
  [1048, 'Lien suspect reçu par e-mail au nom du support', 'en_attente', 'haute', 'Sécurité', false, 12, 1, 189, 51],
  [1050, 'Connexion refusée après changement de mot de passe', 'en_cours', 'haute', 'Compte', true, 14, 3, 144, -24],
  [1051, 'Impossible de télécharger ma facture d’octobre', 'en_cours', 'moyenne', 'Facturation', true, 12, 3, 48, 192],
  [1053, 'Paiement débité deux fois', 'nouveau', 'haute', 'Facturation', true, 15, null, 65, -5],
] as const

// ticket, auteur, il y a (min), interne, texte
const messages = [
  [1051, 12, 46, false, 'Bonjour, le bouton « Télécharger » de ma facture d’octobre ne fait rien. J’ai joint une capture.'],
  [1051, 3, 24, false, 'Merci Fatma. Je régénère la facture de votre côté ; vous la recevrez ici d’ici quelques minutes.'],
  [1050, 14, 30, false, 'J’ai changé mon mot de passe ce matin et depuis la connexion est refusée, même avec le nouveau.'],
  [1050, 2, 14, true, 'Compte bloqué après 5 essais (rate-limit). Le client ne voit pas cette note.'],
  [1053, 15, 65, false, 'Mon paiement de novembre apparaît deux fois sur mon relevé bancaire.'],
  [1048, 12, 189, false, 'J’ai reçu un e-mail « Sentinel Support » qui me demande mon mot de passe. Est-ce vous ?'],
  [1048, 1, 150, false, 'Non, nous ne demandons jamais votre mot de passe. Pouvez-vous nous transférer cet e-mail en pièce jointe ?'],
  [1046, 16, 140, false, 'Quand j’ajoute mon PDF de 12 Mo au ticket, la page affiche « Erreur 500 ».'],
  [1043, 17, 595, false, 'Je souhaite recevoir une copie de toutes mes données personnelles.'],
  [1042, 12, 9000, false, 'Mon abonnement a été prélevé deux fois ce mois-ci.'],
  [1042, 3, 8800, false, 'Le second prélèvement a été remboursé. Il apparaîtra sous 3 jours ouvrés.'],
  [1031, 12, 22000, false, 'Je voudrais changer l’adresse e-mail de mon compte.'],
] as const

const db = await pool.connect()
try {
  await db.query('BEGIN')
  // Le journal d'audit est protégé contre DELETE : on le vide avec TRUNCATE (réservé au propriétaire de la base).
  await db.query('TRUNCATE audit_log, security_events, incidents, attachments, messages, tickets, users RESTART IDENTITY CASCADE')
  for (const [id, name, email, phone, role, mfa, trap] of users) {
    await db.query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, mfa, is_honeytoken, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8 THEN NULL ELSE now() - make_interval(mins => $1 * 7) END)`,
      [id, name, email, phone, trap ? trapHash : hash, role, mfa, trap],
    )
  }
  await db.query(`UPDATE users SET status = 'bloqué' WHERE is_honeytoken`)
  for (const [id, title, status, prio, cat, pii, client, assignee, ago, left] of tickets) {
    await db.query(
      `INSERT INTO tickets (id, title, status, priority, category, contains_personal_data, client_id, assignee_id,
         created_at, updated_at, sla_due_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
         now() - make_interval(mins => $9), now() - make_interval(mins => LEAST($9, 30)),
         now() + make_interval(mins => $10),
         CASE WHEN $3 = 'resolu' THEN now() - make_interval(mins => $9 - 300) END)`,
      [id, title, status, prio, cat, pii, client, assignee, ago, status === 'resolu' ? -(ago - 120) : left],
    )
  }
  for (const [ticket, author, ago, internal, body] of messages) {
    const m = await db.query<{ id: number }>(
      `INSERT INTO messages (ticket_id, author_id, body, internal, created_at) VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5)) RETURNING id`,
      [ticket, author, body, internal, ago],
    )
    if (ticket === 1051 && author === 12) {
      await db.query(
        `INSERT INTO attachments (message_id, original_name, stored_name, mime, size_bytes, verified) VALUES ($1, 'capture-facture.png', 'seed-capture-facture.png', 'image/png', 245760, TRUE)`,
        [m.rows[0].id],
      )
    }
  }
  await db.query(`SELECT setval('users_id_seq', 100), setval('tickets_id_seq', 1056)`)
  await db.query('COMMIT')
  logger.info({ users: users.length, tickets: tickets.length }, 'seed_done')
} catch (err) {
  await db.query('ROLLBACK')
  throw err
} finally {
  db.release()
  await pool.end()
}
