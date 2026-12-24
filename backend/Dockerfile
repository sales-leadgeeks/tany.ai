# syntax=docker/dockerfile:1

FROM golang:1.27-trixie AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . ./
RUN mkdir /out && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ \
    ./cmd/api ./cmd/migrate ./cmd/seed ./cmd/external-sync

# No shell and no package manager: only the programs, CA certificates and time
# zones. Runs as user 65532.
FROM gcr.io/distroless/static-debian13:nonroot

WORKDIR /app
COPY --from=build /out/ ./
COPY migrations ./migrations

ENV APP_ENV=production \
    PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --start-interval=1s --retries=3 \
    CMD ["/app/api", "healthcheck"]

ENTRYPOINT ["/app/api"]
