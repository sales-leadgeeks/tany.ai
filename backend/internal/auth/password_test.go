package auth

import (
	"strings"
	"testing"
)

func TestHashAndComparePassword(t *testing.T) {
	hashed, err := HashPassword("Secret#123")
	if err != nil {
		t.Fatalf("hash password: %v", err)
	}
	if hashed == "Secret#123" {
		t.Fatalf("hashed password should differ from plaintext")
	}
	if err := ComparePassword(hashed, "Secret#123"); err != nil {
		t.Fatalf("compare password: %v", err)
	}
	if err := ComparePassword(hashed, "wrong"); err == nil || err != ErrInvalidPassword {
		t.Fatalf("expected ErrInvalidPassword, got %v", err)
	}
}

func TestValidateNewPassword(t *testing.T) {
	tests := []struct{ name, password, want string }{
		{"passphrase", "kuda baterai jepit benar", ""},
		{"exactly the minimum", "abcdefghijkl", ""},
		{"too short", "abcdefghijk", "must be at least 12 characters"},
		{"counts characters, not bytes", "éééééé", "must be at least 12 characters"},
		{"too long for bcrypt", strings.Repeat("abcdefgh", 10), "must be at most 72 characters"},
		{"repeated characters", "aaaabbbbccccdddd", "is too easy to guess"},
		{"common word", "MyPassword2026!", "is too easy to guess"},
		{"own name", "budisantoso-1945", "is too easy to guess"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidateNewPassword(tc.password, "BudiSantoso@example.com"); got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}
