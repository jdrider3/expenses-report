package auth

import (
	"strings"
	"testing"
)

func TestGeneratePasswordIsLongRandomAndEasyToRead(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 200; i++ {
		pw, err := GeneratePassword()
		if err != nil {
			t.Fatal(err)
		}
		if len([]rune(pw)) != 20 {
			t.Fatalf("length %d", len(pw))
		}
		if err := CheckPassword(pw); err != nil {
			t.Fatalf("a generated password must satisfy the policy: %v", err)
		}
		if strings.ContainsAny(pw, "0O1lI") {
			t.Fatalf("%q has characters that are easy to confuse when read aloud or copied by hand", pw)
		}
		if strings.Trim(pw, "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789") != "" {
			t.Fatalf("%q has characters outside the alphabet", pw)
		}
		if seen[pw] {
			t.Fatalf("%q repeated", pw)
		}
		seen[pw] = true
	}
}

func TestGeneratedPasswordsUseTheWholeAlphabet(t *testing.T) {
	counts := map[rune]int{}
	for i := 0; i < 400; i++ {
		pw, _ := GeneratePassword()
		for _, c := range pw {
			counts[c]++
		}
	}
	if len(counts) != 57 {
		t.Fatalf("only %d distinct characters appeared in 8000 draws, want all 57", len(counts))
	}
}
