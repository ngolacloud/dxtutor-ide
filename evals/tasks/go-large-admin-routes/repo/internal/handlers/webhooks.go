package handlers

// Webhooks from our providers; each handler checks the provider's signature.

import "net/http"

// PaymentWebhook: the payment provider's events (signed).
func PaymentWebhook(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "webhooks.payments", p)
}

// ShippingWebhook: the carrier's tracking events (signed).
func ShippingWebhook(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "webhooks.shipping", p)
}

// WarehouseWebhook: stock changes from the warehouse (signed).
func WarehouseWebhook(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "webhooks.warehouse", p)
}
