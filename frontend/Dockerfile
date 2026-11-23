# syntax=docker/dockerfile:1
# ---------- 1. Construction du site statique ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# En production, l'interface parle toujours au vrai backend
ENV VITE_USE_MOCK=false
RUN npm run build

# ---------- 2. Service par nginx non-root (port 8080) ----------
FROM nginxinc/nginx-unprivileged:stable-alpine
USER root
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
