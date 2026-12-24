# Blockers that need a human

Each entry says what is needed, where it plugs in, and how to verify it. Nothing
here stops local development or CI: every dependency has a mock or a default.

| # | What is needed | Where it plugs in | How to verify | Current substitute |
|---|---|---|---|---|
| 1 | A license decision by the owner | Add a `LICENSE` file and update the last section of `README.md`. The README used to claim MIT, but no license text was ever committed | `LICENSE` exists and the README links to it | README states that default copyright applies |
| 2 | Confirmation that GitHub Actions runs for this repository | Repository **Settings → Actions → General**. No check run from GitHub Actions is visible on commits pushed by this run, and the Actions API is not reachable from the sandbox | The **Actions** tab shows a green `CI` run for the latest commit on `main` | `make verify` runs the same gates locally before every push |
| 3 | Secrets for the scheduled content sync | Repository secrets `EXTERNAL_SYNC_POSTGRES_URL` and `EXTERNAL_SYNC_JWT_SECRET`, read by `.github/workflows/external-sync.yml` | Run the workflow by hand; its log prints `"status": "ok"` | Sync on demand from the admin panel or with `make external-sync` |
