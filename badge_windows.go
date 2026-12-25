//go:build windows

package main

// Pastilles posées sur les icônes de sorts. Fenêtre transparente : elle laisse passer tous les clics,
// ne prend jamais le focus et n'envoie rien au jeu. L'image est dessinée par l'interface de la Besace.

import (
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	pLayered = user32.NewProc("UpdateLayeredWindow")
	pDIB     = gdi32.NewProc("CreateDIBSection")

	bdMu    sync.Mutex
	bdPix   []byte // BGRA prémultiplié
	bdArea  [4]int32
	bdAt    time.Time
	bdNew   bool
	bdShown bool
	bdWin   uintptr
	bdOnce  sync.Once
	bdUp    = make(chan struct{})
	bdLast  [2]int32
)

const wmBadge = 0x8003

func badgeProc(h, m, w, l uintptr) uintptr {
	switch m {
	case 0x0021:
		return 3
	case 0x0084:
		return ^uintptr(0)
	case 0x0113, wmBadge:
		layoutBadges(h)
		return 0
	}
	r, _, _ := pDefProc.Call(h, m, w, l)
	return r
}

func layoutBadges(h uintptr) {
	bdMu.Lock()
	defer bdMu.Unlock()
	g := findGame()
	hide := func() {
		if bdShown {
			pShow.Call(h, 0)
			bdShown = false
		}
	}
	if len(bdPix) == 0 || g == 0 || time.Since(bdAt) > 5*time.Second {
		hide()
		return
	}
	x, y, _, _, ok := clientArea(g)
	if !ok {
		hide()
		return
	}
	at, size := point{x + bdArea[0], y + bdArea[1]}, point{bdArea[2], bdArea[3]}
	if !trackAllowed(h, g, rect{at.X, at.Y, at.X + size.X, at.Y + size.Y}) {
		hide()
		return
	}
	if bdShown && !bdNew && bdLast == [2]int32{at.X, at.Y} {
		return
	}
	dc, _, _ := pGetDC.Call(0)
	defer pReleaseDC.Call(0, dc)
	mem, _, _ := pMemDC.Call(dc)
	defer pDelDC.Call(mem)
	bi := bmpInfo{Size: 40, Width: size.X, Height: -size.Y, Planes: 1, Bits: 32}
	var bits unsafe.Pointer
	bm, _, _ := pDIB.Call(mem, uintptr(unsafe.Pointer(&bi)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
	if bm == 0 || bits == nil {
		return
	}
	defer pDelObj.Call(bm)
	copy(unsafe.Slice((*byte)(bits), len(bdPix)), bdPix)
	old, _, _ := pSelect.Call(mem, bm)
	blend, src := [4]byte{0, 0, 255, 1}, point{}
	r, _, _ := pLayered.Call(h, 0, uintptr(unsafe.Pointer(&at)), uintptr(unsafe.Pointer(&size)), mem, uintptr(unsafe.Pointer(&src)), 0, uintptr(unsafe.Pointer(&blend)), 2)
	pSelect.Call(mem, old)
	if r == 0 {
		return
	}
	bdNew, bdLast = false, [2]int32{at.X, at.Y}
	pPos.Call(h, ^uintptr(0), 0, 0, 0, 0, 0x0001|0x0002|0x0010|0x0040)
	bdShown = true
}

func badgeLoop() {
	runtime.LockOSThread()
	name := u16("BesacePastilles")
	c := wndClass{Proc: syscall.NewCallback(badgeProc), Name: name}
	c.Size = uint32(unsafe.Sizeof(c))
	pRegClass.Call(uintptr(unsafe.Pointer(&c)))
	// au-dessus | clics au travers | outil | superposé | jamais actif
	h, _, _ := pCreateWin.Call(0x8|0x20|0x80|0x80000|0x08000000, name, u16("Pastilles des sorts"), 0x80000000, 0, 0, 10, 10, 0, 0, 0, 0)
	bdWin = h
	close(bdUp)
	if h == 0 {
		return
	}
	pAffinity.Call(h, 0x11) // invisible dans nos propres captures
	pTimer.Call(h, 1, 200, 0)
	var m msg
	for {
		r, _, _ := pGetMsg.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		pDispatch.Call(uintptr(unsafe.Pointer(&m)))
	}
}

// showBadges : nouvelle image (pix), ou simple signe de vie (pix nil) ; w nul efface tout.
func showBadges(pix []byte, x, y, w, h int) bool {
	if w <= 0 && bdWin == 0 {
		return findGame() != 0
	}
	bdOnce.Do(func() { go badgeLoop() })
	<-bdUp
	bdMu.Lock()
	bdAt = time.Now()
	if w <= 0 {
		bdPix = nil
	} else if pix != nil {
		bdPix, bdArea, bdNew = pix, [4]int32{int32(x), int32(y), int32(w), int32(h)}, true
	}
	bdMu.Unlock()
	pPostMsg.Call(bdWin, wmBadge, 0, 0)
	return findGame() != 0
}
