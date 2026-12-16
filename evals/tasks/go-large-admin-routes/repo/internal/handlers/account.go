package handlers

// The signed-in customer's account.

import "net/http"

// GetMe: the signed-in customer.
func GetMe(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.get", p)
}

// UpdateMe: changes the customer's profile.
func UpdateMe(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.update", p)
}

// ListAddresses: the customer's addresses.
func ListAddresses(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.addresses.list", p)
}

// AddAddress: adds an address.
func AddAddress(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "me.addresses.add", p)
}

// DeleteAddress: removes an address.
func DeleteAddress(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.addresses.delete", p)
}

// ListPaymentMethods: the saved payment methods.
func ListPaymentMethods(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.payment.list", p)
}

// DeletePaymentMethod: forgets a payment method.
func DeletePaymentMethod(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.payment.delete", p)
}

// ExportMe: the customer's own data (GDPR article 15).
func ExportMe(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.export", p)
}

// DeleteMe: closes the account (GDPR article 17).
func DeleteMe(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "me.delete", p)
}
