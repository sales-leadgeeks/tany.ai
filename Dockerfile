# syntax=docker/dockerfile:1

FROM node:22-alpine AS dependencies

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=dependencies /app/node_modules ./node_modules
COPY frontend/ ./

# These values are deliberately build arguments because Next.js embeds public
# configuration in the browser bundle during `next build`. Do not pass secrets
# as build arguments.
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG AVATAR_ALLOWED_HOSTS
ARG NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS
ARG SUPABASE_URL
ARG SUPABASE_PUBLIC_URL
ARG S3_PUBLIC_BASE_URL
ARG S3_BUCKET
ARG S3_REGION

ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV AVATAR_ALLOWED_HOSTS=${AVATAR_ALLOWED_HOSTS}
ENV NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS=${NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS}
ENV SUPABASE_URL=${SUPABASE_URL}
ENV SUPABASE_PUBLIC_URL=${SUPABASE_PUBLIC_URL}
ENV S3_PUBLIC_BASE_URL=${S3_PUBLIC_BASE_URL}
ENV S3_BUCKET=${S3_BUCKET}
ENV S3_REGION=${S3_REGION}

RUN npm run build

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

RUN addgroup -S nodejs -g 1001 \
    && adduser -S nextjs -u 1001 -G nodejs

COPY --from=production-dependencies --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/next.config.ts ./next.config.ts

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]
