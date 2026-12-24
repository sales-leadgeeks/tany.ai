package seed

import (
	"cmp"
	"slices"

	"github.com/tanydotai/tanyai/backend/internal/services/kb"
)

// KnowledgeBase returns the sample data the way the assistant sees it once it is
// in the database.
func KnowledgeBase() (kb.KnowledgeBase, error) {
	payload, err := loadSeedData(defaultDataFS)
	if err != nil {
		return kb.KnowledgeBase{}, err
	}
	var projects []projectSeedFile
	if err := readJSONFile(defaultDataFS, "projects.json", &projects); err != nil {
		return kb.KnowledgeBase{}, err
	}

	base := kb.KnowledgeBase{Profile: kb.Profile{
		Name:     payload.Profile.Name,
		Title:    payload.Profile.Title,
		Bio:      payload.Profile.Bio,
		Email:    payload.Profile.Email,
		Phone:    payload.Profile.Phone,
		Location: payload.Profile.Location,
	}}
	slices.SortFunc(payload.Skills, func(a, b skillSeed) int { return cmp.Compare(a.Order, b.Order) })
	for _, skill := range payload.Skills {
		base.Skills = append(base.Skills, kb.Skill{Name: skill.Name})
	}
	for _, service := range payload.Services {
		if !service.IsActive {
			continue
		}
		base.Services = append(base.Services, kb.Service{
			ID:            service.ID,
			Name:          service.Name,
			Description:   service.Description,
			Currency:      service.Currency,
			DurationLabel: service.DurationLabel,
			PriceRange:    kb.PriceRange(&service.PriceMin, &service.PriceMax, service.Currency),
			Order:         service.Order,
		})
	}
	for _, project := range projects {
		base.Projects = append(base.Projects, kb.Project{
			ID:            project.ID,
			Title:         project.Title,
			Description:   project.Description,
			TechStack:     project.TechStack,
			ProjectURL:    project.ProjectURL,
			Category:      project.Category,
			DurationLabel: project.DurationLabel,
			PriceLabel:    project.PriceLabel,
			BudgetLabel:   project.BudgetLabel,
			IsFeatured:    project.IsFeatured,
			Order:         project.Order,
		})
	}
	return base, nil
}
