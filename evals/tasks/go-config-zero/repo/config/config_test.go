package config

import (
	"testing"
	"time"
)

func TestLayers(t *testing.T) {
	c, err := Load("retries = 5\ntimeout = 2s\n", map[string]string{"SVC_RETRIES": "7"})
	if err != nil {
		t.Fatal(err)
	}
	want := Config{Retries: 7, Timeout: 2 * time.Second, Verbose: true, Region: "eu-west-1"}
	if c != want {
		t.Fatalf("got %+v, want %+v", c, want)
	}
}

func TestBadValue(t *testing.T) {
	if _, err := Load("retries = many", nil); err == nil {
		t.Fatal("want an error")
	}
}
