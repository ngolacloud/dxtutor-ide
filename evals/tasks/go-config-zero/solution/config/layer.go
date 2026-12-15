package config

import "time"

// layer holds what one source set: nil = not set, so a zero, false or empty value can still win.
type layer struct {
	Retries *int
	Timeout *time.Duration
	Verbose *bool
	Region  *string
}
