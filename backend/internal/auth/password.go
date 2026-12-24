package auth

import (
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"
)

const (
	bcryptCost = 12

	minPasswordRunes = 12
	// bcrypt ignores everything after 72 bytes.
	maxPasswordBytes = 72
	// A password with fewer different characters is a pattern, not a secret.
	minDistinctRunes = 5
)

var ErrInvalidPassword = errors.New("invalid password")

func HashPassword(password string) (string, error) {
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcryptCost)
	if err != nil {
		return "", err
	}
	return string(hashed), nil
}

func ComparePassword(hash, password string) error {
	err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password))
	if errors.Is(err, bcrypt.ErrMismatchedHashAndPassword) {
		return ErrInvalidPassword
	}
	return err
}

// Fragments that attackers try first. Long passwords built around one of them
// are still in every word list.
var commonFragments = []string{"password", "passw0rd", "qwerty", "123456", "letmein", "iloveyou", "administrator", "rahasia", "tanyai", "tany.ai"}

// ValidateNewPassword returns what is wrong with a new password, or "". There
// are no composition rules on purpose: they make passwords harder to remember,
// not harder to guess.
func ValidateNewPassword(password, email string) string {
	if utf8.RuneCountInString(password) < minPasswordRunes {
		return fmt.Sprintf("must be at least %d characters", minPasswordRunes)
	}
	if len(password) > maxPasswordBytes {
		return fmt.Sprintf("must be at most %d characters", maxPasswordBytes)
	}
	distinct := map[rune]struct{}{}
	for _, r := range password {
		distinct[r] = struct{}{}
	}
	lower := strings.ToLower(password)
	name, _, _ := strings.Cut(strings.ToLower(email), "@")
	guessable := len(distinct) < minDistinctRunes || (len(name) >= 4 && strings.Contains(lower, name))
	for _, fragment := range commonFragments {
		guessable = guessable || strings.Contains(lower, fragment)
	}
	if guessable {
		return "is too easy to guess"
	}
	return ""
}
