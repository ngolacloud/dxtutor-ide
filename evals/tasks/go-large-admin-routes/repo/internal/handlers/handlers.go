// Package handlers holds the API's handlers. Each one forwards the call to the service that owns it; in this
// repository the services are stubbed and every handler answers with what it would forward.
package handlers

import (
	"encoding/json"
	"net/http"
)

// Params are the path parameters (":id" in "/orders/:id").
type Params map[string]string

// Func is a handler with its path parameters.
type Func func(w http.ResponseWriter, r *http.Request, p Params)

func forward(w http.ResponseWriter, r *http.Request, status int, op string, p Params) {
	writeJSON(w, status, map[string]any{"op": op, "params": p, "caller": r.Header.Get("X-User")})
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// Error writes an error body: {"error": message}.
func Error(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
