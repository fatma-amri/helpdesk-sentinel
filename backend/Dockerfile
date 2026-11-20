# FAILLE n°11 (v1) — Image non durcie :
#  - image complète « node:22 » (Debian entière, compilateurs, shell…) : beaucoup de paquets = beaucoup de CVE
#  - une seule étape : les dépendances de développement et le code source restent dans l'image
#  - le processus tourne en root
FROM node:22
WORKDIR /app
COPY . .
RUN npm install && npm run build
EXPOSE 3000
CMD ["node", "dist/server.js"]
