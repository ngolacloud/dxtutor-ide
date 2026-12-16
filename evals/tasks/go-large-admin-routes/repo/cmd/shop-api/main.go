// The shop's API server.
package main

import (
	"log"
	"net/http"
	"os"

	"example.com/shop/internal/router"
)

func main() {
	rt, err := router.New(router.Default())
	if err != nil {
		log.Fatal(err)
	}
	addr := os.Getenv("SHOP_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	log.Printf("shop api on %s, %d routes", addr, len(rt.Routes()))
	log.Fatal(http.ListenAndServe(addr, rt))
}
