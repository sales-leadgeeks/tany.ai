package ai

import "context"

// Mock returns a fixed answer. It needs no account and is the default, so the
// application can be tried out before choosing a provider.
type Mock struct {
	Text string
}

// NewMock creates a mock provider returning a canned response.
func NewMock() *Mock {
	return &Mock{Text: "Mock response"}
}

// Generate implements Provider.
func (m *Mock) Generate(context.Context, Request) (Response, error) {
	return Response{
		Text:         m.Text,
		FinishReason: FinishStop,
		Source:       Source{Provider: ProviderMock, Model: ProviderMock},
	}, nil
}

// Streaming lets a provider that only returns complete answers be used where a
// stream is expected.
func Streaming(p Provider) StreamProvider {
	if streaming, ok := p.(StreamProvider); ok {
		return streaming
	}
	return wholeAnswer{p}
}

type wholeAnswer struct{ Provider }

func (p wholeAnswer) StreamGenerate(ctx context.Context, r Request) (<-chan StreamChunk, error) {
	resp, err := p.Generate(ctx, r)
	if err != nil {
		return nil, err
	}
	finish := resp.FinishReason
	if finish == "" {
		finish = FinishStop
	}
	chunks := make(chan StreamChunk, 2)
	if resp.Text != "" {
		chunks <- StreamChunk{Text: resp.Text}
	}
	chunks <- StreamChunk{Done: true, FinishReason: finish, Usage: &resp.Usage, Source: resp.Source}
	close(chunks)
	return chunks, nil
}
