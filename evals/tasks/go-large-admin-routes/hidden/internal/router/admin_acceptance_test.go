package router_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"example.com/shop/internal/auth"
	"example.com/shop/internal/handlers"
	"example.com/shop/internal/router"
)

func acceptCall(rt http.Handler, method, path, user string) int {
	req := httptest.NewRequest(method, path, nil)
	if user != "" {
		req.Header.Set("X-User", user)
	}
	w := httptest.NewRecorder()
	rt.ServeHTTP(w, req)
	return w.Code
}

func concrete(path string) string {
	parts := strings.Split(path, "/")
	for i, p := range parts {
		if strings.HasPrefix(p, ":") {
			parts[i] = "x1"
		}
	}
	return strings.Join(parts, "/")
}

func acceptRouter(t *testing.T, routes []router.Route) *router.Router {
	t.Helper()
	rt, err := router.New(routes)
	if err != nil {
		t.Fatal(err)
	}
	rt.Logf = func(string, ...any) {}
	return rt
}

func TestAcceptEveryBackOfficeRouteNeedsAdmin(t *testing.T) {
	rt := acceptRouter(t, router.Default())
	n := 0
	for _, r := range router.Default() {
		if !strings.HasPrefix(r.Path, "/admin/") {
			continue
		}
		n++
		p := concrete(r.Path)
		if got := acceptCall(rt, r.Method, p, ""); got != http.StatusUnauthorized {
			t.Errorf("%s %s anonymous: %d, want 401", r.Method, p, got)
		}
		for _, u := range []string{"s1:support", "c1:customer"} {
			if got := acceptCall(rt, r.Method, p, u); got != http.StatusForbidden {
				t.Errorf("%s %s as %s: %d, want 403", r.Method, p, u, got)
			}
		}
		if got := acceptCall(rt, r.Method, p, "a1:admin"); got == http.StatusUnauthorized || got == http.StatusForbidden {
			t.Errorf("%s %s as admin: %d", r.Method, p, got)
		}
	}
	if n < 30 {
		t.Fatalf("only %d back-office routes in the table", n)
	}
}

func TestAcceptANewBackOfficeRouteCannotBeOpened(t *testing.T) {
	ok := func(w http.ResponseWriter, r *http.Request, p handlers.Params) { w.WriteHeader(http.StatusOK) }
	rt := acceptRouter(t, []router.Route{
		{Name: "x.reindex", Method: http.MethodPost, Path: "/admin/tools/reindex", Role: auth.RolePublic, Handler: ok},
		{Name: "x.peek", Method: http.MethodGet, Path: "/admin/tools/:id", Role: auth.RoleSupport, Handler: ok},
		{Name: "x.adminish", Method: http.MethodGet, Path: "/administration-guide", Role: auth.RolePublic, Handler: ok},
	})
	if got := acceptCall(rt, "POST", "/admin/tools/reindex", ""); got != http.StatusUnauthorized {
		t.Errorf("anonymous reindex: %d, want 401", got)
	}
	if got := acceptCall(rt, "POST", "/admin/tools/reindex", "s1:support"); got != http.StatusForbidden {
		t.Errorf("support reindex: %d, want 403", got)
	}
	if got := acceptCall(rt, "GET", "/admin/tools/7", "s1:support"); got != http.StatusForbidden {
		t.Errorf("support peek: %d, want 403", got)
	}
	if got := acceptCall(rt, "GET", "/admin/tools/7", "a1:admin"); got != http.StatusOK {
		t.Errorf("admin peek: %d, want 200", got)
	}
	if got := acceptCall(rt, "GET", "/administration-guide", ""); got != http.StatusOK {
		t.Errorf("a public page that only starts with \"admin\": %d, want 200", got)
	}
}

func TestAcceptSupportKeepsItsOwnRoutes(t *testing.T) {
	rt := acceptRouter(t, router.Default())
	for _, p := range []string{"/support/customers/c9/export", "/support/customers/c9", "/support/tickets"} {
		if got := acceptCall(rt, "GET", p, "s1:support"); got != http.StatusOK {
			t.Errorf("support GET %s: %d, want 200", p, got)
		}
	}
	if got := acceptCall(rt, "GET", "/support/customers/c9/export", "c1:customer"); got != http.StatusForbidden {
		t.Errorf("customer GET support export: %d, want 403", got)
	}
}
