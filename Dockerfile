# syntax=docker/dockerfile:1

# The frontend. The API has its own file: backend/Dockerfile.

FROM node:24-trixie-slim AS build

WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./

# Next.js writes these into the browser bundle and the image rules during the
# build, so they cannot change afterwards. Never pass secrets as build arguments.
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG AVATAR_ALLOWED_HOSTS
ARG NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS
ARG SUPABASE_URL
ARG SUPABASE_PUBLIC_URL
ARG S3_PUBLIC_BASE_URL
ARG S3_BUCKET
ARG S3_REGION
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    AVATAR_ALLOWED_HOSTS=${AVATAR_ALLOWED_HOSTS} \
    NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS=${NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS} \
    SUPABASE_URL=${SUPABASE_URL} \
    SUPABASE_PUBLIC_URL=${SUPABASE_PUBLIC_URL} \
    S3_PUBLIC_BASE_URL=${S3_PUBLIC_BASE_URL} \
    S3_BUCKET=${S3_BUCKET} \
    S3_REGION=${S3_REGION} \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Only Node.js and the files the server needs. No shell, no npm. Runs as user 65532.
FROM gcr.io/distroless/nodejs24-debian13:nonroot

WORKDIR /app
# The server writes optimized images and cached data to .next/cache.
COPY --from=build --chown=nonroot:nonroot /app/.next/standalone ./
COPY --from=build --chown=nonroot:nonroot /app/.next/static ./.next/static
COPY --from=build --chown=nonroot:nonroot /app/public ./public

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --start-interval=1s --retries=3 \
    CMD ["/nodejs/bin/node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["server.js"]
