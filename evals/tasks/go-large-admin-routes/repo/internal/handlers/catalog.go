package handlers

// The public catalog.

import "net/http"

// ListProducts: lists the products.
func ListProducts(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.products.list", p)
}

// GetProduct: one product.
func GetProduct(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.products.get", p)
}

// ListCategories: lists the categories.
func ListCategories(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.categories.list", p)
}

// GetCategory: one category.
func GetCategory(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.categories.get", p)
}

// ListBrands: lists the brands.
func ListBrands(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.brands.list", p)
}

// GetBrand: one brand.
func GetBrand(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.brands.get", p)
}

// SearchCatalog: full-text search over the products.
func SearchCatalog(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.search", p)
}

// ListReviews: the reviews of a product.
func ListReviews(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusOK, "catalog.products.reviews", p)
}

// AddReview: a customer reviews a product.
func AddReview(w http.ResponseWriter, r *http.Request, p Params) {
	forward(w, r, http.StatusCreated, "catalog.products.review", p)
}
