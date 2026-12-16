package handlers

// The back office.

import "net/http"

// CreateProduct: adds a product to the catalog.
func CreateProduct(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "admin.products.create", p)
}

// UpdateProduct: replaces a product.
func UpdateProduct(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.products.update", p)
}

// DeleteProduct: removes a product.
func DeleteProduct(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.products.delete", p)
}

// ImportProducts: imports the warehouse CSV.
func ImportProducts(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.products.import", p)
}

// UpdatePrice: changes a price.
func UpdatePrice(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.prices.update", p)
}

// CreateCategory: adds a category.
func CreateCategory(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "admin.categories.create", p)
}

// DeleteCategory: removes a category.
func DeleteCategory(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.categories.delete", p)
}

// ListCoupons: the coupons.
func ListCoupons(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.coupons.list", p)
}

// CreateCoupon: creates a coupon.
func CreateCoupon(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "admin.coupons.create", p)
}

// DeleteCoupon: withdraws a coupon.
func DeleteCoupon(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.coupons.delete", p)
}

// AdminListOrders: every order, filtered.
func AdminListOrders(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.orders.list", p)
}

// AdminGetOrder: one order with the payment trail.
func AdminGetOrder(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.orders.get", p)
}

// ExportOrders: every order as CSV, for finance.
func ExportOrders(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.orders.export", p)
}

// AdminListCustomers: every customer, filtered.
func AdminListCustomers(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.customers.list", p)
}

// AdminGetCustomer: one customer with the risk flags.
func AdminGetCustomer(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.customers.get", p)
}

// BlockCustomer: blocks a customer.
func BlockCustomer(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.customers.block", p)
}

// UnblockCustomer: unblocks a customer.
func UnblockCustomer(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.customers.unblock", p)
}

// ExportCustomers: EVERY customer's data as CSV.
func ExportCustomers(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.customers.export", p)
}

// ListStaff: the staff accounts.
func ListStaff(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.users.list", p)
}

// CreateStaff: creates a staff account.
func CreateStaff(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "admin.users.create", p)
}

// SetStaffRole: changes a staff member's role.
func SetStaffRole(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.users.role", p)
}

// DisableStaff: disables a staff account.
func DisableStaff(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.users.disable", p)
}

// GetSettings: the shop settings.
func GetSettings(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.settings.get", p)
}

// UpdateSettings: changes the shop settings.
func UpdateSettings(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.settings.update", p)
}

// ListFlags: the feature flags.
func ListFlags(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.flags.list", p)
}

// SetFlag: turns a feature flag on or off.
func SetFlag(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.flags.set", p)
}

// PurgeCache: empties the page cache.
func PurgeCache(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.cache.purge", p)
}

// ListAudit: the audit log.
func ListAudit(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.audit.list", p)
}

// GetAuditEntry: one entry of the audit log.
func GetAuditEntry(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.audit.get", p)
}

// SalesReport: sales by day.
func SalesReport(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.reports.sales", p)
}

// StockReport: stock by warehouse.
func StockReport(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.reports.stock", p)
}

// RefundsReport: refunds by reason.
func RefundsReport(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.reports.refunds", p)
}

// CohortsReport: retention by signup month.
func CohortsReport(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "admin.reports.cohorts", p)
}
