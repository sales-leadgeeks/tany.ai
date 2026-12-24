package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"reflect"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
	"github.com/google/uuid"
)

const (
	// MaxJSONBytes bounds the body of every JSON request. The largest legitimate
	// one is a reorder of a few hundred items.
	MaxJSONBytes = 256 << 10

	// maxPage keeps the SQL offset within a sensible range.
	maxPage         = 100_000
	defaultPageSize = 20
	maxPageSize     = 100
	maxSearchRunes  = 200
)

func init() {
	validate, ok := binding.Validator.Engine().(*validator.Validate)
	if !ok {
		panic("httpapi: gin no longer uses go-playground/validator")
	}
	// Report fields by the name the client sent.
	validate.RegisterTagNameFunc(func(field reflect.StructField) string {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		return name
	})
	if err := validate.RegisterValidation("currency_code", func(fl validator.FieldLevel) bool {
		value := fl.Field().String()
		return len(value) == 3 && strings.Trim(value, "ABCDEFGHIJKLMNOPQRSTUVWXYZ") == ""
	}); err != nil {
		panic(err)
	}
}

// Normalizer is implemented by request types that clean up their input, e.g.
// trim whitespace, before it is validated.
type Normalizer interface {
	Normalize()
}

// BindJSON decodes the request body into target and validates it. On failure it
// writes the error response and returns false.
func BindJSON(c *gin.Context, target any) bool {
	// Browsers send other types across origins without asking first.
	if contentType := c.ContentType(); contentType != "" && contentType != binding.MIMEJSON {
		RespondError(c, http.StatusUnsupportedMediaType, ErrorCodeValidation, "send the request as application/json", nil)
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, MaxJSONBytes))
	err := decoder.Decode(target)
	if err == nil && decoder.More() {
		err = errors.New("unexpected data after the JSON value")
	}
	if err == nil {
		if n, ok := target.(Normalizer); ok {
			n.Normalize()
		}
		err = binding.Validator.ValidateStruct(target)
	}
	if err == nil {
		return true
	}

	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		RespondError(c, http.StatusRequestEntityTooLarge, ErrorCodeValidation, "request body is too large", nil)
		return false
	}
	RespondInvalid(c, fieldProblems(err))
	return false
}

// RespondInvalid rejects a request, naming the fields that are wrong.
func RespondInvalid(c *gin.Context, fields map[string]string) {
	if len(fields) == 0 {
		RespondError(c, http.StatusBadRequest, ErrorCodeValidation, "invalid request payload", nil)
		return
	}
	RespondError(c, http.StatusBadRequest, ErrorCodeValidation, "invalid request payload", fields)
}

func fieldProblems(err error) map[string]string {
	fields := map[string]string{}
	var wrongType *json.UnmarshalTypeError
	var invalid validator.ValidationErrors
	var items binding.SliceValidationError
	switch {
	case errors.Is(err, io.EOF):
		return map[string]string{"body": "is required"}
	case errors.As(err, &wrongType) && wrongType.Field != "":
		fields[wrongType.Field] = "has the wrong type"
	case errors.As(err, &items):
		// The error does not say which item it is about.
		for _, item := range items {
			maps.Copy(fields, fieldProblems(item))
		}
	case errors.As(err, &invalid):
		for _, field := range invalid {
			// "tech_stack[3]" is a problem of the tech_stack field.
			name, _, _ := strings.Cut(field.Field(), "[")
			fields[name] = describe(field)
		}
	}
	return fields
}

// describe explains a failed rule. The frontend translates these texts, see
// frontend/lib/api-messages.ts.
func describe(field validator.FieldError) string {
	unit := ""
	switch field.Kind() {
	case reflect.String:
		unit = " characters"
	case reflect.Slice:
		unit = " items"
	}
	switch field.Tag() {
	case "required":
		return "is required"
	case "min":
		return "must be at least " + field.Param() + unit
	case "max":
		return "must be at most " + field.Param() + unit
	case "email":
		return "must be a valid email address"
	case "http_url":
		return "must be a valid URL"
	case "currency_code":
		return "must be a three-letter currency code"
	case "uuid":
		return "must be a valid UUID"
	case "unique":
		return "must not contain duplicates"
	default:
		return "is invalid"
	}
}

// PathID reads the :id path parameter. On failure it writes the error response.
func PathID(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		RespondInvalid(c, map[string]string{"id": "must be a valid UUID"})
		return uuid.Nil, false
	}
	return id, true
}

// Page reads the page and limit query parameters. Values outside the allowed
// range are clamped, because a list request has no wrong page, only an empty one.
func Page(c *gin.Context) (page, limit int) {
	page, limit = positive(c.Query("page"), 1), positive(c.Query("limit"), defaultPageSize)
	return min(page, maxPage), min(limit, maxPageSize)
}

func positive(raw string, fallback int) int {
	if value, err := strconv.Atoi(raw); err == nil && value > 0 {
		return value
	}
	return fallback
}

// Search reads the q query parameter.
func Search(c *gin.Context) string {
	query := []rune(strings.TrimSpace(c.Query("q")))
	return strings.TrimSpace(string(query[:min(len(query), maxSearchRunes)]))
}

// NotModified reports whether the client already has the version with this ETag.
// Proxies that compress a response mark its ETag as weak, which makes no
// difference here.
func NotModified(c *gin.Context, etag string) bool {
	for _, header := range c.Request.Header.Values("If-None-Match") {
		for candidate := range strings.SplitSeq(header, ",") {
			candidate = strings.TrimPrefix(strings.TrimSpace(candidate), "W/")
			if candidate == "*" || candidate == strings.TrimPrefix(etag, "W/") {
				return true
			}
		}
	}
	return false
}
