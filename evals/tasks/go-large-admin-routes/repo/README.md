# shop api

The shop's HTTP API: a route table (`internal/router/routes.go`), a router that checks the caller's role
(`internal/router/router.go`, `internal/auth`) and the handlers (`internal/handlers`, stubbed services).

```sh
go test ./...
go run ./cmd/shop-api
```
