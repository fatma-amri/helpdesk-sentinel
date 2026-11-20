import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { logout, me, UNAUTHORIZED_EVENT, USE_MOCK } from '../lib/api'
import type { User } from '../lib/types'

// Le jeton JWT vit dans un cookie httpOnly posé par le backend : le frontend ne le voit jamais.
// On garde seulement le profil affiché (nom, rôle) pour l'interface.
// Attention : le rôle côté client sert à l'affichage ; les vrais contrôles d'accès sont faits par l'API.

interface AuthState {
  user: User | null
  signIn: (u: User) => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)
const KEY = 'sentinel.profile'

function readProfile(): User | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(readProfile)

  const signIn = (u: User) => {
    setUser(u)
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ id: u.id, name: u.name, initials: u.initials, role: u.role, email: u.email }))
    } catch {
      /* stockage indisponible : la session reste en mémoire */
    }
  }

  const signOut = () => {
    void logout()
    setUser(null)
    try {
      sessionStorage.removeItem(KEY)
    } catch {
      /* rien à faire */
    }
  }

  // Si le serveur répond 401 (session expirée, compte bloqué, rôle changé), on revient à la connexion.
  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null)
      try {
        sessionStorage.removeItem(KEY)
      } catch {
        /* rien */
      }
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    // Au chargement, on vérifie que le cookie de session est toujours valide.
    if (!USE_MOCK && readProfile()) {
      me().then((u) => (u ? setUser(u) : onUnauthorized()))
    }
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  return <AuthContext.Provider value={{ user, signIn, signOut }}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}
