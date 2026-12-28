## The key and the database

- **The key comes from Vault.** Production does not start without `SECRET_KEY`.
  Make one with
  `python3 -c 'import secrets; print(secrets.token_urlsafe(50))'`, keep it in
  Vault, set `environments.<env>.vaultPath` in `.dxtutor/deploy.json`, and have
  the cluster read it into a Secret named `__NAME__` with the key `SECRET_KEY`
  (Vault Secrets Operator does this). It has to exist before the first deploy.
- **The data is one SQLite file**, in the volume `__NAME__-data` (1Gi, from the
  cluster's default storage class). It outlives the deploys. **Nothing backs it
  up:** connect a backup before the data matters.
- **One pod, with a short stop in every deploy:** two would write to the same
  file. The guided deploy refuses a canary and a blue-green for the same reason.
- **The migrations run before the new version starts**, in the `migrate` init
  container. If they fail, it does not start.
- **There is no admin account.** Create it once the first deploy is up:
  `kubectl exec -it deploy/__NAME__ -- /usr/bin/python3.11 manage.py createsuperuser`.
- **Before it is public:** add its name to `ALLOWED_HOSTS`, set `TRUSTED_PROXY`
  to the address of the proxy that ends TLS, and take out
  `SECURE_SSL_REDIRECT` and `SECURE_HSTS_SECONDS`, which are off only because
  inside the cluster it is plain HTTP. They are in both containers of
  `deploy/k8s/app.yaml`.
- **PostgreSQL:** the driver is already installed. Take `DATABASE_URL` from the
  Secret instead (`postgres://…`), in both containers, and then the volume and
  `Recreate` can go and `replicas` can go up. With several pods the migrations
  must be a step of their own: each pod would run them.
