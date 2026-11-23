# syntax=docker/dockerfile:1
# ---------- 1. Dépendances complètes (pour compiler) ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# ---------- 2. Compilation TypeScript ----------
FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && mkdir -p /out/uploads

# ---------- 3. Dépendances de production uniquement ----------
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# ---------- 4. Image finale : distroless, sans shell ni gestionnaire de paquets, utilisateur non-root ----------
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
ENV NODE_ENV=production \
    UPLOAD_DIR=/app/uploads \
    SECURITY_STATUS_FILE=/app/security/status.json
COPY --from=prod-deps --chown=nonroot:nonroot /app/node_modules ./node_modules
COPY --from=build --chown=nonroot:nonroot /app/dist ./dist
COPY --chown=nonroot:nonroot package.json ./
COPY --chown=nonroot:nonroot security/status.json ./security/status.json
# Dossier des pièces jointes appartenant à l'utilisateur non-root (le volume hérite de ces droits)
COPY --from=build --chown=nonroot:nonroot /out/uploads ./uploads
USER nonroot
EXPOSE 3000 9464
# L'image distroless a node comme point d'entrée : on ne passe que le script.
CMD ["dist/server.js"]
