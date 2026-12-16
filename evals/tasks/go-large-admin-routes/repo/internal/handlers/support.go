package handlers

// The support desk.

import "net/http"

// ListTickets: the open tickets.
func ListTickets(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.tickets.list", p)
}

// GetTicket: one ticket.
func GetTicket(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.tickets.get", p)
}

// ReplyTicket: answers a ticket.
func ReplyTicket(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.tickets.reply", p)
}

// CloseTicket: closes a ticket.
func CloseTicket(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.tickets.close", p)
}

// SupportGetCustomer: a customer's profile.
func SupportGetCustomer(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.customers.get", p)
}

// SupportCustomerOrders: a customer's orders.
func SupportCustomerOrders(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.customers.orders", p)
}

// SupportExportCustomer: ONE customer's data, for a GDPR request the customer made.
func SupportExportCustomer(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.customers.export", p)
}

// RefundOrder: refunds an order up to the support limit.
func RefundOrder(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.orders.refund", p)
}

// ResendConfirmation: sends the confirmation again.
func ResendConfirmation(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "support.orders.resend", p)
}
