package admin

import (
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"strings"
)

// Shapes, text and paint. Everything else is dropped together with its content:
// scripts, styles, embedded HTML, external images and animations, which can
// change a harmless attribute into a dangerous one after this check.
var svgElements = func() map[string]bool {
	allowed := map[string]bool{}
	for _, name := range strings.Fields(`svg g defs symbol use path rect circle ellipse line polyline
		polygon text tspan title desc linearGradient radialGradient stop clipPath mask pattern`) {
		allowed[name] = true
	}
	return allowed
}()

func looksLikeSVG(data []byte) bool {
	head := bytes.ToLower(data[:min(len(data), 4096)])
	return bytes.Contains(head, []byte("<svg")) && bytes.HasPrefix(bytes.TrimLeft(head, "\ufeff \t\r\n"), []byte("<"))
}

// sanitizeSVG rebuilds an SVG from the allowed elements and attributes.
func sanitizeSVG(data []byte) ([]byte, error) {
	// Strict parsing also rejects custom entities.
	decoder := xml.NewDecoder(bytes.NewReader(data))
	var out bytes.Buffer
	var open []string
	dropped := 0 // depth inside an element that is being dropped
	complete := false

	for {
		// RawToken keeps prefixes as written, so "x:script" stays recognizable.
		token, err := decoder.RawToken()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		switch t := token.(type) {
		case xml.StartElement:
			if len(open) == 0 && (complete || t.Name.Space != "" || t.Name.Local != "svg") {
				return nil, errors.New("root element must be a single <svg>")
			}
			open = append(open, t.Name.Space+":"+t.Name.Local)
			if dropped > 0 || t.Name.Space != "" || !svgElements[t.Name.Local] {
				dropped++
				continue
			}
			out.WriteString("<" + t.Name.Local)
			for _, attr := range t.Attr {
				writeSVGAttribute(&out, attr)
			}
			out.WriteString(">")
		case xml.EndElement:
			if len(open) == 0 || open[len(open)-1] != t.Name.Space+":"+t.Name.Local {
				return nil, errors.New("unbalanced elements")
			}
			open = open[:len(open)-1]
			complete = len(open) == 0
			if dropped > 0 {
				dropped--
				continue
			}
			out.WriteString("</" + t.Name.Local + ">")
		case xml.CharData:
			if dropped == 0 && len(open) > 0 {
				_ = xml.EscapeText(&out, t)
			}
		}
	}
	if !complete {
		return nil, errors.New("missing or unclosed <svg> element")
	}
	return out.Bytes(), nil
}

func writeSVGAttribute(out *bytes.Buffer, attr xml.Attr) {
	name := attr.Name.Local
	if attr.Name.Space != "" {
		name = attr.Name.Space + ":" + name
	}
	value := strings.TrimSpace(attr.Value)
	switch {
	case name == "xmlns" || name == "xmlns:xlink":
		if value != "http://www.w3.org/2000/svg" && value != "http://www.w3.org/1999/xlink" {
			return
		}
	case name == "href" || name == "xlink:href":
		// Only references within the same file.
		if !strings.HasPrefix(value, "#") {
			return
		}
	case attr.Name.Space != "", strings.HasPrefix(strings.ToLower(name), "on"), !safeSVGValue(value):
		return
	}
	out.WriteString(" " + name + `="`)
	_ = xml.EscapeText(out, []byte(value))
	out.WriteString(`"`)
}

// safeSVGValue rejects values that load something or hide what they contain.
func safeSVGValue(value string) bool {
	value = strings.ToLower(value)
	for _, bad := range []string{`\`, "/*", "@", "javascript:", "data:", "expression("} {
		if strings.Contains(value, bad) {
			return false
		}
	}
	for _, rest := range strings.Split(value, "url(")[1:] {
		if !strings.HasPrefix(strings.TrimLeft(rest, ` '"`), "#") {
			return false
		}
	}
	return true
}
