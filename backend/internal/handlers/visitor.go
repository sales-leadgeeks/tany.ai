package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"regexp"

	"github.com/gin-gonic/gin"
)

// VisitorTokenHeader carries a random secret that the visitor's browser
// generates and keeps. It proves ownership of conversations without an account.
const VisitorTokenHeader = "X-Visitor-Token"

// At least 32 base64url characters, i.e. 192 bits. Guessing one is infeasible,
// so an unsalted hash is safe to store.
var visitorTokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{32,128}$`)

// VisitorOwner returns the owner hash of the caller, or "" for callers without a
// valid token.
func VisitorOwner(c *gin.Context) string {
	token := c.GetHeader(VisitorTokenHeader)
	if !visitorTokenPattern.MatchString(token) {
		return ""
	}
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
