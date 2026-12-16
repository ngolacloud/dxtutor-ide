package handlers

// Cart, checkout and orders.

import "net/http"

// GetCart: the current cart.
func GetCart(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "cart.get", p)
}

// AddCartItem: adds a product to the cart.
func AddCartItem(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "cart.add", p)
}

// UpdateCartItem: changes a quantity.
func UpdateCartItem(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "cart.update", p)
}

// RemoveCartItem: removes a product.
func RemoveCartItem(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "cart.remove", p)
}

// ApplyCoupon: applies a coupon.
func ApplyCoupon(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "cart.coupon", p)
}

// QuoteCheckout: shipping and taxes for the cart.
func QuoteCheckout(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "checkout.quote", p)
}

// PayCheckout: pays and places the order.
func PayCheckout(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "checkout.pay", p)
}

// ListOrders: the customer's orders.
func ListOrders(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "orders.list", p)
}

// GetOrder: one order.
func GetOrder(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "orders.get", p)
}

// CancelOrder: cancels an order that has not shipped.
func CancelOrder(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "orders.cancel", p)
}

// GetOrderInvoice: the invoice of an order, as PDF.
func GetOrderInvoice(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "orders.invoice", p)
}

// RequestReturn: asks to return items.
func RequestReturn(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "orders.return", p)
}
