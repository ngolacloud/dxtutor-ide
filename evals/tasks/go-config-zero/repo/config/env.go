package config

import "fmt"

var envKeys = map[string]string{
	"SVC_RETRIES": "retries",
	"SVC_TIMEOUT": "timeout",
	"SVC_VERBOSE": "verbose",
	"SVC_REGION":  "region",
}

func parseEnv(env map[string]string) (Config, error) {
	var c Config
	for name, key := range envKeys {
		value, ok := env[name]
		if !ok {
			continue
		}
		if err := set(&c, key, value); err != nil {
			return Config{}, fmt.Errorf("%s: %w", name, err)
		}
	}
	return c, nil
}
