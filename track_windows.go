//go:build windows

package main

// Panneau de suivi de quête, posé au-dessus de Dofus : sélecteur de quête, flèche de direction, consigne.
// Ses clics lui appartiennent : il ne prend jamais le focus du jeu et ne lui envoie rien.

import (
	"math"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	pForeground = user32.NewProc("GetForegroundWindow")
	pSendMsg    = user32.NewProc("SendMessageW")
	pWinRect    = user32.NewProc("GetWindowRect")
	pSetCapture = user32.NewProc("SetCapture")
	pRelCapture = user32.NewProc("ReleaseCapture")
	pLoadCursor = user32.NewProc("LoadCursorW")
	pMetrics    = user32.NewProc("GetSystemMetrics")
	pOpenClip   = user32.NewProc("OpenClipboard")
	pEmptyClip  = user32.NewProc("EmptyClipboard")
	pSetClip    = user32.NewProc("SetClipboardData")
	pCloseClip  = user32.NewProc("CloseClipboard")
	pClipSeq    = user32.NewProc("GetClipboardSequenceNumber")
	kernel      = syscall.NewLazyDLL("kernel32.dll")
	pGAlloc     = kernel.NewProc("GlobalAlloc")
	pGLock      = kernel.NewProc("GlobalLock")
	pGUnlock    = kernel.NewProc("GlobalUnlock")
	pGFree      = kernel.NewProc("GlobalFree")
	gdip        = syscall.NewLazyDLL("gdiplus.dll")
	gStart      = gdip.NewProc("GdiplusStartup")
	gFromDC     = gdip.NewProc("GdipCreateFromHDC")
	gDelG       = gdip.NewProc("GdipDeleteGraphics")
	gSmooth     = gdip.NewProc("GdipSetSmoothingMode")
	gBrush      = gdip.NewProc("GdipCreateSolidFill")
	gDelBrush   = gdip.NewProc("GdipDeleteBrush")
	gPoly       = gdip.NewProc("GdipFillPolygonI")
	gEllipse    = gdip.NewProc("GdipFillEllipseI")

	trMu   sync.Mutex
	trNow  trackReq
	trAt   time.Time
	trWin  uintptr
	trOnce sync.Once
	trUp   = make(chan struct{})
	trEv   []trackEvent
	trOpen bool // liste déroulante ouverte
	trHot  = -1 // rangée survolée
	trHits []trackHit
	trNote string    // message bref après un double-clic
	trTill time.Time // sa fin
	trKey  string    // dernier objectif copié tout seul
	trCopy string    // trajet encore dans le presse-papiers
	trSeq  uintptr   // état du presse-papiers juste après la copie
	trPin  bool      // panneau rouvert exprès devant une autre fenêtre
	trIcon bool      // forme affichée en ce moment
	trArea [4]int32  // dernière place connue du jeu
	trDrag struct {
		on, moved bool
		cx, cy    int32 // souris au début
		wx, wy    int32
	}
)

const wmTrack = 0x8002

type trackHit struct {
	r    rect
	kind string
	v    int
}

func trackScale(ht int32) int32 {
	s := ht * 100 / 1080
	if s < 85 {
		s = 85
	}
	if s > 220 {
		s = 220
	}
	trMu.Lock()
	z := int32(trNow.Size)
	trMu.Unlock()
	if z >= 60 && z <= 180 {
		s = s * z / 100
	}
	return s
}

func inRect(r rect, x, y int32) bool { return x >= r.L && x < r.R && y >= r.T && y < r.B }

func trackEventAdd(e trackEvent) { trMu.Lock(); trEv = append(trEv, e); trMu.Unlock() }

func cursorXY() (int32, int32) {
	var p point
	pCursor.Call(uintptr(unsafe.Pointer(&p)))
	return p.X, p.Y
}

// copyText met du texte dans le presse-papiers : double-clic du joueur, ou nouvel objectif s'il l'a choisi.
func copyText(h uintptr, s string) bool {
	u, err := syscall.UTF16FromString(s)
	if err != nil {
		return false
	}
	if r, _, _ := pOpenClip.Call(h); r == 0 {
		return false
	}
	defer pCloseClip.Call()
	pEmptyClip.Call()
	m, _, _ := pGAlloc.Call(2, uintptr(len(u)*2))
	if m == 0 {
		return false
	}
	p, _, _ := pGLock.Call(m)
	if p == 0 {
		pGFree.Call(m)
		return false
	}
	copy(unsafe.Slice((*uint16)(unsafe.Pointer(p)), len(u)), u)
	pGUnlock.Call(m)
	if r, _, _ := pSetClip.Call(13, m); r == 0 {
		pGFree.Call(m)
		return false
	}
	return true
}

// copyTravel copie la commande de trajet. La coller et la valider reste au joueur.
func copyTravel(h uintptr, to string) bool {
	if !copyText(h, "/travel "+to) {
		return false
	}
	trCopy = to
	trSeq, _, _ = pClipSeq.Call()
	return true
}

// autoCopy : un nouvel objectif, une seule copie, et seulement quand le joueur est dans Dofus.
func autoCopy(h, g uintptr, q trackReq) bool {
	if trCopy != "" {
		if n, _, _ := pClipSeq.Call(); n != trSeq { // autre chose a été copié depuis
			trCopy = ""
			return true
		}
	}
	if q.Copy == "" || q.Copy == trKey || q.Travel == "" {
		return false
	}
	if f, _, _ := pForeground.Call(); g == 0 || f != g && f != h {
		return false
	}
	if !copyTravel(h, q.Travel) { // presse-papiers occupé : nouvel essai au prochain passage
		return false
	}
	trKey, trNote = q.Copy, ""
	return true
}

func trackDouble(h uintptr) {
	trMu.Lock()
	q := trNow
	trMu.Unlock()
	switch {
	case q.Travel == "":
		trNote = q.NoGo
		if trNote == "" {
			trNote = "Pas de trajet pour cet objectif."
		}
	case copyTravel(h, q.Travel):
		trNote, trTill = "", time.Time{}
		layoutTrack(h, true)
		return
	default:
		trNote = "Le presse-papiers est occupé, réessaie."
	}
	trTill = time.Now().Add(8 * time.Second)
	layoutTrack(h, true)
}

func trackProc(h, m, w, l uintptr) uintptr {
	mx, my := int32(int16(l&0xFFFF)), int32(int16(l>>16&0xFFFF))
	switch m {
	case 0x0021: // cliquer dessus ne retire pas le focus au jeu
		return 3
	case 0x0014:
		return 1
	case 0x0113, wmTrack:
		layoutTrack(h, m == wmTrack)
		return 0
	case 0x0203, 0x0201: // bouton enfoncé ; double-clic dans le corps du panneau : trajet
		if m == 0x0203 && !trIcon && !trOpen {
			ctl := false
			for _, q := range trHits {
				ctl = ctl || inRect(q.r, mx, my)
			}
			if !ctl {
				trackDouble(h)
				return 0
			}
		}
		trDrag.cx, trDrag.cy = cursorXY()
		var r rect
		pWinRect.Call(h, uintptr(unsafe.Pointer(&r)))
		trDrag.wx, trDrag.wy, trDrag.on, trDrag.moved = r.L, r.T, true, false
		pSetCapture.Call(h)
		return 0
	case 0x0200:
		if trDrag.on {
			x, y := cursorXY()
			if dx, dy := x-trDrag.cx, y-trDrag.cy; trDrag.moved || dx*dx+dy*dy > 36 {
				trDrag.moved = true
				pPos.Call(h, 0, uintptr(trDrag.wx+dx), uintptr(trDrag.wy+dy), 0, 0, 0x0001|0x0004|0x0010)
			}
			return 0
		}
		hot := -1
		for _, q := range trHits {
			if q.kind == "sel" && inRect(q.r, mx, my) {
				hot = q.v
			}
		}
		if hot != trHot {
			trHot = hot
			pInval.Call(h, 0, 0)
		}
		return 0
	case 0x0202: // relâché : déplacement ou clic
		if !trDrag.on {
			return 0
		}
		trDrag.on = false
		pRelCapture.Call()
		if trDrag.moved {
			{
				var r rect
				pWinRect.Call(h, uintptr(unsafe.Pointer(&r)))
				if x, y, cw, ch, _ := trackArea(); cw > 0 && ch > 0 {
					ev := trackEvent{Kind: "pos", X: int(r.L-x) * 10000 / int(cw), Y: int(r.T-y) * 10000 / int(ch)}
					trMu.Lock()
					trNow.X, trNow.Y, trNow.Placed = ev.X, ev.Y, true
					trEv = append(trEv, ev)
					trMu.Unlock()
				}
			}
			layoutTrack(h, true)
			return 0
		}
		hit := false
		for _, q := range trHits {
			if !inRect(q.r, mx, my) {
				continue
			}
			hit = true
			switch q.kind {
			case "open":
				trOpen, trHot = !trOpen, -1
			case "sel":
				trOpen = false
				trMu.Lock()
				trNow.Sel = q.v
				trMu.Unlock()
				trackEventAdd(trackEvent{Kind: "sel", V: q.v})
			case "min": // 1 : réduire en icône ; 0 : rouvrir
				trOpen, trPin = false, q.v == 0
				trMu.Lock()
				was := trNow.Min
				trNow.Min = q.v == 1
				trMu.Unlock()
				if was != (q.v == 1) {
					trackEventAdd(trackEvent{Kind: "min", V: q.v})
				}
			default:
				trackEventAdd(trackEvent{Kind: q.kind, V: q.v})
			}
			break
		}
		if !hit {
			trOpen = false
		}
		layoutTrack(h, true)
		return 0
	case 0x000F:
		var ps [128]byte
		dc, _, _ := pBegin.Call(h, uintptr(unsafe.Pointer(&ps[0])))
		paintTrack(h, dc)
		pEnd.Call(h, uintptr(unsafe.Pointer(&ps[0])))
		return 0
	}
	r, _, _ := pDefProc.Call(h, m, w, l)
	return r
}

// trackAllowed : le panneau s'efface quand une autre fenêtre passe devant lui.
func trackAllowed(h, g uintptr, me rect) bool {
	f, _, _ := pForeground.Call()
	if f == 0 || f == g || f == h {
		return true
	}
	var r rect
	pWinRect.Call(f, uintptr(unsafe.Pointer(&r)))
	return r.R <= me.L || r.L >= me.R || r.B <= me.T || r.T >= me.B
}

// trackArea : place du jeu, sinon sa dernière place connue, sinon l'écran principal.
func trackArea() (x, y, w, h int32, game bool) {
	if g := findGame(); g != 0 {
		if x, y, w, h, ok := clientArea(g); ok {
			trArea = [4]int32{x, y, w, h}
			return x, y, w, h, true
		}
	}
	if trArea[2] > 0 {
		return trArea[0], trArea[1], trArea[2], trArea[3], false
	}
	sw, _, _ := pMetrics.Call(0)
	sh, _, _ := pMetrics.Call(1)
	return 0, 0, int32(sw), int32(sh), false
}

// drawIcon : le suivi réduit, une petite boussole aux couleurs de la Besace.
func drawIcon(dc uintptr, s int32, paint bool) (int32, int32, []trackHit) {
	z := func(n int32) int32 { return n * s / 100 }
	d := z(44)
	if paint {
		r := rect{0, 0, d, d}
		b, _, _ := pBrush.Call(0x2F3122)
		pFill.Call(dc, uintptr(unsafe.Pointer(&r)), b)
		pDelObj.Call(b)
		gfx(dc, func(poly func(uint32, []point), disc func(uint32, int32, int32, int32)) {
			c := d / 2
			disc(0xFFE9B949, c-z(18), c-z(18), z(36))
			disc(0xFF192826, c-z(15), c-z(15), z(30))
			a, w := z(12), z(5)
			poly(0xFFE9B949, []point{{c + a*7/10, c - a*7/10}, {c + w*7/10, c + w*7/10}, {c - w*7/10, c - w*7/10}})
			poly(0xFFF0F2E6, []point{{c - a*7/10, c + a*7/10}, {c + w*7/10, c + w*7/10}, {c - w*7/10, c - w*7/10}})
			disc(0xFF192826, c-z(2), c-z(2), z(4))
		})
	}
	return d, d, []trackHit{{rect{0, 0, d, d}, "min", 0}}
}

// drawTrack mesure (dc de mesure) ou dessine ; renvoie la taille et les zones cliquables.
func drawTrack(dc uintptr, q trackReq, s int32, paint bool) (int32, int32, []trackHit) {
	z := func(n int32) int32 { return n * s / 100 }
	W := z(350)
	if trNote != "" {
		q.Steps = trNote
	}
	var hits []trackHit
	fT, fG, fS, fL := font(z(16), 700), font(z(16), 600), font(z(13), 400), font(z(15), 400)
	defer pDelObj.Call(fT)
	defer pDelObj.Call(fG)
	defer pDelObj.Call(fS)
	defer pDelObj.Call(fL)
	const bg, deep, high, ink, grey, gold = 0x2F3122, 0x262819, 0x45483A, 0xE6F2F0, 0xB4BEAD, 0x49B9E9
	fill := func(col uintptr, r rect) {
		if paint {
			b, _, _ := pBrush.Call(col)
			pFill.Call(dc, uintptr(unsafe.Pointer(&r)), b)
			pDelObj.Call(b)
		}
	}
	measure := func(t string, f uintptr, w int32, flags uintptr) int32 {
		if t == "" {
			return 0
		}
		old, _, _ := pSelect.Call(dc, f)
		r := rect{0, 0, w, 0}
		u, _ := syscall.UTF16FromString(t)
		pDrawText.Call(dc, uintptr(unsafe.Pointer(&u[0])), ^uintptr(0), uintptr(unsafe.Pointer(&r)), 0x400|0x800|flags)
		pSelect.Call(dc, old)
		return r.B
	}
	put := func(t string, f uintptr, r rect, col uint32, flags uintptr) {
		if !paint || t == "" {
			return
		}
		old, _, _ := pSelect.Call(dc, f)
		pTextCol.Call(dc, uintptr(col))
		u, _ := syscall.UTF16FromString(t)
		pDrawText.Call(dc, uintptr(unsafe.Pointer(&u[0])), ^uintptr(0), uintptr(unsafe.Pointer(&r)), 0x800|flags)
		pSelect.Call(dc, old)
	}
	const one, wrap = 0x20 | 0x8000 | 0x4, 0x10 | 0x8000 // une ligne centrée ; plusieurs lignes
	head := z(34)
	left := z(92)
	tw := W - left - z(12)
	hg := min(measure(q.Goal, fG, tw, 0x10), z(66))
	hw := min(measure(q.Where, fS, tw, 0x10), z(36))
	hs := measure(q.Steps, fG, tw, 0x10)
	hs = min(hs, z(44))
	ready := ""
	if q.Travel != "" && trCopy == q.Travel {
		ready = "/travel " + q.Travel + " copié : Ctrl+V dans le chat"
	}
	extra := int32(0) // trajet copié, puis objectif d'après
	if ready != "" {
		extra += z(20)
	}
	if q.Next != "" {
		extra += z(20)
	}
	body := z(10) + hg + hw + hs + extra + z(10)
	if hw > 0 {
		body += z(3)
	}
	if hs > 0 {
		body += z(4)
	}
	if q.N > 1 {
		body += z(22)
	}
	body = max(body, z(88))
	H := head + body
	row := z(28)
	if trOpen {
		H = max(H, head+row*int32(max(1, len(q.List)))+z(4))
	}
	fill(bg, rect{0, 0, W, H})
	fill(deep, rect{0, 0, W, head})
	if q.Flash {
		fill(0x6ACC8C, rect{0, head - z(3), W, head})
	} else {
		fill(gold, rect{0, head - z(2), W, head})
	}
	if paint {
		pBkMode.Call(dc, 1)
	}
	name := "Aucune quête suivie"
	if q.Sel >= 0 && q.Sel < len(q.List) {
		name = q.List[q.Sel]
	}
	if q.Title != "" {
		name = q.Title
	}
	put(name, fT, rect{z(12), 0, W - z(66), head - z(2)}, ink, one)
	hits = append(hits, trackHit{rect{W - z(32), 0, W, head}, "min", 1}, trackHit{rect{0, 0, W - z(32), head}, "open", 0})
	if paint {
		gfx(dc, func(poly func(col uint32, pts []point), disc func(col uint32, x, y, d int32)) {
			cx, cy, a := W-z(48), head/2-z(1), z(5) // chevron du sélecteur
			if trOpen {
				poly(0xFFE9B949, []point{{cx - a, cy + a/2}, {cx + a, cy + a/2}, {cx, cy - a/2 - 1}})
			} else {
				poly(0xFFE9B949, []point{{cx - a, cy - a/2}, {cx + a, cy - a/2}, {cx, cy + a/2 + 1}})
			}
			kx, k, t := W-z(17), z(6), max(1, z(1)) // réduire
			poly(0xFFADBEB4, []point{{kx - k, cy - t}, {kx + k, cy - t}, {kx + k, cy + t}, {kx - k, cy + t}})
			if trOpen {
				return
			}
			ox, oy, r := z(46), head+body/2, z(33)
			disc(0xFF192826, ox-r, oy-r, 2*r)
			col := uint32(0xFFE9B949)
			if q.Flash {
				col = 0xFF8CCC6A
			}
			switch q.Mode {
			case "fleche":
				sn, cs := math.Sincos(math.Atan2(q.DY, q.DX))
				shape := [][2]float64{{27, 0}, {3, -21}, {3, -8}, {-23, -8}, {-23, 8}, {3, 8}, {3, 21}}
				pts := make([]point, len(shape))
				for i, p := range shape {
					x, y := p[0]*float64(s)/100, p[1]*float64(s)/100
					pts[i] = point{ox + int32(math.Round(x*cs-y*sn)), oy + int32(math.Round(x*sn+y*cs))}
				}
				poly(col, pts)
			case "ici":
				disc(0xFF8CCC6A, ox-z(22), oy-z(22), z(44))
				disc(0xFF192826, ox-z(14), oy-z(14), z(28))
				disc(0xFF8CCC6A, ox-z(7), oy-z(7), z(14))
			}
		})
	}
	if !trOpen {
		if q.Mode != "fleche" && q.Mode != "ici" {
			put("?", fT, rect{z(13), head + body/2 - z(33), z(79), head + body/2 + z(33)}, grey, one|1)
		}
		y := head + (body-hg-hw-hs-extra-z(3)-z(4))/2
		if q.N > 1 {
			y -= z(11)
		}
		y = max(y, head+z(8))
		put(q.Goal, fG, rect{left, y, left + tw, y + hg}, ink, wrap)
		y += hg + z(3)
		put(q.Where, fS, rect{left, y, left + tw, y + hw}, grey, wrap)
		y += hw + z(4)
		put(q.Steps, fG, rect{left, y, left + tw, y + hs}, gold, wrap)
		y += hs + z(2)
		if ready != "" {
			put(ready, fS, rect{left, y, left + tw, y + z(18)}, 0x6ACC8C, one)
			y += z(20)
		}
		put(q.Next, fS, rect{left, y, left + tw, y + z(18)}, grey, one)
		if q.N > 1 {
			b := rect{left, head + body - z(28), W - z(12), head + body - z(6)}
			tally, move := itoa(q.I+1)+" sur "+itoa(q.N)+" objectifs", "Suivant"
			if q.Tally != "" {
				tally, move = q.Tally, "Passer"
			}
			put(tally, fS, rect{b.L, b.T, b.R - z(70), b.B}, grey, one)
			fill(high, rect{b.R - z(66), b.T, b.R, b.B})
			put(move, fS, rect{b.R - z(66), b.T, b.R, b.B}, ink, one|1)
			hits = append(hits, trackHit{rect{b.R - z(66), b.T, b.R, b.B}, "goal", 1})
		}
		return W, H, hits
	}
	if len(q.List) == 0 {
		put("Suis une quête dans Dofus : elle apparaîtra ici.", fS, rect{z(12), head, W - z(8), head + row}, grey, one)
	}
	for i, n := range q.List {
		r := rect{0, head + int32(i)*row, W, head + int32(i+1)*row}
		if i == trHot {
			fill(high, r)
		}
		if i == q.Sel {
			fill(gold, rect{0, r.T, z(4), r.B})
		}
		put(n, fL, rect{z(12), r.T, W - z(10), r.B}, ink, one)
		hits = append(hits, trackHit{r, "sel", i})
	}
	return W, H, hits
}

func itoa(n int) string {
	if n < 10 {
		return string(rune('0' + n))
	}
	return itoa(n/10) + string(rune('0'+n%10))
}

// gfx : formes lissées par GDI+.
func gfx(dc uintptr, f func(poly func(uint32, []point), disc func(uint32, int32, int32, int32))) {
	if gFromDC.Find() != nil {
		return
	}
	var g uintptr
	if r, _, _ := gFromDC.Call(dc, uintptr(unsafe.Pointer(&g))); r != 0 || g == 0 {
		return
	}
	defer gDelG.Call(g)
	gSmooth.Call(g, 4)
	with := func(col uint32, d func(b uintptr)) {
		var b uintptr
		if r, _, _ := gBrush.Call(uintptr(col), uintptr(unsafe.Pointer(&b))); r == 0 {
			d(b)
			gDelBrush.Call(b)
		}
	}
	f(func(col uint32, p []point) {
		with(col, func(b uintptr) { gPoly.Call(g, b, uintptr(unsafe.Pointer(&p[0])), uintptr(len(p)), 0) })
	}, func(col uint32, x, y, d int32) {
		with(col, func(b uintptr) { gEllipse.Call(g, b, uintptr(x), uintptr(y), uintptr(d), uintptr(d)) })
	})
}

func layoutTrack(h uintptr, force bool) {
	trMu.Lock()
	q, stale := trNow, time.Since(trAt) > 9*time.Second
	trMu.Unlock()
	if !q.On || stale {
		pShow.Call(h, 0)
		trOpen = false
		return
	}
	if trDrag.on {
		return
	}
	if trNote != "" && time.Now().After(trTill) {
		trNote, force = "", true
	}
	x, y, w, ht, game := trackArea()
	if !q.Min && autoCopy(h, findGame(), q) {
		force = true
	}
	s := trackScale(ht)
	place := func(W, H int32) (int32, int32) {
		px, py := w*868/1000-W-12*s/100, ht*156/1000 // à gauche du panneau « Quêtes suivies »
		if q.Placed {
			px, py = int32(int64(q.X)*int64(w)/10000), int32(int64(q.Y)*int64(ht)/10000)
		}
		return x + max(0, min(px, w-W)), y + max(0, min(py, ht-min(H, ht)))
	}
	icon := q.Min || !game
	var W, H, px, py int32
	if !icon {
		dc, _, _ := pGetDC.Call(h)
		W, H, _ = drawTrack(dc, q, s, false)
		pReleaseDC.Call(h, dc)
		px, py = place(W, H)
		// une autre fenêtre est passée devant : on se fait petit, sauf si le joueur vient de rouvrir le panneau
		if trackAllowed(h, findGame(), rect{px, py, px + W, py + H}) {
			trPin = false
		} else if !trPin {
			icon = true
		}
	}
	if icon {
		W, H, _ = drawIcon(0, s, false)
		px, py = place(W, H)
		trOpen = false
	}
	if icon != trIcon {
		trIcon, force = icon, true
	}
	var r rect
	pWinRect.Call(h, uintptr(unsafe.Pointer(&r)))
	if v, _, _ := pVisible.Call(h); v == 0 || force || r != (rect{px, py, px + W, py + H}) {
		rd := 12 * s / 100
		rgn, _, _ := pRoundRgn.Call(0, 0, uintptr(W+1), uintptr(H+1), uintptr(rd), uintptr(rd))
		pSetRgn.Call(h, rgn, 1)
		pPos.Call(h, ^uintptr(0), uintptr(px), uintptr(py), uintptr(W), uintptr(H), 0x0010|0x0040)
		pInval.Call(h, 0, 0)
	}
}

func paintTrack(h, dc uintptr) {
	trMu.Lock()
	q := trNow
	trMu.Unlock()
	_, _, _, ht, _ := trackArea()
	var r rect
	pClient.Call(h, uintptr(unsafe.Pointer(&r)))
	mem, _, _ := pMemDC.Call(dc)
	bm, _, _ := pBitmap.Call(dc, uintptr(r.R), uintptr(r.B))
	old, _, _ := pSelect.Call(mem, bm)
	if trIcon {
		_, _, trHits = drawIcon(mem, trackScale(ht), true)
	} else {
		_, _, trHits = drawTrack(mem, q, trackScale(ht), true)
	}
	pBlt.Call(dc, 0, 0, uintptr(r.R), uintptr(r.B), mem, 0, 0, 0x00CC0020)
	pSelect.Call(mem, old)
	pDelObj.Call(bm)
	pDelDC.Call(mem)
}

func trackLoop() {
	runtime.LockOSThread()
	if gStart.Find() == nil {
		in := struct {
			Ver uint32
			_   uint32
			CB  uintptr
			A   int32
			B   int32
		}{Ver: 1}
		var tok uintptr
		gStart.Call(uintptr(unsafe.Pointer(&tok)), uintptr(unsafe.Pointer(&in)), 0)
	}
	name := u16("BesaceSuivi")
	cur, _, _ := pLoadCursor.Call(0, 32649) // main
	c := wndClass{Style: 8, Proc: syscall.NewCallback(trackProc), Name: name, Cursor: cur}
	c.Size = uint32(unsafe.Sizeof(c))
	pRegClass.Call(uintptr(unsafe.Pointer(&c)))
	// au-dessus | outil | superposé | jamais actif
	h, _, _ := pCreateWin.Call(0x8|0x80|0x80000|0x08000000, name, u16("Suivi de quête"), 0x80000000, 0, 0, 10, 10, 0, 0, 0, 0)
	trWin = h
	close(trUp)
	if h == 0 {
		return
	}
	pAlpha.Call(h, 0, 240, 2)
	pAffinity.Call(h, 0x11) // invisible dans nos propres captures
	pTimer.Call(h, 1, 400, 0)
	var m msg
	for {
		r, _, _ := pGetMsg.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		pDispatch.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func showTrack(q trackReq) trackRes {
	if !q.On && trWin == 0 {
		return trackRes{Game: findGame() != 0}
	}
	trOnce.Do(func() { go trackLoop() })
	<-trUp
	trMu.Lock()
	ev := trEv
	trEv = nil
	for _, e := range ev { // l'interface n'a pas encore pris ces gestes en compte
		if e.Kind == "sel" {
			q.Sel = min(e.V, len(q.List)-1)
		}
		if e.Kind == "min" {
			q.Min = e.V == 1
		}
		if e.Kind == "pos" {
			q.X, q.Y, q.Placed = e.X, e.Y, true
		}
	}
	trNow, trAt = q, time.Now()
	trMu.Unlock()
	pPostMsg.Call(trWin, wmTrack, 0, 0)
	return trackRes{Game: findGame() != 0, Events: ev}
}
