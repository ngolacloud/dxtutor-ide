package router

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func call(t *testing.T, rt *Router, method, path, user string) int {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	if user != "" {
		req.Header.Set("X-User", user)
	}
	w := httptest.NewRecorder()
	rt.ServeHTTP(w, req)
	return w.Code
}

func TestTheTableIsSound(t *testing.T) {
	if _, err := New(Default()); err != nil {
		t.Fatal(err)
	}
}

func TestRolesAndMatching(t *testing.T) {
	rt, _ := New(Default())
	rt.Logf = func(string, ...any) {}
	cases := []struct {
		method, path, user string
		want               int
	}{
		{"GET", "/catalog/products", "", 200},
		{"GET", "/catalog/products/42", "", 200},
		{"GET", "/me", "", 401},
		{"GET", "/me", "u1:customer", 200},
		{"GET", "/support/tickets", "u1:customer", 403},
		{"GET", "/support/tickets", "s1:support", 200},
		{"GET", "/admin/settings", "s1:support", 403},
		{"GET", "/admin/settings", "a1:admin", 200},
		{"POST", "/admin/products", "a1:admin", 201},
		{"DELETE", "/catalog/products/42", "a1:admin", 405},
		{"GET", "/nope", "", 404},
		{"GET", "/me", "u1:root", 401},
	}
	for _, c := range cases {
		if got := call(t, rt, c.method, c.path, c.user); got != c.want {
			t.Errorf("%s %s as %q: %d, want %d", c.method, c.path, c.user, got, c.want)
		}
	}
}

func TestLiteralBeforeParameter(t *testing.T) {
	rt, _ := New(Default())
	rt.Logf = func(string, ...any) {}
	req := httptest.NewRequest("GET", "/admin/orders/export", nil)
	req.Header.Set("X-User", "a1:admin")
	w := httptest.NewRecorder()
	rt.ServeHTTP(w, req)
	if w.Code != http.StatusOK || !contains(w.Body.String(), "admin.orders.export") {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
