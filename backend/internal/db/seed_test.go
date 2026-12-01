package db

import (
	"os"
	"path/filepath"
	"testing"
)

const validSeed = `{"fixed":[{"category":"c","concept":"mine","dueDay":2,"amount":7}],"incomes":[{"source":"s","amount":9}]}`

func TestLoadSeeds(t *testing.T) {
	tests := []struct {
		name, content string
		wantErr       bool
	}{
		{"valid", validSeed, false},
		{"byte order mark", "\xef\xbb\xbf" + validSeed, false},
		{"malformed", `{`, true},
		{"unknown field", `{"other":1}`, true},
		{"empty", `{}`, true},
		{"bad due day", `{"fixed":[{"concept":"x","dueDay":40}],"incomes":[{"source":"s"}]}`, true},
		{"no source", `{"fixed":[{"concept":"x","dueDay":1}],"incomes":[{}]}`, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "seed.json")
			if err := os.WriteFile(path, []byte(tc.content), 0o600); err != nil {
				t.Fatal(err)
			}
			if _, err := loadSeeds(path); (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tc.wantErr)
			}
		})
	}
}

func TestLoadSeedsWithoutFileUsesExamples(t *testing.T) {
	got, err := loadSeeds(filepath.Join(t.TempDir(), "seed.json"))
	if err != nil || len(got.Fixed) != len(fixedSeeds) || len(got.Incomes) != len(incomeSeeds) {
		t.Fatalf("got %+v, %v", got, err)
	}
}
