// Package auth knows who calls the API and what their role allows.
//
// The edge proxy authenticates every request and passes the user on in the X-User header as "id:role";
// a request without it is anonymous.
package auth

import (
	"net/http"
	"strings"
)

// Role is what a user may do. The zero value, RolePublic, is the role of a route that needs no sign-in.
type Role string

const (
	RolePublic   Role = ""
	RoleCustomer Role = "customer"
	RoleSupport  Role = "support"
	RoleAdmin    Role = "admin"
)

var rank = map[Role]int{RolePublic: 0, RoleCustomer: 1, RoleSupport: 2, RoleAdmin: 3}

// Valid tells whether r is one of the known roles.
func (r Role) Valid() bool {
	_, ok := rank[r]
	return ok
}

// User is a signed-in caller.
type User struct {
	ID   string
	Role Role
}

// FromRequest reads the user the edge proxy passed on; nil when the request is anonymous or the header is
// malformed (an unknown role is treated as anonymous, never as a role).
func FromRequest(r *http.Request) *User {
	h := strings.TrimSpace(r.Header.Get("X-User"))
	if h == "" {
		return nil
	}
	id, role, ok := strings.Cut(h, ":")
	if !ok || id == "" {
		return nil
	}
	ro := Role(role)
	if ro == RolePublic || !ro.Valid() {
		return nil
	}
	return &User{ID: id, Role: ro}
}

// Allows tells whether u may call a route that needs the role required: a public route always, any other only
// with a signed-in user whose role is required or above it.
func Allows(required Role, u *User) bool {
	if required == RolePublic {
		return true
	}
	if u == nil {
		return false
	}
	return rank[u.Role] >= rank[required]
}
