//go:build windows

package main

// Bandeau de consigne affiché au-dessus de Dofus. Il ne prend jamais le focus, laisse passer les clics,
// et n'envoie rien au jeu : c'est le joueur qui appuie sur les touches.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	pRegClass  = user32.NewProc("RegisterClassExW")
	pCreateWin = user32.NewProc("CreateWindowExW")
	pDefProc   = user32.NewProc("DefWindowProcW")
	pDispatch  = user32.NewProc("DispatchMessageW")
	pPostMsg   = user32.NewProc("PostMessageW")
	pBegin     = user32.NewProc("BeginPaint")
	pEnd       = user32.NewProc("EndPaint")
	pInval     = user32.NewProc("InvalidateRect")
	pFill      = user32.NewProc("FillRect")
	pDrawText  = user32.NewProc("DrawTextW")
	pSetRgn    = user32.NewProc("SetWindowRgn")
	pAffinity  = user32.NewProc("SetWindowDisplayAffinity")
	pTimer     = user32.NewProc("SetTimer")
	pLayout    = user32.NewProc("GetKeyboardLayout")
	pMapKey    = user32.NewProc("MapVirtualKeyExW")
	pBrush     = gdi32.NewProc("CreateSolidBrush")
	pFont      = gdi32.NewProc("CreateFontW")
	pTextCol   = gdi32.NewProc("SetTextColor")
	pBkMode    = gdi32.NewProc("SetBkMode")
	pRoundRgn  = gdi32.NewProc("CreateRoundRectRgn")
	pFillRgn   = gdi32.NewProc("FillRgn")

	hintMu   sync.Mutex
	hintNow  hintReq
	hintAt   time.Time
	hintWin  uintptr
	hintOnce sync.Once
	hintUp   = make(chan struct{})
	gameHit  uintptr
	gameCB   = syscall.NewCallback(gameProc)
)

const (
	wmHint = 0x8001
	wmCopy = 0x8002 // l : montant à copier
)

func gameProc(h, _ uintptr) uintptr {
	if v, _, _ := pVisible.Call(h); v == 0 {
		return 1
	}
	if ic, _, _ := pIconic.Call(h); ic == 0 && isGame(h) {
		gameHit = h
		return 0
	}
	return 1
}

// findGame repère la fenêtre Dofus, même si la souris est ailleurs.
func findGame() uintptr {
	shotMu.Lock()
	defer shotMu.Unlock()
	if lastGameWin != 0 {
		ok, _, _ := pIsWin.Call(lastGameWin)
		ic, _, _ := pIconic.Call(lastGameWin)
		if ok != 0 && ic == 0 {
			return lastGameWin
		}
	}
	gameHit = 0
	pEnum.Call(gameCB, 0)
	lastGameWin = gameHit
	return gameHit
}

type wndClass struct {
	Size, Style            uint32
	Proc                   uintptr
	A, B                   int32
	Inst, Icon, Cursor, Bg uintptr
	Menu, Name, Small      uintptr
}

func textSize(dc uintptr, s string, font uintptr) (int32, int32) {
	old, _, _ := pSelect.Call(dc, font)
	var r rect
	u, _ := syscall.UTF16FromString(s)
	pDrawText.Call(dc, uintptr(unsafe.Pointer(&u[0])), ^uintptr(0), uintptr(unsafe.Pointer(&r)), 0x400|0x20|0x800)
	pSelect.Call(dc, old)
	return r.R, r.B
}

func text(dc uintptr, s string, font uintptr, r rect, col uint32, flags uintptr) {
	old, _, _ := pSelect.Call(dc, font)
	pTextCol.Call(dc, uintptr(col))
	u, _ := syscall.UTF16FromString(s)
	pDrawText.Call(dc, uintptr(unsafe.Pointer(&u[0])), ^uintptr(0), uintptr(unsafe.Pointer(&r)), flags|0x20|0x800)
	pSelect.Call(dc, old)
}

func font(px int32, weight uintptr) uintptr {
	f, _, _ := pFont.Call(uintptr(-px), 0, 0, 0, weight, 0, 0, 0, 1, 0, 0, 5, 0, u16("Segoe UI"))
	return f
}

func hintProc(h, m, w, l uintptr) uintptr {
	switch m {
	case 0x0021: // un clic ne doit jamais activer le bandeau
		return 3
	case 0x0084: // ni l'attraper
		return ^uintptr(0)
	case 0x0113: // plus de nouvelles du scan : on disparaît
		hintMu.Lock()
		stale := time.Since(hintAt) > 6*time.Second
		hintMu.Unlock()
		if stale {
			pShow.Call(h, 0)
		}
		return 0
	case wmCopy: // le presse-papiers se remplit depuis le fil de cette fenêtre, et seulement quand le joueur est dans Dofus
		if f, _, _ := pForeground.Call(); f == 0 || !isGame(f) || !copyText(h, strconv.Itoa(int(l))) {
			return 0
		}
		return 1
	case wmHint:
		layoutHint(h)
		return 0
	case 0x000F:
		var ps [128]byte
		dc, _, _ := pBegin.Call(h, uintptr(unsafe.Pointer(&ps[0])))
		paintHint(h, dc)
		pEnd.Call(h, uintptr(unsafe.Pointer(&ps[0])))
		return 0
	}
	r, _, _ := pDefProc.Call(h, m, w, l)
	return r
}

type hintBox struct{ s, w, h, keyW, keyH, titleH int32 }

func measureHint(dc uintptr, q hintReq, clientH int32) hintBox {
	s := clientH * 100 / 1080 // échelle en %, 100 en 1080p
	if s < 90 {
		s = 90
	}
	if s > 200 {
		s = 200
	}
	ft, fs, fk := font(22*s/100, 700), font(16*s/100, 400), font(24*s/100, 700)
	defer pDelObj.Call(ft)
	defer pDelObj.Call(fs)
	defer pDelObj.Call(fk)
	tw, th := textSize(dc, q.Title, ft)
	sw, sh := textSize(dc, q.Sub, fs)
	b := hintBox{s: s, titleH: th}
	if q.Key != "" {
		kw, kh := textSize(dc, q.Key, fk)
		b.keyW, b.keyH = kw+28*s/100, kh+12*s/100
		if b.keyW < b.keyH {
			b.keyW = b.keyH
		}
	}
	b.w = max(tw, sw) + 40*s/100
	if b.keyW > 0 {
		b.w += b.keyW + 16*s/100
	}
	b.h = max(th+sh+4*s/100, b.keyH) + 28*s/100
	return b
}

func layoutHint(h uintptr) {
	hintMu.Lock()
	q := hintNow
	hintMu.Unlock()
	g := findGame()
	if q.Title == "" || g == 0 {
		pShow.Call(h, 0)
		return
	}
	x, y, w, ht, ok := clientArea(g)
	if !ok {
		pShow.Call(h, 0)
		return
	}
	dc, _, _ := pGetDC.Call(h)
	b := measureHint(dc, q, ht)
	pReleaseDC.Call(h, dc)
	r := 14 * b.s / 100
	rgn, _, _ := pRoundRgn.Call(0, 0, uintptr(b.w+1), uintptr(b.h+1), uintptr(r), uintptr(r))
	pSetRgn.Call(h, rgn, 1)
	pInval.Call(h, 0, 1)
	pPos.Call(h, ^uintptr(0), uintptr(x+(w-b.w)/2), uintptr(y+ht*7/100), uintptr(b.w), uintptr(b.h), 0x0010|0x0040)
}

func paintHint(h, dc uintptr) {
	hintMu.Lock()
	q := hintNow
	hintMu.Unlock()
	g := findGame()
	_, _, _, ht, ok := clientArea(g)
	if !ok {
		ht = 1080
	}
	b := measureHint(dc, q, ht)
	fill := func(col uintptr, r rect, round int32) {
		br, _, _ := pBrush.Call(col)
		rg, _, _ := pRoundRgn.Call(uintptr(r.L), uintptr(r.T), uintptr(r.R+1), uintptr(r.B+1), uintptr(round), uintptr(round))
		pFillRgn.Call(dc, rg, br)
		pDelObj.Call(rg)
		pDelObj.Call(br)
	}
	s := func(n int32) int32 { return n * b.s / 100 }
	bar, ink := uintptr(0x49B9E9), uint32(0xE6F2F0) // or des kamas, en BGR
	if q.Done {
		bar = 0x6ACC8C
	}
	fill(0x2F3122, rect{0, 0, b.w, b.h}, s(14))
	fill(bar, rect{0, b.h - s(5), b.w, b.h}, 0)
	pBkMode.Call(dc, 1)
	ft, fs, fk := font(s(22), 700), font(s(16), 400), font(s(24), 700)
	defer pDelObj.Call(ft)
	defer pDelObj.Call(fs)
	defer pDelObj.Call(fk)
	left := s(20)
	if b.keyW > 0 {
		t := (b.h - s(5) - b.keyH) / 2
		fill(0xE6F2F0, rect{left, t, left + b.keyW, t + b.keyH}, s(10))
		text(dc, q.Key, fk, rect{left, t, left + b.keyW, t + b.keyH}, 0x2F3122, 1|4)
		left += b.keyW + s(16)
	}
	top := s(11)
	if q.Sub == "" {
		top = (b.h - s(5) - b.titleH) / 2
	}
	text(dc, q.Title, ft, rect{left, top, b.w, b.h}, ink, 0)
	if q.Sub != "" {
		text(dc, q.Sub, fs, rect{left, top + b.titleH + s(2), b.w, b.h}, 0xB4BEAD, 0)
	}
}

func hintLoop() {
	runtime.LockOSThread()
	name := u16("BesaceConsigne")
	c := wndClass{Proc: syscall.NewCallback(hintProc), Name: name}
	c.Size = uint32(unsafe.Sizeof(c))
	pRegClass.Call(uintptr(unsafe.Pointer(&c)))
	// au-dessus | transparent aux clics | outil | superposé | jamais actif
	h, _, _ := pCreateWin.Call(0x8|0x20|0x80|0x80000|0x08000000, name, u16("Consigne"), 0x80000000, 0, 0, 10, 10, 0, 0, 0, 0)
	hintWin = h
	close(hintUp)
	if h == 0 {
		return
	}
	pAlpha.Call(h, 0, 242, 2)
	pAffinity.Call(h, 0x11) // notre bandeau n'apparaît pas dans nos propres captures
	pTimer.Call(h, 1, 1000, 0)
	var m msg
	for {
		r, _, _ := pGetMsg.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		pDispatch.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func showHint(q hintReq) bool {
	hintOnce.Do(func() { go hintLoop() })
	<-hintUp
	hintMu.Lock()
	hintNow, hintAt = q, time.Now()
	hintMu.Unlock()
	pPostMsg.Call(hintWin, wmHint, 0, 0)
	return findGame() != 0
}

// copyPrice copie un montant, rien d'autre. Le coller dans Dofus et mettre en vente reste au joueur.
func copyPrice(n int) bool {
	hintOnce.Do(func() { go hintLoop() })
	<-hintUp
	r, _, _ := pSendMsg.Call(hintWin, wmCopy, 0, uintptr(n))
	return r == 1
}

// ---- raccourcis personnalisés : lecture seule du fichier de réglages de Dofus
var scanCodes = map[string]uintptr{"q": 16, "w": 17, "e": 18, "r": 19, "t": 20, "y": 21, "u": 22, "i": 23, "o": 24, "p": 25, "leftBracket": 26, "rightBracket": 27,
	"a": 30, "s": 31, "d": 32, "f": 33, "g": 34, "h": 35, "j": 36, "k": 37, "l": 38, "semicolon": 39, "quote": 40, "backquote": 41, "backslash": 43,
	"z": 44, "x": 45, "c": 46, "v": 47, "b": 48, "n": 49, "m": 50, "comma": 51, "period": 52, "slash": 53, "minus": 12, "equals": 13,
	"1": 2, "2": 3, "3": 4, "4": 5, "5": 6, "6": 7, "7": 8, "8": 9, "9": 10, "0": 11}

var keyNames = map[string]string{"tab": "Tab", "space": "Espace", "enter": "Entrée", "escape": "Échap", "backspace": "Retour", "delete": "Suppr", "insert": "Inser", "home": "Origine", "end": "Fin",
	"pageUp": "Page préc.", "pageDown": "Page suiv.", "leftShift": "Maj", "rightShift": "Maj droite", "leftCtrl": "Ctrl", "rightCtrl": "Ctrl droite", "leftAlt": "Alt", "rightAlt": "Alt Gr", "capsLock": "Verr. maj",
	"upArrow": "Flèche haut", "downArrow": "Flèche bas", "leftArrow": "Flèche gauche", "rightArrow": "Flèche droite"}

// Dofus note la position de la touche sur un clavier américain : on la traduit vers le clavier utilisé.
func keyLabel(path string) string {
	k := path[strings.LastIndex(path, "/")+1:]
	if n, ok := keyNames[k]; ok {
		return n
	}
	if sc, ok := scanCodes[k]; ok {
		hkl, _, _ := pLayout.Call(0)
		if vk, _, _ := pMapKey.Call(sc, 1, hkl); vk != 0 {
			if ch, _, _ := pMapKey.Call(vk, 2, hkl); ch&0xFFFF > 32 {
				return strings.ToUpper(string(rune(ch & 0xFFFF)))
			}
		}
	}
	return strings.ToUpper(k)
}

func gameKeys() map[string]string {
	out := map[string]string{}
	home, err := os.UserHomeDir()
	if err != nil {
		return out
	}
	b, err := os.ReadFile(filepath.Join(home, "AppData", "LocalLow", "Ankama", "Dofus", "RELEASE", "Shared", "dofus.json"))
	if err != nil {
		return out
	}
	var f struct {
		B struct{ Value string } `json:"bindingOverrides"`
	}
	var l struct {
		Bindings []struct{ Action, Path string }
	}
	if json.Unmarshal([]byte(strings.TrimPrefix(string(b), "\ufeff")), &f) != nil || json.Unmarshal([]byte(f.B.Value), &l) != nil {
		return out
	}
	mods := map[string]bool{"leftShift": true, "leftCtrl": true, "leftAlt": true, "rightShift": true, "rightCtrl": true, "rightAlt": true, "shift": true, "ctrl": true, "alt": true}
	for _, x := range l.Bindings {
		if !strings.HasPrefix(x.Path, "<Keyboard>/") {
			continue
		}
		n := keyLabel(x.Path)
		if old := out[x.Action]; old != "" { // combinaison : le modificateur est listé à part
			if mods[x.Path[len("<Keyboard>/"):]] {
				n = n + "+" + old
			} else {
				n = old + "+" + n
			}
		}
		out[x.Action] = n
	}
	return out
}
