import { z } from 'zod'

// Mêmes règles que le frontend (frontend/src/lib/password.ts)
export const strongPassword = z
  .string()
  .min(12, '12 caractères minimum')
  .max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p), 'Une majuscule et une minuscule')
  .refine((p) => /\d/.test(p), 'Un chiffre')
  .refine((p) => /[^A-Za-z0-9]/.test(p), 'Un caractère spécial')

export const email = z.string().trim().toLowerCase().email().max(254)

export const loginBody = z.object({
  email,
  password: z.string().min(1).max(128),
})

export const registerBody = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  password: strongPassword,
})

/** .strict() : tout champ non prévu (ex. « role », « id ») fait échouer la requête. */
export const profileBody = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    notifyByEmail: z.boolean().optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: strongPassword.optional(),
  })
  .strict()

export const category = z.enum(['Facturation', 'Compte', 'Sécurité', 'Technique', 'Notifications'])
export const priority = z.enum(['basse', 'moyenne', 'haute'])
export const status = z.enum(['nouveau', 'en_cours', 'en_attente', 'resolu'])

export const newTicketBody = z.object({
  title: z.string().trim().min(5).max(120),
  category,
  priority,
  description: z.string().trim().min(10).max(2000),
  screenshotUrl: z.string().trim().max(500).optional().or(z.literal('')),
})

export const messageBody = z.object({
  body: z.string().trim().max(4000).default(''),
  internal: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
})

export const ticketPatch = z
  .object({
    status: status.optional(),
    assignToMe: z.literal(true).optional(),
  })
  .strict()

export const roleBody = z.object({ role: z.enum(['client', 'agent', 'admin']) }).strict()

export const idParam = z.coerce.number().int().positive().max(2_147_483_647)
