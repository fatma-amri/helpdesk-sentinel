// Tests de sécurité de la version v2-secured.
// Chaque bloc correspond à une faille de la liste (n°1 à n°12) : sur v1-vulnerable, ces tests doivent ÉCHOUER.
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { pool, query } from '../src/lib/db.js'
import { clearBans } from '../src/lib/security.js'

const app = createApp()
const PASSWORD = process.env.SEED_PASSWORD!
const H = { 'X-Requested-With': 'sentinel' }

async function loginAs(email: string, password = PASSWORD) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').set(H).send({ email, password })
  expect(res.status, `connexion de ${email}`).toBe(200)
  return agent
}

const client = () => loginAs('fatma.amri@exemple.tn')
const agentOmar = () => loginAs('omar.allagui@sentinel.local')
const admin = () => loginAs('hamdi.chouchen@sentinel.local')

async function lastEvent(type: string) {
  const r = await query<{ type: string }>('SELECT type FROM security_events WHERE type = $1 ORDER BY id DESC LIMIT 1', [type])
  return r.rows[0]?.type
}

beforeEach(() => clearBans())
afterAll(() => pool.end())

describe('Authentification et session', () => {
  it('pose un cookie httpOnly, SameSite=Strict, et ne renvoie jamais le haché', async () => {
    const res = await request(app).post('/api/auth/login').set(H).send({ email: 'fatma.amri@exemple.tn', password: PASSWORD })
    expect(res.status).toBe(200)
    const cookie = String(res.headers['set-cookie'])
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i)
    expect(res.body.user.role).toBe('client')
  })

  it('n°9 force brute : compte bloqué après 5 essais, avec compteur', async () => {
    const email = 'n.karoui@exemple.tn'
    const lefts: number[] = []
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post('/api/auth/login').set(H).send({ email, password: 'mauvais' })
      expect(r.status).toBe(401)
      lefts.push(r.body.attemptsLeft)
    }
    expect(lefts).toEqual([4, 3, 2, 1, 0])
    const locked = await request(app).post('/api/auth/login').set(H).send({ email, password: PASSWORD })
    expect(locked.status).toBe(429)
    expect(await lastEvent('bruteforce')).toBe('bruteforce')
    await query('UPDATE users SET locked_until = NULL, failed_attempts = 0 WHERE email = $1', [email])
  })

  it('même message pour un compte inexistant (pas d’énumération)', async () => {
    const a = await request(app).post('/api/auth/login').set(H).send({ email: 'personne@exemple.tn', password: 'x' })
    const b = await request(app).post('/api/auth/login').set(H).send({ email: 'a.chaabane@exemple.tn', password: 'x' })
    expect(a.body.error).toBe(b.body.error)
    await query('UPDATE users SET failed_attempts = 0 WHERE email = $1', ['a.chaabane@exemple.tn'])
  })

  it('refuse une requête qui modifie des données sans en-tête anti-CSRF', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'fatma.amri@exemple.tn', password: PASSWORD })
    expect(res.status).toBe(403)
  })

  it('rejette un jeton forgé (alg none / mauvaise signature)', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')
    const body = Buffer.from(JSON.stringify({ sub: '1', role: 'admin', tv: 0, iss: 'helpdesk-sentinel' })).toString('base64url')
    const res = await request(app).get('/api/admin/users').set('Cookie', `sentinel_session=${header}.${body}.`)
    expect(res.status).toBe(401)
  })
})

describe('Contrôle d’accès', () => {
  it('un client ne voit que ses propres tickets', async () => {
    const a = await client()
    const res = await a.get('/api/tickets')
    expect(res.status).toBe(200)
    expect(res.body.length).toBeGreaterThan(0)
    expect(res.body.every((t: { clientName: string }) => t.clientName === 'Fatma Amri')).toBe(true)
  })

  it('n°3 IDOR : le ticket d’un autre client répond 404 et est journalisé', async () => {
    const a = await client()
    const res = await a.get('/api/tickets/1050')
    expect(res.status).toBe(404)
    expect(await lastEvent('idor')).toBe('idor')
  })

  it('les notes internes ne sont jamais envoyées au client', async () => {
    const owner = await loginAs('m.trabelsi@exemple.tn')
    const res = await owner.get('/api/tickets/1050')
    expect(res.status).toBe(200)
    expect(res.body.messages.some((m: { internal?: boolean }) => m.internal)).toBe(false)
    const staff = await agentOmar()
    const res2 = await staff.get('/api/tickets/1050')
    expect(res2.body.messages.some((m: { internal?: boolean }) => m.internal)).toBe(true)
  })

  it('un client n’accède pas aux routes admin (403)', async () => {
    const a = await client()
    expect((await a.get('/api/admin/users')).status).toBe(403)
    expect((await a.post('/api/tickets/1051/contact').set(H)).status).toBe(403)
  })

  it('les coordonnées sont masquées dans les listes et leur affichage est audité', async () => {
    const a = await agentOmar()
    const list = await a.get('/api/tickets')
    const t = list.body.find((x: { id: number }) => x.id === 1050)
    expect(t.clientEmailMasked).not.toContain('trabelsi')
    expect(JSON.stringify(list.body)).not.toContain('m.trabelsi@exemple.tn')
    const reveal = await a.post('/api/tickets/1050/contact').set(H)
    expect(reveal.body.email).toBe('m.trabelsi@exemple.tn')
    const log = await query<{ action: string; actor_name: string }>('SELECT action, actor_name FROM audit_log ORDER BY id DESC LIMIT 1')
    expect(log.rows[0]).toMatchObject({ action: 'contact.reveal', actor_name: 'Omar Allagui' })
  })

  it('n°4 élévation de rôle : PATCH /users/me avec « role » est refusé et tracé', async () => {
    const a = await client()
    const res = await a.patch('/api/users/me').set(H).send({ name: 'Fatma Amri', role: 'admin' })
    expect(res.status).toBe(400)
    const u = await query<{ role: string }>('SELECT role FROM users WHERE id = 12')
    expect(u.rows[0].role).toBe('client')
    expect(await lastEvent('role_escalation')).toBe('role_escalation')
  })

  it('un changement de rôle par l’admin invalide les sessions de la personne', async () => {
    const sami = await loginAs('sami.bensalah@sentinel.local')
    expect((await sami.get('/api/tickets')).status).toBe(200)
    const ad = await admin()
    expect((await ad.put('/api/admin/users/2/role').set(H).send({ role: 'client' })).status).toBe(200)
    expect((await sami.get('/api/tickets')).status).toBe(401)
    await ad.put('/api/admin/users/2/role').set(H).send({ role: 'agent' })
  })
})

describe('Injections', () => {
  it('n°1 injection SQL : la recherche reste limitée et l’essai est détecté', async () => {
    const a = await client()
    const res = await a.get('/api/tickets').query({ q: "' OR 1=1--" })
    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
    expect(await lastEvent('sqli')).toBe('sqli')
  })

  it('n°2 XSS : le texte est stocké tel quel et l’API impose une CSP stricte', async () => {
    const a = await client()
    const payload = '<img src=x onerror=alert(1)>'
    const res = await a.post('/api/tickets/1051/messages').set(H).field('body', payload)
    expect(res.status).toBe(201)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.headers['content-security-policy']).toContain("default-src 'none'")
    expect(res.body.body).toBe(payload) // jamais transformé en HTML côté serveur ; React l'affiche comme du texte
    expect(await lastEvent('xss')).toBe('xss')
  })
})

describe('Fichiers et requêtes sortantes', () => {
  const fakePng = Buffer.from('<?php system($_GET["c"]); ?>')
  const realPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
  const ticket = { title: 'Test pièce jointe', category: 'Technique', priority: 'basse', description: 'Description de test suffisante.' }

  it('n°7 upload : un faux PNG (contenu PHP) est refusé', async () => {
    const a = await client()
    const req = a.post('/api/tickets').set(H)
    Object.entries(ticket).forEach(([k, v]) => req.field(k, v))
    const res = await req.attach('file', fakePng, { filename: 'shell.png', contentType: 'image/png' })
    expect(res.status).toBe(400)
    expect(await lastEvent('upload_rejected')).toBe('upload_rejected')
  })

  it('n°7 upload : un vrai PNG est accepté et stocké sous un nom aléatoire', async () => {
    const a = await client()
    const req = a.post('/api/tickets').set(H)
    Object.entries(ticket).forEach(([k, v]) => req.field(k, v))
    const res = await req.attach('file', realPng, { filename: '../../etc/passwd.png', contentType: 'image/png' })
    expect(res.status).toBe(201)
    const att = await query<{ stored_name: string; original_name: string }>('SELECT stored_name, original_name FROM attachments ORDER BY id DESC LIMIT 1')
    expect(att.rows[0].stored_name).toMatch(/^[0-9a-f-]{36}\.png$/)
    expect(att.rows[0].original_name).not.toContain('/')
  })

  it('n°12 SSRF : adresses internes et domaines non autorisés refusés', async () => {
    const a = await client()
    for (const url of ['http://169.254.169.254/latest/meta-data', 'https://127.0.0.1/x.png', 'https://evil.example.com/x.png']) {
      const req = a.post('/api/tickets').set(H)
      Object.entries(ticket).forEach(([k, v]) => req.field(k, v))
      const res = await req.field('screenshotUrl', url)
      expect(res.status, url).toBe(400)
    }
    expect(await lastEvent('ssrf')).toBe('ssrf')
  })
})

describe('Configuration et journalisation', () => {
  it('n°11 : pas d’en-tête X-Powered-By, erreurs génériques, identifiant de corrélation', async () => {
    const res = await request(app).post('/api/auth/login').set(H).set('Content-Type', 'application/json').send('{"email": ')
    expect(res.status).toBe(400)
    expect(res.headers['x-powered-by']).toBeUndefined()
    expect(res.headers['x-correlation-id']).toBeTruthy()
    expect(JSON.stringify(res.body)).not.toMatch(/at \w+ \(|node_modules|stack/i)
  })

  it('le journal d’audit refuse toute modification ou suppression', async () => {
    await expect(query('DELETE FROM audit_log')).rejects.toThrow(/insertion seule/)
    await expect(query("UPDATE audit_log SET actor_name = 'x'")).rejects.toThrow(/insertion seule/)
  })
})

describe('Détection et réponse', () => {
  it('honeytoken : réponse banale, incident ouvert, IP bannie', async () => {
    const res = await request(app).post('/api/auth/login').set(H).send({ email: 'admin.backup@sentinel.local', password: 'Backup2024!' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Adresse e-mail ou mot de passe incorrect.')
    expect(await lastEvent('honeytoken')).toBe('honeytoken')
    const inc = await query<{ current_step: number }>('SELECT current_step FROM incidents WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1')
    expect(inc.rows[0].current_step).toBe(2)
    expect((await request(app).get('/api/health')).status).toBe(403)
    clearBans()

    const ad = await admin()
    const sec = await ad.get('/api/admin/security')
    expect(sec.body.incident.steps.map((s: { state: string }) => s.state)).toEqual(['done', 'done', 'current', 'todo', 'todo'])
    expect(sec.body.detections24h).toBeGreaterThan(0)
  })
})
