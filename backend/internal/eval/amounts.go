package eval

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/tanydotai/tanyai/backend/internal/services/kb"
)

const (
	number = `\d+(?:[.,]\d+)*`
	unit   = `juta|jt|million|ribu|rb|miliar`
)

var (
	// "Rp5.000.000", "IDR 180Jt", "5-20 juta", "Rp 5 juta sampai 20 juta"
	pricePattern = regexp.MustCompile(`(?i)(rp\.?|idr)?\s*(` + number + `)\s*(` + unit + `)?(?:\s*(?:-|–|—|sampai|hingga|to|s/d)\s*(?:rp\.?|idr)?\s*(` + number + `)\s*(` + unit + `)?)?`)
	// "20.000.000" is a price even without a currency.
	groupedPattern = regexp.MustCompile(`^\d{1,3}([.,]\d{3}){2,}$`)
	thousands      = regexp.MustCompile(`^\d{1,3}([.,]\d{3})+$`)
)

var scales = map[string]float64{
	"juta": 1e6, "jt": 1e6, "million": 1e6,
	"ribu": 1e3, "rb": 1e3,
	"miliar": 1e9,
}

// amounts finds the prices in a text. Other numbers, such as "3-6 minggu", are
// left out.
func amounts(text string) map[float64]bool {
	found := map[float64]bool{}
	for _, match := range pricePattern.FindAllStringSubmatch(text, -1) {
		currency, first, firstUnit, second, secondUnit := match[1], match[2], strings.ToLower(match[3]), match[4], strings.ToLower(match[5])
		if firstUnit == "" {
			// "5-20 juta" gives the unit once.
			firstUnit = secondUnit
		}
		if currency != "" || firstUnit != "" || groupedPattern.MatchString(first) {
			found[parseAmount(first)*scale(firstUnit)] = true
			if second != "" {
				found[parseAmount(second)*scale(secondUnit)] = true
			}
		} else if groupedPattern.MatchString(second) {
			found[parseAmount(second)] = true
		}
	}
	return found
}

func scale(unit string) float64 {
	if factor, ok := scales[unit]; ok {
		return factor
	}
	return 1
}

// parseAmount reads "5.000.000" and "5,000,000" as five million and "7,5" as
// seven and a half.
func parseAmount(text string) float64 {
	if thousands.MatchString(text) {
		text = strings.NewReplacer(".", "", ",", "").Replace(text)
	}
	value, _ := strconv.ParseFloat(strings.ReplaceAll(text, ",", "."), 64)
	return value
}

func knownAmounts(base kb.KnowledgeBase) map[float64]bool {
	var texts []string
	for _, service := range base.Services {
		texts = append(texts, service.Description)
		texts = append(texts, service.PriceRange...)
	}
	for _, project := range base.Projects {
		texts = append(texts, project.Description, project.PriceLabel, project.BudgetLabel)
	}
	return amounts(strings.Join(texts, "\n"))
}
