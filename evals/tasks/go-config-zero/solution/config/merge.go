package config

// merge puts what `over` sets on top of `base`; what it does not set stays.
func merge(base Config, over layer) Config {
	if over.Retries != nil {
		base.Retries = *over.Retries
	}
	if over.Timeout != nil {
		base.Timeout = *over.Timeout
	}
	if over.Verbose != nil {
		base.Verbose = *over.Verbose
	}
	if over.Region != nil {
		base.Region = *over.Region
	}
	return base
}
