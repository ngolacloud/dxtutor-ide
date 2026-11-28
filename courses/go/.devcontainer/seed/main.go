// Compiled while the image is built, so that grading finds the course's dependencies ready.
package main

import (
	"database/sql"
	"fmt"

	_ "modernc.org/sqlite"
)

func main() {
	db, err := sql.Open("sqlite", ":memory:")
	fmt.Println(db != nil, err)
}
