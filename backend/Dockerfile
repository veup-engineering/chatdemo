# ---- Build stage (install deps) ----
FROM node:20-alpine AS builder

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev

# ---- Runtime stage ----
FROM node:20-alpine

WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY server.js ./
COPY .env ./

EXPOSE 3001
CMD ["node", "server.js"]