package admin

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/models"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// ServiceHandler manages admin service endpoints.
type ServiceHandler struct {
	repo       repos.ServiceRepository
	invalidate func(context.Context)
}

// NewServiceHandler creates a ServiceHandler.
func NewServiceHandler(repo repos.ServiceRepository, invalidate func(context.Context)) *ServiceHandler {
	return &ServiceHandler{repo: repo, invalidate: invalidate}
}

// List returns paginated services.
func (h *ServiceHandler) List(c *gin.Context) {
	params := parseListParams(c)
	services, total, err := h.repo.List(c.Request.Context(), params)
	if handleListError(c, err) {
		return
	}

	responses := make([]dto.ServiceResponse, len(services))
	for i, service := range services {
		responses[i] = dto.NewServiceResponse(service)
	}

	httpapi.RespondList(c, http.StatusOK, responses, params.Page, params.Limit, total)
}

// Create adds a new service entry.
func (h *ServiceHandler) Create(c *gin.Context) {
	var req dto.ServiceRequest
	if !httpapi.BindJSON(c, &req) {
		return
	}

	if !validPrices(c, req) {
		return
	}

	base := models.Service{IsActive: true}
	if req.IsActive != nil {
		base.IsActive = *req.IsActive
	}
	if req.Order != nil {
		base.Order = *req.Order
	} else if orderRepo, ok := h.repo.(repos.ServiceOrderRepository); ok {
		nextOrder, err := orderRepo.NextOrder(c.Request.Context())
		if err != nil {
			handleRepoError(c, err)
			return
		}
		base.Order = nextOrder
	}

	model := req.ToModel(uuid.Nil, base)
	created, err := h.repo.Create(c.Request.Context(), model)
	if err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	httpapi.RespondData(c, http.StatusCreated, dto.NewServiceResponse(created))
}

// Update modifies an existing service.
func (h *ServiceHandler) Update(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}

	var req dto.ServiceRequest
	if !httpapi.BindJSON(c, &req) {
		return
	}

	if !validPrices(c, req) {
		return
	}

	base := models.Service{ID: id, IsActive: true}
	if lookup, ok := h.repo.(repos.ServiceLookupRepository); ok {
		var err error
		base, err = lookup.Get(c.Request.Context(), id)
		if err != nil {
			handleRepoError(c, err)
			return
		}
	}
	model := req.ToModel(id, base)
	updated, err := h.repo.Update(c.Request.Context(), model)
	if err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	httpapi.RespondData(c, http.StatusOK, dto.NewServiceResponse(updated))
}

// Delete removes a service.
func (h *ServiceHandler) Delete(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}

	if err := h.repo.Delete(c.Request.Context(), id); err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	c.Status(http.StatusNoContent)
}

// Reorder updates service ordering.
func (h *ServiceHandler) Reorder(c *gin.Context) {
	payload, ok := bindReorder(c)
	if !ok {
		return
	}

	updates := make([]models.Service, len(payload))
	for i, item := range payload {
		updates[i] = models.Service{ID: item.ID, Order: item.Order}
	}

	if err := h.repo.Reorder(c.Request.Context(), updates); err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	c.Status(http.StatusNoContent)
}

// Toggle flips or sets service active state.
func (h *ServiceHandler) Toggle(c *gin.Context) {
	id, ok := httpapi.PathID(c)
	if !ok {
		return
	}

	var desired *bool
	if c.Request.ContentLength > 0 {
		var req dto.ServiceToggleRequest
		if !httpapi.BindJSON(c, &req) {
			return
		}
		desired = req.IsActive
	}

	service, err := h.repo.Toggle(c.Request.Context(), id, desired)
	if err != nil {
		handleRepoError(c, err)
		return
	}

	if h.invalidate != nil {
		h.invalidate(c.Request.Context())
	}

	httpapi.RespondData(c, http.StatusOK, dto.NewServiceResponse(service))
}

func validPrices(c *gin.Context, req dto.ServiceRequest) bool {
	if req.PriceMin != nil && req.PriceMax != nil && *req.PriceMax < *req.PriceMin {
		httpapi.RespondInvalid(c, map[string]string{"price_max": "must be greater than or equal to price_min"})
		return false
	}
	return true
}
