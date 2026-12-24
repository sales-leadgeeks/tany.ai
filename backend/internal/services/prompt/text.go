package prompt

import (
	"strings"
	"unicode/utf8"
)

func runeLen(value string) int { return utf8.RuneCountInString(value) }

// TruncateRunes limits text without splitting a UTF-8 code point.
func TruncateRunes(value string, limit int) string {
	if limit <= 0 {
		return ""
	}
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}
	if limit <= 3 {
		return string(runes[:limit])
	}
	return string(runes[:limit-3]) + "..."
}

// oneLine collapses whitespace so stored text cannot add headings or list items
// to the prompt.
func oneLine(value string) string {
	return strings.Join(strings.Fields(value), " ")
}

// FormatPriceRange renders knowledge-base prices ("IDR 5000000") with thousands
// separators and the currency once: "IDR 5.000.000 – 20.000.000". Entries that
// are not a currency and a number are kept as they are.
func FormatPriceRange(prices []string) string {
	formatted := make([]string, 0, len(prices))
	currency := ""
	for _, price := range prices {
		code, amount, found := strings.Cut(strings.TrimSpace(price), " ")
		if !found {
			code, amount = "", code
		}
		grouped, ok := groupThousands(amount)
		if !ok {
			return strings.Join(prices, " – ")
		}
		if code != "" && code != currency {
			grouped = code + " " + grouped
			currency = code
		}
		formatted = append(formatted, grouped)
	}
	return strings.Join(formatted, " – ")
}

func groupThousands(amount string) (string, bool) {
	whole, fraction, hasFraction := strings.Cut(amount, ".")
	if whole == "" {
		return "", false
	}
	for _, r := range whole + fraction {
		if r < '0' || r > '9' {
			return "", false
		}
	}
	var b strings.Builder
	for i, r := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	if hasFraction {
		b.WriteString("," + fraction)
	}
	return b.String(), true
}
