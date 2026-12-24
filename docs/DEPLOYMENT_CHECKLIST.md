# Deployment checklist

The full guide, with rollback steps, is [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Before

- [ ] `make verify` passes on the commit to deploy, and CI is green.
- [ ] `CHANGELOG.md` describes the release.
- [ ] New environment variables are set on the API and the frontend
      (`backend/.env.example`, `frontend/.env.example`).
- [ ] `JWT_SECRET` is identical on both.
- [ ] `FRONTEND_ORIGIN` lists every frontend origin, without a trailing slash.
- [ ] A fresh database backup exists.
- [ ] You know the previous image tag or commit to roll back to.

## Deploy

1. Run the migrations.
2. Deploy the API and wait for `/readyz` to return `200`.
3. Deploy the frontend.

## After

```bash
scripts/smoke-test.sh https://example.com https://api.example.com
```

- [ ] The home page loads without errors in the browser console.
- [ ] The chat answers a question about services.
- [ ] Signing in to `/admin` works, and a saved change shows on the home page.
- [ ] The log has no `panic` or `retention_failed` entries.

## Common problems

| Symptom | Cause |
|---|---|
| CORS error in the browser | `FRONTEND_ORIGIN` does not match the site exactly |
| Signing in returns to the login page | `JWT_SECRET` differs between API and frontend |
| Images return `400` | The image host was not configured when the frontend was built |
| Every answer starts with "Asisten AI sedang tidak tersedia" | No API key for the selected provider, or all providers fail. Open **Pengaturan AI** and send a test prompt |
| Every answer is "Mock response" | `AI_PROVIDER=mock`, or the mock is selected under **Pengaturan AI** |
