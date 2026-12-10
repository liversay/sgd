FROM node:22-slim AS base
WORKDIR /app
# La versión de pnpm es la de `packageManager` en package.json.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

# Solo los manifiestos: las dependencias se reinstalan únicamente si cambian.
FROM base AS manifiestos
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM manifiestos AS compilacion
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
RUN pnpm build

FROM manifiestos AS produccion
RUN pnpm install --frozen-lockfile --prod --filter "@sgd/api..."

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DIR_ESTATICOS=/app/apps/web/dist
COPY --from=produccion /app ./
COPY --from=compilacion /app/packages/shared/dist packages/shared/dist
COPY --from=compilacion /app/apps/api/dist apps/api/dist
# migrar.js lee de aquí las migraciones.
COPY apps/api/drizzle apps/api/drizzle
COPY --from=compilacion /app/apps/web/dist apps/web/dist
USER node
EXPOSE 3000
# Si la migración o el seed fallan, el contenedor termina sin atender peticiones. El seed se omite
# sin las tres variables ADMIN_*. La API arranca sin la credencial del dueño de la base
# (docs/06-seguridad-rbac.md §8.7) ni los datos del administrador y, con `exec`, recibe las señales.
CMD ["sh", "-c", "node apps/api/dist/migrar.js && node apps/api/dist/seed-admin.js && exec env -u DATABASE_URL_MIGRACIONES -u ADMIN_EMAIL -u ADMIN_NOMBRE -u ADMIN_PASSWORD node apps/api/dist/main.js"]
