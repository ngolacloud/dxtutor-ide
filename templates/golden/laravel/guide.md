## The key and the database

- **The key comes from Vault.** Production does not start without `APP_KEY`.
  Make one with `php artisan key:generate --show`, keep it in Vault, set
  `environments.<env>.vaultPath` in `.dxtutor/deploy.json`, and have the cluster
  read it into a Secret named `__NAME__` with the key `APP_KEY` (Vault Secrets
  Operator does this). It has to exist before the first deploy.
- **The data is one SQLite file**, in the volume `__NAME__-data` (1Gi, from the
  cluster's default storage class). It outlives the deploys. **Nothing backs it
  up:** connect a backup before the data matters.
- **One pod, with a short stop in every deploy:** two would write to the same
  file. The guided deploy refuses a canary and a blue-green for the same reason.
- **The queue worker is in the same pod**, because it uses the same file. It
  restarts by itself every hour, on purpose.
- **The migrations run when the pod starts**, before it answers.
- **Another database:** `config/database.php` only has SQLite. Add the
  connection and its PHP extension in `Dockerfile.prod` before you change
  `DB_CONNECTION`.
