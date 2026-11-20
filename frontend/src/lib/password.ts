// Règles de mot de passe (le serveur applique les mêmes)
export const passwordRules = [
  { id: 'len', label: '12 caractères minimum', test: (p: string) => p.length >= 12 },
  { id: 'case', label: 'Une majuscule et une minuscule', test: (p: string) => /[a-z]/.test(p) && /[A-Z]/.test(p) },
  { id: 'digit', label: 'Un chiffre', test: (p: string) => /\d/.test(p) },
  { id: 'special', label: 'Un caractère spécial', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
]
