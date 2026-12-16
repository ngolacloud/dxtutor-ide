package handlers

// Health and version.

import "net/http"

// Live: the process answers.
func Live(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "health.live", p)
}

// Ready: the dependencies answer.
func Ready(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "health.ready", p)
}

// Version: the build's version.
func Version(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "version", p)
}
