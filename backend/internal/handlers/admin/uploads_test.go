package admin

import (
	"bytes"
	"encoding/xml"
	"hash/crc32"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tanydotai/tanyai/backend/internal/config"
)

func encoded(t *testing.T, encode func(io.Writer, image.Image) error) []byte {
	t.Helper()
	var buf bytes.Buffer
	require.NoError(t, encode(&buf, image.NewRGBA(image.Rect(0, 0, 4, 4))))
	return buf.Bytes()
}

// bombPNG is a tiny file whose header promises 50,000 x 50,000 pixels.
func bombPNG(t *testing.T) []byte {
	data := encoded(t, png.Encode)
	ihdr := data[12:29]
	copy(ihdr[4:12], []byte{0, 0, 0xC3, 0x50, 0, 0, 0xC3, 0x50})
	sum := crc32.ChecksumIEEE(ihdr)
	copy(data[29:33], []byte{byte(sum >> 24), byte(sum >> 16), byte(sum >> 8), byte(sum)})
	return data
}

func TestCheckUpload(t *testing.T) {
	pngFile := encoded(t, png.Encode)
	jpegFile := encoded(t, func(w io.Writer, m image.Image) error { return jpeg.Encode(w, m, nil) })
	gifFile := encoded(t, func(w io.Writer, m image.Image) error { return gif.Encode(w, m, nil) })
	policy := config.UploadConfig{AllowedMIME: []string{"image/png", "image/JPEG", "image/webp", svgType, "text/html"}}

	tests := []struct {
		name     string
		data     []byte
		declared string
		want     string
		err      error
	}{
		{"png", pngFile, "image/png", "image/png", nil},
		{"jpeg without a declared type", jpegFile, "", "image/jpeg", nil},
		{"generic declared type", jpegFile, "application/octet-stream", "image/jpeg", nil},
		{"type not enabled", gifFile, "image/gif", "", errMediaType},
		{"another type in disguise", jpegFile, "image/png", "", errMismatch},
		{"HTML in disguise", []byte("<html><script>alert(1)</script>"), "image/png", "", errMediaType},
		{"unknown content in disguise", []byte{0, 1, 2, 3, 4}, "image/png", "", errMediaType},
		{"only looks like a PNG", append([]byte("\x89PNG\r\n\x1a\n"), "<script>"...), "image/png", "", errBroken},
		{"cut off", pngFile[:len(pngFile)-20], "image/png", "", errBroken},
		{"unpacks into gigabytes", bombPNG(t), "image/png", "", errPixels},
		{"svg is off", []byte("<svg></svg>"), svgType, "", errSVGOff},
		{"svg behind a comment", []byte("<!-- x --><svg></svg>"), "image/png", "", errSVGOff},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			data, contentType, err := NewUploadsHandler(nil, policy).check(tc.data, tc.declared)
			if tc.err != nil {
				require.Equal(t, tc.err, err)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.want, contentType)
			require.Equal(t, tc.data, data)
		})
	}
}

func TestSanitizeSVGKeepsDrawings(t *testing.T) {
	const drawing = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">` +
		`<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"></stop></linearGradient></defs>` +
		`<path d="M0 0L10 10" fill="url(#g)" style="stroke:#000"></path><use xlink:href="#g"></use><text>5 &lt; 6 &amp; 7</text></svg>`
	clean, err := sanitizeSVG([]byte(`<?xml version="1.0"?><!-- editor -->` + drawing))
	require.NoError(t, err)
	require.Equal(t, drawing, string(clean))
}

func TestSanitizeSVGRemovesEverythingActive(t *testing.T) {
	for _, attack := range []string{
		`<script>evil()</script>`,
		`<x:script xmlns:x="http://www.w3.org/2000/svg">evil()</x:script>`,
		`<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="evil()"/></body></foreignObject>`,
		`<rect onclick="evil()" OnLoad="evil()"/>`,
		`<a href="javascript:evil()"><text>a</text></a>`,
		`<use href="https://evil.example/a.svg#x"/>`,
		`<use xlink:href="data:image/svg+xml,evil"/>`,
		`<image href="https://evil.example/track.png"/>`,
		`<animate attributeName="href" to="javascript:evil()"/>`,
		`<set attributeName="onclick" to="evil()"/>`,
		`<style>@import url(https://evil.example/a.css);</style>`,
		`<rect style="background:url( 'https://evil.example')"/>`,
		`<rect style="background:u\72l(https://evil.example)"/>`,
		`<rect fill="url(https://evil.example#x)"/>`,
	} {
		clean, err := sanitizeSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg">` + attack + `</svg>`))
		require.NoError(t, err, attack)
		require.NotContains(t, string(clean), "evil", attack)
		require.NotContains(t, strings.ToLower(string(clean)), "script", attack)
		require.NoError(t, xml.Unmarshal(clean, new(struct{})), "the result is well-formed")
	}
}

func TestSanitizeSVGRejectsBrokenFiles(t *testing.T) {
	for _, data := range []string{
		``, `text`, `<html></html>`, `<svg>`, `<svg><g></svg>`, `<svg></svg><svg></svg>`,
		`<!DOCTYPE svg [<!ENTITY x "evil">]><svg>&x;</svg>`,
	} {
		_, err := sanitizeSVG([]byte(data))
		require.Error(t, err, data)
	}
}
