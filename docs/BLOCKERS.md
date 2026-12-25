# Blockers that need a human

Each entry says what is needed, where it plugs in, and how to verify it. Nothing
here stops local development or CI: every dependency has a mock or a default.

| # | What is needed | Where it plugs in | How to verify | Current substitute |
|---|---|---|---|---|
| 1 | A license decision by the owner | Add a `LICENSE` file and update the last section of `README.md`. The README used to claim MIT, but no license text was ever committed | `LICENSE` exists and the README links to it | README states that default copyright applies |
| 2 | Nothing any more. GitHub Actions runs for this repository since 2026-12-24 | – | The **Actions** tab, or the badge in the README | – |
| 3 | Secrets for the scheduled content sync | Repository secret `EXTERNAL_SYNC_POSTGRES_URL`, read by `.github/workflows/external-sync.yml` | Run the workflow by hand; it ends with a green check and its log lists each source | Sync on demand from the admin panel or with `make external-sync` |
| 4 | A server and secrets for deployments | The variables and secrets listed in [DEPLOYMENT.md, section 7](DEPLOYMENT.md#7-cicd), read by `.github/workflows/deploy.yml` | The `Deploy` run after the next push to `main` ends with a passed smoke test | The workflow ends without doing anything. `scripts/stack-test.sh` runs the same stack locally |
