package admin

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tanydotai/tanyai/backend/internal/dto"
	"github.com/tanydotai/tanyai/backend/internal/httpapi"
	"github.com/tanydotai/tanyai/backend/internal/repos"
)

// maxReorderItems is well above any list an admin sorts by hand.
const maxReorderItems = 1000

func parseListParams(c *gin.Context) repos.ListParams {
	page, limit := httpapi.Page(c)
	return repos.ListParams{
		Page:      page,
		Limit:     limit,
		SortField: strings.ToLower(c.Query("sort")),
		SortDir:   strings.ToLower(c.Query("dir")),
	}
}

// bindReorder reads the new positions of a list. On failure it has already
// written the error response.
func bindReorder(c *gin.Context) (dto.ReorderRequest, bool) {
	var items dto.ReorderRequest
	if !httpapi.BindJSON(c, &items) {
		return nil, false
	}
	if len(items) == 0 || len(items) > maxReorderItems {
		httpapi.RespondInvalid(c, map[string]string{"body": "must list between 1 and 1000 items"})
		return nil, false
	}
	seen := make(map[uuid.UUID]bool, len(items))
	for _, item := range items {
		if seen[item.ID] {
			httpapi.RespondInvalid(c, map[string]string{"id": "must not contain duplicates"})
			return nil, false
		}
		seen[item.ID] = true
	}
	return items, true
}

func handleListError(c *gin.Context, err error) bool {
	if errors.Is(err, repos.ErrInvalidSortField) {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid sort field", map[string]string{"sort": "unsupported sort field"})
		return true
	}
	if errors.Is(err, repos.ErrInvalidSortDirection) {
		httpapi.RespondError(c, http.StatusBadRequest, httpapi.ErrorCodeValidation, "invalid sort direction", map[string]string{"dir": "must be asc or desc"})
		return true
	}
	return handleRepoError(c, err)
}

func handleRepoError(c *gin.Context, err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, repos.ErrNotFound) {
		httpapi.RespondError(c, http.StatusNotFound, httpapi.ErrorCodeNotFound, "resource not found", nil)
		return true
	}
	slog.Error("admin_request_failed", "method", c.Request.Method, "route", c.FullPath(), "request_id", c.GetString("request_id"), "error", err)
	httpapi.RespondError(c, http.StatusInternalServerError, httpapi.ErrorCodeInternal, "internal server error", nil)
	return true
}
