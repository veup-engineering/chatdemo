# ---- Build stage – copy static assets ----
FROM node:20-alpine AS builder
WORKDIR /app
COPY . .
# No build step needed – just keep the files as‑is

# ---- Runtime stage – nginx ----
FROM nginx:stable-alpine
COPY --from=builder /app /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]