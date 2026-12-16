package config

// merge puts what `over` sets on top of `base`.
func merge(base, over Config) Config {
	if over.Retries != 0 {
		base.Retries = over.Retries
	}
	if over.Timeout != 0 {
		base.Timeout = over.Timeout
	}
	if over.Verbose {
		base.Verbose = over.Verbose
	}
	if over.Region != "" {
		base.Region = over.Region
	}
	return base
}
