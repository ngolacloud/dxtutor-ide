// Compiled while the image is built, so that grading finds the course's dependencies ready.
package main

import (
	"database/sql"
	"fmt"

	"github.com/google/uuid"
	_ "modernc.org/sqlite"
	"rsc.io/quote"
)

func main() {
	db, err := sql.Open("sqlite", ":memory:")
	fmt.Println(db != nil, err, uuid.New(), quote.Hello())
}
