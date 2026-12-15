package main

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"math"
)

// Sample a cardinal spline through the pen positions. Short tangents at
// corners keep secondary ticks clear. Pen pressure follows the direction.
func pen(path []point, width float64, visit func(point, float64)) {
	for i := 0; i < len(path)-1; i++ {
		a, b := path[i], path[i+1]
		prev, next := path[max(0, i-1)], path[min(len(path)-1, i+2)]
		length := math.Hypot(b.x-a.x, b.y-a.y)
		tangent := func(l, r point) point {
			dx, dy := r.x-l.x, r.y-l.y
			s := min(.45, .8*length/max(1, math.Hypot(dx, dy)))
			return point{s * dx, s * dy}
		}
		u, v := tangent(prev, b), tangent(a, next)
		n := max(1, int(math.Ceil(length*1.5)))
		for j := 0; j <= n; j++ {
			t := float64(j) / float64(n)
			coord := func(l, r, m, k float64) float64 { return l + (r-l)*t*t*(3-2*t) + t*(1-t)*((1-t)*m-t*k) }
			p := point{coord(a.x, b.x, u.x, v.x), coord(a.y, b.y, u.y, v.y)}
			progress := (float64(i) + t) / float64(len(path)-1)
			taper := .24 + .76*math.Sqrt(min(1, progress*12, (1-progress)*7))
			direction := (b.y - a.y) / max(1, length)
			visit(p, width*(.51+.22*direction)*taper)
		}
	}
}

func (d *drawing) raster() *image.Gray {
	img := image.NewGray(image.Rect(0, 0, 1536, 1024))
	for i := range img.Pix {
		img.Pix[i] = 255
	}
	for _, path := range d.paths {
		pen(path, d.width, func(p point, r float64) {
			for y := int(p.y - r - 1); y <= int(p.y+r+1); y++ {
				for x := int(p.x - r - 1); x <= int(p.x+r+1); x++ {
					dx, dy := float64(x)-p.x, float64(y)-p.y
					coverage := r + .5 - math.Sqrt(dx*dx+dy*dy)
					if coverage <= 0 {
						continue
					}
					idx := y*img.Stride + x
					img.Pix[idx] = min(img.Pix[idx], uint8(255*(1-min(1, coverage))))
				}
			}
		})
	}
	return img
}

func (d *drawing) png() []byte {
	var buf bytes.Buffer
	png.Encode(&buf, d.raster())
	return buf.Bytes()
}

// Export the same pressure strokes as vector outlines for local inspection.
func (d *drawing) svg() string {
	var out bytes.Buffer
	out.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1536 1024" fill="#171915">`)
	for _, path := range d.paths {
		var points []point
		var radii []float64
		pen(path, d.width, func(p point, r float64) { points = append(points, p); radii = append(radii, r) })
		out.WriteString(`<path d="M`)
		for _, sign := range []int{1, -1} {
			for j := range points {
				i := j
				if sign < 0 {
					i = len(points) - 1 - j
				}
				a, p, b := points[max(0, i-1)], points[i], points[min(len(points)-1, i+1)]
				dx, dy := b.x-a.x, b.y-a.y
				r := float64(sign) * radii[i] / max(.001, math.Hypot(dx, dy))
				fmt.Fprintf(&out, "%.1f %.1f ", p.x-dy*r, p.y+dx*r)
			}
		}
		out.WriteString(`Z"/>`)
	}
	out.WriteString("</svg>")
	return out.String()
}
