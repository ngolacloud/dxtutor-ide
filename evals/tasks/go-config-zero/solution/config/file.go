package config

import (
	"fmt"
	"strings"
)

// parseFile reads `key = value` lines; `#` starts a comment.
func parseFile(text string) (layer, error) {
	var c layer
	for n, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			return layer{}, fmt.Errorf("config line %d: expected key = value", n+1)
		}
		if err := set(&c, strings.TrimSpace(key), strings.TrimSpace(value)); err != nil {
			return layer{}, fmt.Errorf("config line %d: %w", n+1, err)
		}
	}
	return c, nil
}
