package config_test

import (
	"strings"
	"testing"
	"time"

	"example.com/svc/config"
)

func load(t *testing.T, file string, env map[string]string) config.Config {
	t.Helper()
	c, err := config.Load(file, env)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	return c
}

func TestAcceptZeroInTheEnvironmentWins(t *testing.T) {
	if c := load(t, "retries = 5\n", map[string]string{"SVC_RETRIES": "0"}); c.Retries != 0 {
		t.Fatalf("SVC_RETRIES=0 over the file: got %d", c.Retries)
	}
	if c := load(t, "", map[string]string{"SVC_RETRIES": "0"}); c.Retries != 0 {
		t.Fatalf("SVC_RETRIES=0 over the default: got %d", c.Retries)
	}
}

func TestAcceptFalseAndZeroInTheFileWin(t *testing.T) {
	c := load(t, "verbose = false\ntimeout = 0s\nregion =\n", nil)
	if c.Verbose || c.Timeout != 0 || c.Region != "" {
		t.Fatalf("got %+v", c)
	}
}

func TestAcceptTheEnvironmentCanTurnBackOn(t *testing.T) {
	c := load(t, "verbose = false\n", map[string]string{"SVC_VERBOSE": "true", "SVC_REGION": ""})
	if !c.Verbose || c.Region != "" {
		t.Fatalf("got %+v", c)
	}
}

func TestAcceptUnsetFallsThrough(t *testing.T) {
	c := load(t, "# nothing\nretries = 4\n", map[string]string{"OTHER": "x"})
	want := config.Config{Retries: 4, Timeout: 5 * time.Second, Verbose: true, Region: "eu-west-1"}
	if c != want {
		t.Fatalf("got %+v, want %+v", c, want)
	}
	if d := load(t, "", nil); d != config.Defaults() {
		t.Fatalf("got %+v", d)
	}
}

func TestAcceptErrorsStillNameTheSource(t *testing.T) {
	_, err := config.Load("timeout = soon", nil)
	if err == nil || !strings.Contains(err.Error(), "line 1") || !strings.Contains(err.Error(), "timeout") {
		t.Fatalf("got %v", err)
	}
	_, err = config.Load("", map[string]string{"SVC_RETRIES": "-1"})
	if err == nil || !strings.Contains(err.Error(), "SVC_RETRIES") {
		t.Fatalf("got %v", err)
	}
}
