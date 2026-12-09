# syntax=docker/dockerfile:1

# ---- Build: compile the app to static files -------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Serve: nginx (non-root) serves the files and proxies /zbx to Zabbix ----------------
FROM nginxinc/nginx-unprivileged:1.27-alpine

USER root
# njs (shipped with the image) runs the API method filter in deploy/nginx/zbx.js.
RUN rm -f /etc/nginx/conf.d/default.conf \
 && mkdir -p /etc/nginx/snippets /etc/nginx/njs \
 && sed -i '1i load_module modules/ngx_http_js_module.so;' /etc/nginx/nginx.conf

# nginx renders templates/*.template into conf.d at start, filling in ${ZABBIX_API_URL}.
COPY deploy/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/nginx/zbx.js /etc/nginx/njs/zbx.js
COPY --chmod=755 deploy/docker-entrypoint.d/ /docker-entrypoint.d/
COPY --from=build /app/dist /usr/share/nginx/html

# config.js and the auth snippets are written at start-up from env vars, by the
# unprivileged nginx user.
RUN chown -R 101:0 /usr/share/nginx/html /etc/nginx/conf.d /etc/nginx/snippets \
 && chmod -R g+w /usr/share/nginx/html /etc/nginx/conf.d /etc/nginx/snippets
USER 101

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
