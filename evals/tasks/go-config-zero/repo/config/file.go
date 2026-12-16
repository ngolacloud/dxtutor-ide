package config

import (
	"fmt"
	"strings"
)

// parseFile reads `key = value` lines; `#` starts a comment.
func parseFile(text string) (Config, error) {
	var c Config
	for n, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			return Config{}, fmt.Errorf("config line %d: expected key = value", n+1)
		}
		if err := set(&c, strings.TrimSpace(key), strings.TrimSpace(value)); err != nil {
			return Config{}, fmt.Errorf("config line %d: %w", n+1, err)
		}
	}
	return c, nil
}
