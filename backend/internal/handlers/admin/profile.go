package admin

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// ProfileHandler handles admin profile endpoints.
type ProfileHandler struct {
	repo               repos.ProfileRepository
	invalidate         func(context.Context)
	allowedAvatarHosts []string
}

// NewProfileHandler constructs a ProfileHandler.
func NewProfileHandler(repo repos.ProfileRepository, invalidate func(context.Context), allowedAvatarHosts ...string) *ProfileHandler {
	if len(allowedAvatarHosts) == 0 {
		allowedAvatarHosts = configuredAvatarHosts()
	}
	return &ProfileHandler{
		repo:               repo,
		invalidate:         invalidate,
		allowedAvatarHosts: allowedAvatarHosts,
	}
}

// Get returns the current profile or 404 if missing.
func (h *ProfileHandler) Get(c *gin.Context) {
	profile, err := h.repo.Get(c.Request.Context())
	if handleRepoError(c, err) {
		return
	}
	httpapi.RespondData(c, http.StatusOK, dto.NewProfileResponse(profile))
}

// Put creates or updates the profile.
func (h *ProfileHandler) Put(c *gin.Context) {
	var req dto.ProfileRequest
	if !httpapi.BindJSON(c, &req) {
		return
	}
	current, err := h.repo.Get(c.Request.Context())
	if err != nil && !errors.Is(err, repos.ErrNotFound) {
		handleRepoError(c, err)
		return
	}
	// An avatar that is already in use stays valid when the allowlist changes.
	// Otherwise nothing else in the profile could be edited anymore.
	if req.AvatarURL != current.AvatarURL {
		if err := dto.ValidateAvatarURL(req.AvatarURL, h.allowedAvatarHosts); err != nil {
			httpapi.RespondInvalid(c, map[string]string{"avatar_url": err.Error()})
			return
		}
	}

	model := req.ToModel(current.ID)
	profile, err := h.repo.Upsert(c.Request.Context(), model)
	if err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	httpapi.RespondData(c, http.StatusOK, dto.NewProfileResponse(profile))
}

func configuredAvatarHosts() []string {
	values := make([]string, 0, 6)
	values = append(values, strings.Split(os.Getenv("AVATAR_ALLOWED_HOSTS"), ",")...)
	values = append(values,
		os.Getenv("SUPABASE_URL"),
		os.Getenv("SUPABASE_PUBLIC_URL"),
		os.Getenv("S3_PUBLIC_BASE_URL"),
	)
	if bucket, region := strings.TrimSpace(os.Getenv("S3_BUCKET")), strings.TrimSpace(os.Getenv("S3_REGION")); bucket != "" && region != "" {
		values = append(values, fmt.Sprintf("https://%s.s3.%s.amazonaws.com", bucket, region))
	}

	hosts := make([]string, 0, len(values))
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		candidate := value
		if !strings.Contains(candidate, "://") {
			candidate = "https://" + candidate
		}
		parsed, err := url.Parse(candidate)
		if err != nil || parsed.Hostname() == "" {
			continue
		}
		host := strings.ToLower(strings.TrimSuffix(parsed.Hostname(), "."))
		if _, exists := seen[host]; exists {
			continue
		}
		seen[host] = struct{}{}
		hosts = append(hosts, host)
	}
	return hosts
}
