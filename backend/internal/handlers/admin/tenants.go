package admin

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/auth"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
	"github.com/tanydotai/tanyai/backend/internal/tenant"
)

// TenantsHandler manages the tenants of the installation.
type TenantsHandler struct {
	repo  repos.TenantRepository
	sites *tenant.Resolver
}

// NewTenantsHandler constructs a TenantsHandler.
func NewTenantsHandler(repo repos.TenantRepository, sites *tenant.Resolver) *TenantsHandler {
	return &TenantsHandler{repo: repo, sites: sites}
}

type tenantResponse struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Domains   []string  `json:"domains"`
	Admins    []string  `json:"admins"`
	IsDefault bool      `json:"isDefault"`
	CreatedAt time.Time `json:"createdAt"`
}

func newTenantResponse(t models.Tenant) tenantResponse {
	return tenantResponse{ID: t.ID, Name: t.Name, Domains: t.Domains, Admins: t.Admins, IsDefault: t.ID == tenant.Default, CreatedAt: t.CreatedAt}
}

type tenantRequest struct {
	Name    string   `json:"name" binding:"required,max=120"`
	Domains []string `json:"domains" binding:"max=20,dive,max=253"`
}

// Normalize implements httpapi.Normalizer.
func (r *tenantRequest) Normalize() { r.Name = strings.TrimSpace(r.Name) }

type newTenantRequest struct {
	tenantRequest
	AdminEmail    string `json:"adminEmail" binding:"required,email,max=254"`
	AdminPassword string `json:"adminPassword" binding:"required"`
}

// Normalize implements httpapi.Normalizer.
func (r *newTenantRequest) Normalize() {
	r.tenantRequest.Normalize()
	r.AdminEmail = strings.ToLower(strings.TrimSpace(r.AdminEmail))
}

// domains returns the cleaned-up domains, or what is wrong with them.
func (r tenantRequest) domains() ([]string, string) {
	domains := make([]string, 0, len(r.Domains))
	for _, raw := range r.Domains {
		domain, ok := tenant.NormalizeDomain(raw)
		if !ok {
			return nil, "must be host names such as example.com"
		}
		if !slices.Contains(domains, domain) {
			domains = append(domains, domain)
		}
	}
	return domains, ""
}

// List returns every tenant, the default one first.
func (h *TenantsHandler) List(c *gin.Context) {
	if !h.enabled(c) {
		return
	}
	tenants, err := h.repo.List(c.Request.Context())
	if handleRepoError(c, err) {
		return
	}
	responses := make([]tenantResponse, len(tenants))
	for i, t := range tenants {
		responses[i] = newTenantResponse(t)
	}
	httpapi.RespondData(c, http.StatusOK, responses)
}

// Create adds a tenant with its first admin.
func (h *TenantsHandler) Create(c *gin.Context) {
	var req newTenantRequest
	if !h.enabled(c) || !httpapi.BindJSON(c, &req) {
		return
	}
	problems := map[string]string{}
	domains, problem := req.domains()
	switch {
	case problem != "":
		problems["domains"] = problem
	case len(domains) == 0:
		// Without one nobody could reach the site.
		problems["domains"] = "is required"
	}
	if problem := auth.ValidateNewPassword(req.AdminPassword, req.AdminEmail); problem != "" {
		problems["adminPassword"] = problem
	}
	if len(problems) > 0 {
		httpapi.RespondInvalid(c, problems)
		return
	}
	if h.reserved(c, domains) {
		return
	}
	hash, err := auth.HashPassword(req.AdminPassword)
	if handleRepoError(c, err) {
		return
	}
	created, err := h.repo.Create(c.Request.Context(), models.Tenant{Name: req.Name, Domains: domains}, models.User{Email: req.AdminEmail, PasswordHash: hash})
	if h.conflict(c, err) || handleRepoError(c, err) {
		return
	}
	h.changed(c, "tenant_created", created.ID)
	httpapi.RespondData(c, http.StatusCreated, newTenantResponse(created))
}

// Update changes the name and the domains of a tenant.
func (h *TenantsHandler) Update(c *gin.Context) {
	if !h.enabled(c) {
		return
	}
	id, ok := httpapi.PathID(c)
	var req tenantRequest
	if !ok || !httpapi.BindJSON(c, &req) {
		return
	}
	domains, problem := req.domains()
	if problem == "" && len(domains) == 0 && id != tenant.Default {
		problem = "is required"
	}
	if problem != "" {
		httpapi.RespondInvalid(c, map[string]string{"domains": problem})
		return
	}
	if id != tenant.Default && h.reserved(c, domains) {
		return
	}
	updated, err := h.repo.Update(c.Request.Context(), models.Tenant{ID: id, Name: req.Name, Domains: domains})
	if h.conflict(c, err) || handleRepoError(c, err) {
		return
	}
	h.changed(c, "tenant_updated", id)
	httpapi.RespondData(c, http.StatusOK, newTenantResponse(updated))
}

// Delete removes a tenant and all its data.
func (h *TenantsHandler) Delete(c *gin.Context) {
	if !h.enabled(c) {
		return
	}
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}
	if id == tenant.Default {
		httpapi.RespondError(c, http.StatusConflict, httpapi.ErrorCodeConflict, "the first site cannot be deleted", nil)
		return
	}
	if handleRepoError(c, h.repo.Delete(c.Request.Context(), id)) {
		return
	}
	h.changed(c, "tenant_deleted", id)
	c.Status(http.StatusNoContent)
}

// enabled answers the request when the installation has a single tenant.
func (h *TenantsHandler) enabled(c *gin.Context) bool {
	if !h.sites.Enabled() {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "MULTI_TENANT is off", nil)
		return false
	}
	return true
}

// changed makes this instance use the new domains at once. Others notice within
// half a minute.
func (h *TenantsHandler) changed(c *gin.Context, event string, id uuid.UUID) {
	h.sites.Forget()
	slog.InfoContext(c.Request.Context(), event, "tenant_id", id.String())
}

// reserved answers the request when a domain belongs to the first site already.
func (h *TenantsHandler) reserved(c *gin.Context, domains []string) bool {
	return slices.ContainsFunc(domains, h.sites.Reserved) && h.conflict(c, repos.ErrDomainTaken)
}

func (h *TenantsHandler) conflict(c *gin.Context, err error) bool {
	field := ""
	switch {
	case errors.Is(err, repos.ErrDomainTaken):
		field = "domains"
	case errors.Is(err, repos.ErrEmailTaken):
		field = "adminEmail"
	default:
		return false
	}
	httpapi.RespondError(c, http.StatusConflict, httpapi.ErrorCodeConflict, err.Error(), gin.H{field: "is already in use"})
	return true
}
