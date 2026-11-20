import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { homeFor } from './lib/routes'
import type { Role } from './lib/types'
import Audit from './pages/admin/Audit'
import SecurityDashboard from './pages/admin/SecurityDashboard'
import Users from './pages/admin/Users'
import AgentInbox from './pages/agent/AgentInbox'
import ClientTickets from './pages/client/ClientTickets'
import NewTicket from './pages/client/NewTicket'
import ErrorPage from './pages/ErrorPage'
import Login from './pages/Login'
import Profile from './pages/Profile'
import Register from './pages/Register'

/** Garde d'affichage. La vraie protection est faite par l'API, qui renvoie 401/403. */
function Guard({ role, children }: { role?: Role; children: ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/connexion" replace />
  if (role && user.role !== role) return <ErrorPage code={403} />
  return <>{children}</>
}

function Page({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

export default function App() {
  const location = useLocation()
  const { user } = useAuth()

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Navigate to={user ? homeFor[user.role] : '/connexion'} replace />} />
        <Route path="/connexion" element={user ? <Navigate to={homeFor[user.role]} replace /> : <Page><Login /></Page>} />
        <Route path="/inscription" element={<Page><Register /></Page>} />

        <Route path="/client" element={<Guard role="client"><Page><ClientTickets /></Page></Guard>} />
        <Route path="/client/nouveau" element={<Guard role="client"><Page><NewTicket /></Page></Guard>} />
        <Route path="/agent" element={<Guard role="agent"><Page><AgentInbox /></Page></Guard>} />
        <Route path="/admin/securite" element={<Guard role="admin"><Page><SecurityDashboard /></Page></Guard>} />
        <Route path="/admin/utilisateurs" element={<Guard role="admin"><Page><Users /></Page></Guard>} />
        <Route path="/admin/audit" element={<Guard role="admin"><Page><Audit /></Page></Guard>} />
        <Route path="/profil" element={<Guard><Page><Profile /></Page></Guard>} />

        <Route path="*" element={<Page><ErrorPage code={404} /></Page>} />
      </Routes>
    </AnimatePresence>
  )
}
