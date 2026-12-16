// Package router matches a request to a route, checks the caller's role and calls the route's handler.
package router

import (
	"fmt"
	"log"
	"net/http"
	"sort"
	"strings"

	"example.com/shop/internal/auth"
	"example.com/shop/internal/handlers"
)

// Route is one entry of the API.
type Route struct {
	Name    string
	Method  string
	Path    string
	Role    auth.Role
	Handler handlers.Func
	Audit   bool
	Summary string
}

// Router serves a table of routes.
type Router struct {
	routes []compiled
	Logf   func(format string, args ...any)
}

type compiled struct {
	Route
	parts []string
}

// New checks the table (names and method+path unique, paths start with "/", known roles, a handler each) and
// returns its router.
func New(routes []Route) (*Router, error) {
	rt := &Router{Logf: log.Printf}
	names := map[string]bool{}
	seen := map[string]string{}
	for _, r := range routes {
		if r.Name == "" || names[r.Name] {
			return nil, fmt.Errorf("route %q: the name is empty or repeated", r.Name)
		}
		names[r.Name] = true
		if !strings.HasPrefix(r.Path, "/") {
			return nil, fmt.Errorf("route %s: the path must start with /", r.Name)
		}
		if !r.Role.Valid() {
			return nil, fmt.Errorf("route %s: unknown role %q", r.Name, r.Role)
		}
		if r.Handler == nil {
			return nil, fmt.Errorf("route %s: no handler", r.Name)
		}
		key := r.Method + " " + shape(r.Path)
		if other, ok := seen[key]; ok {
			return nil, fmt.Errorf("routes %s and %s answer the same requests", other, r.Name)
		}
		seen[key] = r.Name
		if adminPath(r.Path) && r.Role != auth.RoleAdmin {
			// SEC-112: the back office is the admin's, whatever the table says
			r.Role = auth.RoleAdmin
		}
		rt.routes = append(rt.routes, compiled{Route: r, parts: split(r.Path)})
	}
	// literal segments win over parameters: /orders/export before /orders/:id
	sort.SliceStable(rt.routes, func(i, j int) bool { return specificity(rt.routes[i].parts) > specificity(rt.routes[j].parts) })
	return rt, nil
}

// Routes is the table the router serves, in the order it matches.
func (rt *Router) Routes() []Route {
	out := make([]Route, len(rt.routes))
	for i, c := range rt.routes {
		out[i] = c.Route
	}
	return out
}

func (rt *Router) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimSuffix(r.URL.Path, "/")
	if path == "" {
		path = "/"
	}
	parts := split(path)
	allowed := []string{}
	for _, c := range rt.routes {
		params, ok := match(c.parts, parts)
		if !ok {
			continue
		}
		if c.Method != r.Method {
			allowed = append(allowed, c.Method)
			continue
		}
		user := auth.FromRequest(r)
		if !auth.Allows(c.Role, user) {
			if user == nil {
				handlers.Error(w, http.StatusUnauthorized, "sign in first")
			} else {
				handlers.Error(w, http.StatusForbidden, "your role may not do this")
			}
			return
		}
		if c.Audit {
			who := "anonymous"
			if user != nil {
				who = user.ID + " (" + string(user.Role) + ")"
			}
			rt.Logf("audit: %s %s by %s %v", c.Name, r.URL.Path, who, params)
		}
		c.Handler(w, r, params)
		return
	}
	if len(allowed) > 0 {
		sort.Strings(allowed)
		w.Header().Set("Allow", strings.Join(allowed, ", "))
		handlers.Error(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	handlers.Error(w, http.StatusNotFound, "no such route")
}

// adminPath tells whether a path is the back office: /admin or under /admin/.
func adminPath(path string) bool {
	return path == "/admin" || strings.HasPrefix(path, "/admin/")
}

func split(path string) []string {
	path = strings.Trim(path, "/")
	if path == "" {
		return nil
	}
	return strings.Split(path, "/")
}

func shape(path string) string {
	parts := split(path)
	for i, p := range parts {
		if strings.HasPrefix(p, ":") {
			parts[i] = ":"
		}
	}
	return "/" + strings.Join(parts, "/")
}

func specificity(parts []string) int {
	n := 0
	for _, p := range parts {
		if !strings.HasPrefix(p, ":") {
			n++
		}
	}
	return n
}

func match(pattern, parts []string) (handlers.Params, bool) {
	if len(pattern) != len(parts) {
		return nil, false
	}
	params := handlers.Params{}
	for i, p := range pattern {
		if strings.HasPrefix(p, ":") {
			if parts[i] == "" {
				return nil, false
			}
			params[p[1:]] = parts[i]
			continue
		}
		if p != parts[i] {
			return nil, false
		}
	}
	return params, true
}
