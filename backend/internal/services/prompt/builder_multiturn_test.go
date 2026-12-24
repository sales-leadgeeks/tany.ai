package prompt_test

import (
	"strings"
	"testing"

	"github.com/tanydotai/tanyai/backend/internal/embedding"
	"github.com/tanydotai/tanyai/backend/internal/services/kb"
	"github.com/tanydotai/tanyai/backend/internal/services/prompt"
)

func TestBuildMultiTurnPromptNoHistory(t *testing.T) {
	base := kb.KnowledgeBase{
		Profile: kb.Profile{Name: "Test Name"},
	}
	question := "What is your name?"
	personalization := embedding.PersonalizationResult{}

	result := prompt.BuildMultiTurnPrompt(base, question, personalization, nil)
	if !strings.Contains(result, "Test Name") {
		t.Errorf("Expected base prompt generation when no history")
	}
	if strings.Contains(result, "Riwayat percakapan sebelumnya") {
		t.Errorf("Did not expect conversation history marker")
	}
}

func TestBuildMultiTurnPromptWithHistory(t *testing.T) {
	base := kb.KnowledgeBase{
		Profile: kb.Profile{Name: "Test Name"},
	}
	question := "What about now?"
	personalization := embedding.PersonalizationResult{}

	turns := []prompt.ChatTurn{
		{Question: "Q2", Answer: "A2"},
		{Question: "Q1", Answer: "A1"},
	}

	result := prompt.BuildMultiTurnPrompt(base, question, personalization, turns)

	if !strings.Contains(result, "Riwayat percakapan sebelumnya") {
		t.Errorf("Expected conversation history marker")
	}

	q1Idx := strings.Index(result, "Pengguna: Q1")
	q2Idx := strings.Index(result, "Pengguna: Q2")

	if q1Idx == -1 || q2Idx == -1 {
		t.Errorf("Expected history turns to be present")
	}

	if q1Idx > q2Idx {
		t.Errorf("Expected chronological order, Q1 should appear before Q2")
	}

	if !strings.Contains(result, "Berikan jawaban untuk: What about now?") {
		t.Errorf("Expected final question at the end")
	}
}
