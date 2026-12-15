// Package config builds the service configuration from three layers: the defaults, the config file and the
// environment (SVC_*), each one over the one before.
package config

import "time"

type Config struct {
	Retries int
	Timeout time.Duration
	Verbose bool
	Region  string
}

func Defaults() Config {
	return Config{Retries: 3, Timeout: 5 * time.Second, Verbose: true, Region: "eu-west-1"}
}

// Load merges the defaults, the file's text and the environment.
func Load(fileText string, env map[string]string) (Config, error) {
	file, err := parseFile(fileText)
	if err != nil {
		return Config{}, err
	}
	fromEnv, err := parseEnv(env)
	if err != nil {
		return Config{}, err
	}
	return merge(merge(Defaults(), file), fromEnv), nil
}
