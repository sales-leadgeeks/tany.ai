package ai_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/ai"
)

// script is a provider that waits and then sends fixed chunks.
type script struct {
	err    error
	delay  time.Duration
	chunks []ai.StreamChunk
	// hang keeps the stream open after the chunks.
	hang bool

	asked   *int
	request *ai.Request
}

func (s script) Generate(context.Context, ai.Request) (ai.Response, error) {
	panic("the chain streams")
}

func (s script) StreamGenerate(ctx context.Context, r ai.Request) (<-chan ai.StreamChunk, error) {
	if s.asked != nil {
		*s.asked++
	}
	if s.request != nil {
		*s.request = r
	}
	if s.err != nil {
		return nil, s.err
	}
	chunks := make(chan ai.StreamChunk)
	go func() {
		defer close(chunks)
		select {
		case <-ctx.Done():
			return
		case <-time.After(s.delay):
		}
		for _, chunk := range s.chunks {
			select {
			case <-ctx.Done():
				return
			case chunks <- chunk:
			}
		}
		if s.hang {
			<-ctx.Done()
		}
	}()
	return chunks, nil
}

func says(texts ...string) script {
	var s script
	for _, text := range texts {
		s.chunks = append(s.chunks, ai.StreamChunk{Text: text})
	}
	s.chunks = append(s.chunks, ai.StreamChunk{Done: true, FinishReason: ai.FinishStop, Usage: &ai.Usage{TotalTokens: 7}})
	return s
}

func chain(attempts *[]ai.Attempt, providers ...script) *ai.Chain {
	c := &ai.Chain{FirstTextTimeout: 10 * time.Second, Observe: func(_ context.Context, a ai.Attempt) {
		*attempts = append(*attempts, a)
	}}
	for i, provider := range providers {
		name := []string{"first", "second", "third"}[i]
		c.Candidates = append(c.Candidates, ai.Candidate{Source: ai.Source{Provider: name, Model: name + "-model"}, Provider: provider})
	}
	return c
}

func TestChainMovesOnWhenAProviderFails(t *testing.T) {
	boom := errors.New("boom")
	done := ai.StreamChunk{Done: true, FinishReason: ai.FinishStop}
	for name, test := range map[string]struct {
		first script
		want  error
	}{
		"request refused":      {script{err: boom}, boom},
		"stream broke":         {script{chunks: []ai.StreamChunk{{Err: boom}}}, boom},
		"empty answer":         {script{chunks: []ai.StreamChunk{done}}, ai.ErrEmptyAnswer},
		"blank answer":         {script{chunks: []ai.StreamChunk{{Text: "\n"}, {Text: " "}, done}}, ai.ErrEmptyAnswer},
		"filtered":             {script{chunks: []ai.StreamChunk{{Done: true, FinishReason: ai.FinishFiltered}}}, ai.ErrFiltered},
		"ended without a sign": {script{}, ai.ErrStreamIncomplete},
		"silent":               {script{hang: true}, ai.ErrTooSlow},
		"slow":                 {script{delay: time.Minute, chunks: says("late").chunks}, ai.ErrTooSlow},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				var attempts []ai.Attempt
				texts, last := read(t, chain(&attempts, test.first, says("Hello")))
				require.Equal(t, []string{"Hello"}, texts)
				require.NoError(t, last.Err)
				require.Equal(t, "second", last.Source.Provider)

				require.Len(t, attempts, 2, "both calls are observed")
				require.ErrorIs(t, attempts[0].Err, test.want)
				require.Equal(t, "first", attempts[0].Source.Provider)
				require.NoError(t, attempts[1].Err)
				require.Equal(t, 7, attempts[1].Usage.TotalTokens)
			})
		})
	}
}

func TestChainStaysWithTheProviderThatStarted(t *testing.T) {
	boom := errors.New("boom")
	for name, end := range map[string]ai.StreamChunk{
		"broke":    {Err: boom},
		"filtered": {Done: true, FinishReason: ai.FinishFiltered},
	} {
		t.Run(name, func(t *testing.T) {
			asked := 0
			second := says("other")
			second.asked = &asked
			var attempts []ai.Attempt
			texts, last := read(t, chain(&attempts, script{chunks: []ai.StreamChunk{{Text: "Half an ans"}, end}}, second))
			require.Equal(t, []string{"Half an ans"}, texts)
			require.Error(t, last.Err)
			require.Equal(t, "first", last.Source.Provider)
			require.Zero(t, asked)
			require.Len(t, attempts, 1)
		})
	}
}

func TestChainKeepsLeadingBlanksOfAnAnswer(t *testing.T) {
	var attempts []ai.Attempt
	texts, _ := read(t, chain(&attempts, says("\n", "\n", "Hello", " ", "you")))
	require.Equal(t, []string{"\n\nHello", " ", "you"}, texts)
}

func TestChainGivesTheLastProviderAllTheTime(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		slow := says("Hello")
		slow.delay = time.Minute
		var attempts []ai.Attempt
		begin := time.Now()
		texts, last := read(t, chain(&attempts, script{hang: true}, slow))
		require.Equal(t, []string{"Hello"}, texts)
		require.NoError(t, last.Err)
		require.Equal(t, 70*time.Second, time.Since(begin))
		require.Equal(t, time.Minute, attempts[1].Duration)
	})
}

// The time limit is for the first text only; a long answer may take longer.
func TestChainDoesNotCutOffALongAnswer(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		long := &trickle{pause: 4 * time.Second, parts: 10}
		var attempts []ai.Attempt
		c := chain(&attempts, script{}, says("other"))
		c.Candidates[0].Provider = long
		texts, last := read(t, c)
		require.Len(t, texts, 10)
		require.NoError(t, last.Err)
	})
}

type trickle struct {
	pause time.Duration
	parts int
}

func (p *trickle) Generate(context.Context, ai.Request) (ai.Response, error) { panic("unused") }

func (p *trickle) StreamGenerate(ctx context.Context, _ ai.Request) (<-chan ai.StreamChunk, error) {
	chunks := make(chan ai.StreamChunk)
	go func() {
		defer close(chunks)
		for range p.parts {
			select {
			case <-ctx.Done():
				return
			case <-time.After(p.pause):
				chunks <- ai.StreamChunk{Text: "part "}
			}
		}
		chunks <- ai.StreamChunk{Done: true, FinishReason: ai.FinishStop}
	}()
	return chunks, nil
}

func TestChainReportsEveryFailure(t *testing.T) {
	one, two := errors.New("one"), errors.New("two")
	var attempts []ai.Attempt
	c := chain(&attempts, script{err: one}, script{err: two})
	texts, last := read(t, c)
	require.Empty(t, texts)
	require.ErrorIs(t, last.Err, one)
	require.ErrorIs(t, last.Err, two)
	require.ErrorContains(t, last.Err, "second: two")
	require.Equal(t, "first", last.Source.Provider)

	_, err := c.Generate(t.Context(), ai.UserRequest("hi"))
	require.ErrorIs(t, err, two)
}

func TestChainWithoutCandidates(t *testing.T) {
	_, err := (&ai.Chain{}).StreamGenerate(t.Context(), ai.UserRequest("hi"))
	require.ErrorIs(t, err, ai.ErrNoProvider)
}

func TestChainStopsWhenTheReaderLeaves(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		asked := 0
		second := says("other")
		second.asked = &asked
		var attempts []ai.Attempt
		ctx, cancel := context.WithCancel(t.Context())
		chunks, err := chain(&attempts, script{hang: true}, second).StreamGenerate(ctx, ai.UserRequest("hi"))
		require.NoError(t, err)
		synctest.Wait()
		cancel()
		_, open := <-chunks
		require.False(t, open, "no terminal chunk for a reader who left")
		require.Zero(t, asked)
		require.ErrorIs(t, attempts[0].Err, context.Canceled)
	})
}

func TestChainFitsTheRequestToEachModel(t *testing.T) {
	var small, large ai.Request
	first, second := says("one"), says("two")
	first.request, second.request = &small, &large
	var attempts []ai.Attempt
	c := chain(&attempts, first, second)
	c.Candidates[0].ContextTokens = 400
	c.Candidates[1].ContextTokens = 100_000

	request := ai.UserRequest(strings.Repeat("long question ", 200))
	texts, last := read(t, streamWith{c, request})
	require.Equal(t, []string{"two"}, texts)
	require.Equal(t, "second", last.Source.Provider)
	require.ErrorIs(t, attempts[0].Err, ai.ErrTooLong)
	require.Empty(t, small.Messages, "a request that is too long is not sent")
	require.Equal(t, request.Messages, large.Messages)
}

// streamWith replaces the request that read sends.
type streamWith struct {
	ai.StreamProvider
	request ai.Request
}

func (s streamWith) StreamGenerate(ctx context.Context, _ ai.Request) (<-chan ai.StreamChunk, error) {
	return s.StreamProvider.StreamGenerate(ctx, s.request)
}

func TestStreamingWrapsProvidersThatCannotStream(t *testing.T) {
	texts, last := read(t, ai.Streaming(ai.NewMock()))
	require.Equal(t, []string{"Mock response"}, texts)
	require.Equal(t, ai.FinishStop, last.FinishReason)
	require.Equal(t, ai.ProviderMock, last.Source.Provider)
}
