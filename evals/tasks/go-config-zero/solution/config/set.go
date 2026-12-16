package config

import (
	"fmt"
	"strconv"
	"time"
)

func set(c *layer, key, value string) error {
	switch key {
	case "retries":
		n, err := strconv.Atoi(value)
		if err != nil || n < 0 {
			return fmt.Errorf("retries: %q is not a count", value)
		}
		c.Retries = &n
	case "timeout":
		d, err := time.ParseDuration(value)
		if err != nil || d < 0 {
			return fmt.Errorf("timeout: %q is not a duration", value)
		}
		c.Timeout = &d
	case "verbose":
		b, err := strconv.ParseBool(value)
		if err != nil {
			return fmt.Errorf("verbose: %q is not true or false", value)
		}
		c.Verbose = &b
	case "region":
		c.Region = &value
	default:
		return fmt.Errorf("unknown key %q", key)
	}
	return nil
}
