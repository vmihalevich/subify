# Subify frontend — static site (landing at /, app at /app/, 13 lang folders),
# served by Caddy which proxies /api/* + /dashboard to the api container.
FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY . /srv
EXPOSE 80
