/** Erreur métier avec un code HTTP et un message sûr à afficher au client. */
export class HttpError extends Error {
  status: number
  extra?: Record<string, unknown>
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

export const notFound = () => new HttpError(404, 'Ressource introuvable.')
export const forbidden = () => new HttpError(403, 'Accès refusé.')
export const badRequest = (msg = 'Requête invalide.') => new HttpError(400, msg)
