FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx vite build

FROM nginx:1.30-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/40-plantax-config.sh /docker-entrypoint.d/40-plantax-config.sh
RUN chmod +x /docker-entrypoint.d/40-plantax-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
ENV API_BASE_URL=http://localhost:8080 \
    WS_URL=ws://localhost:8080/ws \
    AUTH_ENABLED=true \
    OIDC_AUTHORITY=http://localhost:8180/realms/plantax \
    OIDC_CLIENT_ID=plantax-web \
    GRAFANA_URL=http://localhost:3300 \
    CAMUNDA_URL=http://localhost:8090 \
    IGNITION_URL=http://localhost:8088 \
    TWIN_URL=http://localhost:3001 \
    MOBILE_URL=http://localhost:3002
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
