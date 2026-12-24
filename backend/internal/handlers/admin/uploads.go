package admin

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/gif"  // registers the decoder used by checkImage
	_ "image/jpeg" // same
	_ "image/png"  // same
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/config"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/storage"
	_ "golang.org/x/image/webp" // registers the decoder used by checkImage
)

const (
	svgType = "image/svg+xml"

	// multipartOverhead is room for the boundaries and headers around the file.
	multipartOverhead = 16 << 10
	// maxImagePixels rejects small files that unpack into gigabytes. The limit
	// needs about 100 MB of memory to verify.
	maxImagePixels = 24_000_000
)

// The types that can be verified. UPLOAD_ALLOWED_MIME can only narrow this list.
var uploadExtensions = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	"image/gif":  ".gif",
	svgType:      ".svg",
}

// uploadError is a rejected file.
type uploadError struct {
	status  int
	message string
}

func (e *uploadError) Error() string { return e.message }

var (
	errMediaType = &uploadError{http.StatusUnsupportedMediaType, "unsupported media type"}
	errMismatch  = &uploadError{http.StatusUnsupportedMediaType, "content type mismatch"}
	errSVGOff    = &uploadError{http.StatusUnsupportedMediaType, "svg uploads are disabled"}
	errBroken    = &uploadError{http.StatusBadRequest, "file is not a valid image"}
	errPixels    = &uploadError{http.StatusRequestEntityTooLarge, "image dimensions are too large"}
)

// UploadsHandler processes secure media uploads for admin users.
type UploadsHandler struct {
	storage storage.ObjectStorage
	policy  config.UploadConfig
}

// NewUploadsHandler constructs UploadsHandler.
func NewUploadsHandler(store storage.ObjectStorage, policy config.UploadConfig) *UploadsHandler {
	return &UploadsHandler{storage: store, policy: policy}
}

// Create stores an image and returns its public URL.
func (h *UploadsHandler) Create(c *gin.Context) {
	started := time.Now()
	data, declared, err := h.read(c)
	var contentType string
	if err == nil {
		data, contentType, err = h.check(data, declared)
	}
	if err != nil {
		var rejected *uploadError
		if !errors.As(err, &rejected) {
			rejected = &uploadError{http.StatusBadRequest, "invalid multipart payload"}
		}
		slog.InfoContext(c.Request.Context(), "upload_rejected", "error", err)
		httpapi.RespondError(c, rejected.status, httpapi.ErrorCodeValidation, rejected.message, nil)
		return
	}

	// Neither the client's file name nor its extension is used.
	key := fmt.Sprintf("uploads/%s/%s%s", started.UTC().Format("2006/01/02"), uuid.NewString(), uploadExtensions[contentType])
	ctx := c.Request.Context()
	log := slog.With("key", key, "mime", contentType, "size", len(data))
	publicURL, err := h.storage.Put(ctx, key, data, contentType)
	if err != nil {
		log.ErrorContext(ctx, "upload_failed", "error", err)
		httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "failed to store file", nil)
		return
	}
	log.InfoContext(ctx, "upload_stored", "latency_ms", time.Since(started).Milliseconds())

	httpapi.RespondData(c, http.StatusCreated, gin.H{
		"url":         publicURL,
		"key":         key,
		"contentType": contentType,
		"size":        len(data),
	})
}

// read returns the uploaded file and the type the client declared for it.
func (h *UploadsHandler) read(c *gin.Context) ([]byte, string, error) {
	tooLarge := &uploadError{http.StatusRequestEntityTooLarge, fmt.Sprintf("file exceeds %d bytes", h.policy.MaxBytes)}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, h.policy.MaxBytes+multipartOverhead)
	if err := c.Request.ParseMultipartForm(h.policy.MaxBytes + multipartOverhead); err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			return nil, "", tooLarge
		}
		return nil, "", err
	}
	defer func() { _ = c.Request.MultipartForm.RemoveAll() }()

	file, header, err := c.Request.FormFile("file")
	if err != nil {
		return nil, "", &uploadError{http.StatusBadRequest, "file field is required"}
	}
	defer file.Close()
	data, err := io.ReadAll(file)
	switch {
	case err != nil:
		return nil, "", err
	case len(data) == 0:
		return nil, "", &uploadError{http.StatusBadRequest, "file is empty"}
	case int64(len(data)) > h.policy.MaxBytes:
		return nil, "", tooLarge
	}
	return data, header.Header.Get("Content-Type"), nil
}

// check determines the type from the content alone and verifies that the file
// is what it looks like. It returns the bytes to store.
func (h *UploadsHandler) check(data []byte, declared string) ([]byte, string, error) {
	contentType := baseType(http.DetectContentType(data))
	if looksLikeSVG(data) {
		contentType = svgType
	}
	if contentType == svgType && !h.policy.AllowSVG {
		return nil, "", errSVGOff
	}
	if !h.allowed(contentType) {
		return nil, "", errMediaType
	}
	if declared = baseType(declared); declared != "" && declared != "application/octet-stream" && declared != contentType {
		return nil, "", errMismatch
	}

	if contentType == svgType {
		clean, err := sanitizeSVG(data)
		if err != nil {
			return nil, "", fmt.Errorf("%w: %w", errBroken, err)
		}
		return clean, contentType, nil
	}
	return data, contentType, checkImage(data)
}

// checkImage decodes the whole image, so a file that merely starts like one is
// rejected.
func checkImage(data []byte) error {
	header, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return errBroken
	}
	if header.Width <= 0 || header.Height <= 0 || header.Width > maxImagePixels/header.Height {
		return errPixels
	}
	if _, _, err := image.Decode(bytes.NewReader(data)); err != nil {
		return errBroken
	}
	return nil
}

func (h *UploadsHandler) allowed(contentType string) bool {
	if uploadExtensions[contentType] == "" {
		return false
	}
	for _, allowed := range h.policy.AllowedMIME {
		if baseType(allowed) == contentType {
			return true
		}
	}
	return false
}

func baseType(value string) string {
	mediaType, _, err := mime.ParseMediaType(value)
	if err != nil {
		return strings.ToLower(strings.TrimSpace(value))
	}
	return mediaType
}
