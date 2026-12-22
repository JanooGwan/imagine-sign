package main

import (
	"context"
	"encoding/json"
	"image"
	"math"
)

// Keep in sync with the Messages API models that accept structured outputs and effort.
var claudeModels = []string{
	"claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5",
	"claude-fable-5-2", "claude-opus-5", "claude-sonnet-5",
}

const canvasWidth, canvasHeight = 1536, 1024

// X and Y are canvas pixels. W is the pen width at that point.
type penPoint struct{ X, Y, W float64 }

// Claude cannot return images, so it plans pen strokes and the server draws them.
const strokeFormat = " Output the drawing as pen strokes on a canvas 1536 wide and 1024 high. x grows right, y grows down. " +
	"Each stroke is one continuous pen movement in writing order. Start a new stroke only where the pen lifts. " +
	"A smooth curve passes through its points in order, so use 6 to 30 points per stroke, closer together on tight turns. Turn corners with two or three close points of even width, never a repeated point. " +
	"w is the pen width there, mostly 3 to 6, up to 10 in the middle of the heaviest downstroke, changing gradually and never jumping at a corner. " +
	"Use at most 40 strokes. Plan the whole silhouette first so that letters share one line and overlap only where intended. " +
	"Draw the long line as one fast stroke and any small mark as its own short stroke."

func object(properties map[string]any, required ...string) map[string]any {
	return map[string]any{"type": "object", "properties": properties, "required": required, "additionalProperties": false}
}

var strokeSchema = func() map[string]any {
	number := map[string]any{"type": "integer"}
	list := func(items any) map[string]any { return map[string]any{"type": "array", "items": items} }
	point := object(map[string]any{"x": number, "y": number, "w": number}, "x", "y", "w")
	return object(map[string]any{"strokes": list(object(map[string]any{"points": list(point)}, "points"))}, "strokes")
}()

func claude(endpoint string) generator {
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		body := map[string]any{
			"model": c.model, "max_tokens": 16000,
			"messages": []any{map[string]any{"role": "user", "content": claudePrompt(i.Name, i.Style) + strokeFormat}},
			"output_config": map[string]any{
				"effort": "medium",
				"format": map[string]any{"type": "json_schema", "schema": strokeSchema},
			},
		}
		var out struct {
			StopReason string `json:"stop_reason"`
			Content    []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		}
		headers := map[string]string{"x-api-key": c.key, "anthropic-version": "2026-10-21"}
		if err := callProvider(ctx, endpoint, headers, body, &out); err != nil {
			return nil, err
		}
		// Refusals and truncated replies also arrive with status 200.
		if out.StopReason != "end_turn" {
			return nil, errImage
		}
		var text string
		for _, block := range out.Content {
			if block.Type == "text" {
				text += block.Text
			}
		}
		var plan struct {
			Strokes []struct{ Points []penPoint }
		}
		if json.Unmarshal([]byte(text), &plan) != nil {
			return nil, errImage
		}
		strokes := make([][]penPoint, 0, len(plan.Strokes))
		for _, stroke := range plan.Strokes {
			strokes = append(strokes, stroke.Points)
		}
		return drawStrokes(strokes)
	}
}

// Limits keep one bad reply from occupying the small shared CPU.
func drawStrokes(strokes [][]penPoint) ([]byte, error) {
	if len(strokes) == 0 || len(strokes) > 60 {
		return nil, errImage
	}
	total, length := 0, 0.0
	for _, stroke := range strokes {
		total += len(stroke)
		for i, p := range stroke {
			if math.Abs(p.X) > 4000 || math.Abs(p.Y) > 4000 {
				return nil, errImage
			}
			if i > 0 {
				length += math.Hypot(p.X-stroke[i-1].X, p.Y-stroke[i-1].Y)
			}
		}
	}
	if total > 2000 || length > 40000 {
		return nil, errImage
	}

	lines := make([][]penPoint, 0, len(strokes))
	left, top, right, bottom := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, stroke := range strokes {
		line := smooth(stroke)
		for _, p := range line {
			left, right = min(left, p.X-p.W/2), max(right, p.X+p.W/2)
			top, bottom = min(top, p.Y-p.W/2), max(bottom, p.Y+p.W/2)
		}
		lines = append(lines, line)
	}
	if !(right-left > 1 && bottom-top > 1) {
		return nil, errImage
	}
	// Center with a 10% margin, so a slightly misplaced plan is not cut off.
	scale := min(canvasWidth*0.8/(right-left), canvasHeight*0.8/(bottom-top), 2)
	pic := image.NewGray(image.Rect(0, 0, canvasWidth, canvasHeight))
	for i := range pic.Pix {
		pic.Pix[i] = 255
	}
	place := func(p penPoint) penPoint {
		return penPoint{
			canvasWidth/2 + (p.X-(left+right)/2)*scale,
			canvasHeight/2 + (p.Y-(top+bottom)/2)*scale,
			p.W * scale,
		}
	}
	for _, line := range lines {
		for i, p := range line {
			from := place(line[max(0, i-1)])
			to := place(p)
			steps := math.Ceil(math.Hypot(to.X-from.X, to.Y-from.Y))
			for n := 1.0; n <= max(1, steps); n++ {
				dab(pic, between(from, to, n/max(1, steps)))
			}
		}
	}
	return ink(pic)
}

func between(a, b penPoint, t float64) penPoint {
	return penPoint{a.X + (b.X-a.X)*t, a.Y + (b.Y-a.Y)*t, a.W + (b.W-a.W)*t}
}

// Catmull-Rom curves pass through every point. Close points keep corners.
func smooth(points []penPoint) []penPoint {
	line := make([]penPoint, 0, len(points)*12)
	for i, p := range points {
		p.W = min(30, max(2, p.W))
		points[i] = p
	}
	// Even out pressure so a corner does not swell into a dot.
	widths := make([]float64, len(points))
	for i := range points {
		widths[i] = (points[max(0, i-1)].W + 2*points[i].W + points[min(len(points)-1, i+1)].W) / 4
	}
	for i := range points {
		points[i].W = widths[i]
	}
	for i := range points {
		if i == 0 {
			line = append(line, points[0])
			continue
		}
		p0, p1, p2, p3 := points[max(0, i-2)], points[i-1], points[i], points[min(len(points)-1, i+1)]
		curve := func(a, b, c, d, t float64) float64 {
			return b + t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*b-a-3*c+d)))/2
		}
		// Long spans need more pieces or the curve looks faceted.
		pieces := max(8, math.Ceil(math.Hypot(p2.X-p1.X, p2.Y-p1.Y)/5))
		for n := 1.0; n <= pieces; n++ {
			t := n / pieces
			p := between(p1, p2, t)
			p.X, p.Y = curve(p0.X, p1.X, p2.X, p3.X, t), curve(p0.Y, p1.Y, p2.Y, p3.Y, t)
			p.W = p1.W + (p2.W-p1.W)*t*t*(3-2*t) // ease, or outlines look faceted
			line = append(line, p)
		}
	}
	return line
}

// Stamp one round nib with a soft edge. The darkest coverage wins, so crossings stay even.
func dab(pic *image.Gray, p penPoint) {
	r := p.W / 2
	for y := max(0, int(p.Y-r-1)); y <= min(canvasHeight-1, int(p.Y+r+1)); y++ {
		for x := max(0, int(p.X-r-1)); x <= min(canvasWidth-1, int(p.X+r+1)); x++ {
			cover := min(1, max(0, r+0.5-math.Hypot(float64(x)-p.X, float64(y)-p.Y)))
			at := pic.PixOffset(x, y)
			pic.Pix[at] = min(pic.Pix[at], byte(255*(1-cover)))
		}
	}
}
