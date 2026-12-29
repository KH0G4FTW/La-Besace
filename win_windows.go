//go:build windows

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	pEnum    = user32.NewProc("EnumWindows")
	pText    = user32.NewProc("GetWindowTextW")
	pClass   = user32.NewProc("GetClassNameW")
	pVisible = user32.NewProc("IsWindowVisible")
	pIsWin   = user32.NewProc("IsWindow")
	pIconic  = user32.NewProc("IsIconic")
	pPos     = user32.NewProc("SetWindowPos")
	pRect    = user32.NewProc("GetWindowRect")
	pShow    = user32.NewProc("ShowWindow")
	pFore    = user32.NewProc("SetForegroundWindow")
	pGetEx   = user32.NewProc("GetWindowLongPtrW")
	pSetEx   = user32.NewProc("SetWindowLongPtrW")
	pAlpha   = user32.NewProc("SetLayeredWindowAttributes")
	pFlash   = user32.NewProc("FlashWindow")
	pHotkey  = user32.NewProc("RegisterHotKey")
	pGetMsg  = user32.NewProc("GetMessageW")
	pMsgBox  = user32.NewProc("MessageBoxW")
	pDpiCtx  = user32.NewProc("SetProcessDpiAwarenessContext")
	pDpiWin  = user32.NewProc("GetDpiForWindow")
	pMonitor = user32.NewProc("MonitorFromWindow")
	pMonInfo = user32.NewProc("GetMonitorInfoW")
	pExec    = shell32.NewProc("ShellExecuteW")

	wmu     sync.Mutex
	hwnd    uintptr
	top     bool
	hkOK    bool
	saved   *rect
	scans   int
	enumCB  = syscall.NewCallback(enumProc)
	enumHit uintptr
)

type rect struct{ L, T, R, B int32 }
type monInfo struct {
	Size     uint32
	Mon, Wrk rect
	Flags    uint32
}
type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	X, Y    int32
	_       uint32
}

const gwlExStyle = ^uintptr(19) // -20

func u16(s string) uintptr { p, _ := syscall.UTF16PtrFromString(s); return uintptr(unsafe.Pointer(p)) }

func enumProc(h, _ uintptr) uintptr {
	var t, c [128]uint16
	pText.Call(h, uintptr(unsafe.Pointer(&t[0])), 128)
	if syscall.UTF16ToString(t[:]) == "La Besace" {
		pClass.Call(h, uintptr(unsafe.Pointer(&c[0])), 128)
		if cl := syscall.UTF16ToString(c[:]); cl == "Chrome_WidgetWin_1" || (len(os.Getenv("BESACE_TEST")) > 0) {
			enumHit = h
			return 0
		}
	}
	return 1
}

// find renvoie la fenêtre de l'app (wmu doit être pris).
func find() uintptr {
	if hwnd != 0 {
		if ok, _, _ := pIsWin.Call(hwnd); ok != 0 {
			return hwnd
		}
		hwnd = 0
	}
	enumHit = 0
	pEnum.Call(enumCB, 0)
	hwnd = enumHit
	return hwnd
}

func hotkeyOK() bool { wmu.Lock(); defer wmu.Unlock(); return hkOK }
func isTop() bool    { wmu.Lock(); defer wmu.Unlock(); return top }

func setAlpha(h uintptr, op int) {
	if op < 35 {
		op = 35
	}
	if op > 100 {
		op = 100
	}
	ex, _, _ := pGetEx.Call(h, gwlExStyle)
	if op == 100 && ex&0x80000 == 0 {
		return
	}
	pSetEx.Call(h, gwlExStyle, ex|0x80000)
	pAlpha.Call(h, 0, uintptr(op*255/100), 2)
}

func applyWindow(p winReq) error {
	wmu.Lock()
	defer wmu.Unlock()
	h := find()
	if h == 0 {
		return errors.New("fenêtre introuvable : l'app est peut-être ouverte dans un navigateur classique")
	}
	if p.Flash {
		pFlash.Call(h, 1)
		return nil
	}
	if p.Op > 0 {
		setAlpha(h, p.Op)
	}
	if p.Compact != nil {
		compact(h, *p.Compact)
	}
	if p.Top != nil {
		top = *p.Top
		z := ^uintptr(1) // -2 : normale
		if top {
			z = ^uintptr(0) // -1 : toujours au-dessus
		}
		if ok, _, _ := pPos.Call(h, z, 0, 0, 0, 0, 0x0001|0x0002|0x0010); ok == 0 {
			return errors.New("Windows a refusé de placer la fenêtre au-dessus")
		}
	}
	return nil
}

func compact(h uintptr, on bool) {
	if !on {
		if saved != nil {
			r := saved
			saved = nil
			pPos.Call(h, 0, uintptr(r.L), uintptr(r.T), uintptr(r.R-r.L), uintptr(r.B-r.T), 0x0004|0x0010)
		}
		return
	}
	if saved != nil {
		return
	}
	pShow.Call(h, 9) // quitte le plein écran avant de réduire
	var r rect
	if ok, _, _ := pRect.Call(h, uintptr(unsafe.Pointer(&r))); ok == 0 {
		return
	}
	saved = &r
	dpi := uintptr(96)
	if pDpiWin.Find() == nil {
		if d, _, _ := pDpiWin.Call(h); d != 0 {
			dpi = d
		}
	}
	w, ht := int32(440*dpi/96), int32(640*dpi/96)
	x, y := r.R-w, r.T
	m, _, _ := pMonitor.Call(h, 2)
	mi := monInfo{}
	mi.Size = uint32(unsafe.Sizeof(mi))
	if ok, _, _ := pMonInfo.Call(m, uintptr(unsafe.Pointer(&mi))); ok != 0 {
		x, y = mi.Wrk.R-w-12, mi.Wrk.T+60
		if y+ht > mi.Wrk.B {
			ht = mi.Wrk.B - y
		}
	}
	pPos.Call(h, 0, uintptr(x), uintptr(y), uintptr(w), uintptr(ht), 0x0004|0x0010)
}

func showWindow() {
	wmu.Lock()
	defer wmu.Unlock()
	if h := find(); h != 0 {
		pShow.Call(h, 5)
		if ic, _, _ := pIconic.Call(h); ic != 0 {
			pShow.Call(h, 9)
		}
		pFore.Call(h)
	}
}

func toggleVisible() {
	wmu.Lock()
	defer wmu.Unlock()
	h := find()
	if h == 0 {
		return
	}
	v, _, _ := pVisible.Call(h)
	ic, _, _ := pIconic.Call(h)
	switch {
	case ic != 0:
		pShow.Call(h, 4)
	case v != 0:
		pShow.Call(h, 0)
	default:
		pShow.Call(h, 4) // affiche sans prendre la main sur le jeu
	}
}

func hotkeys() {
	runtime.LockOSThread()
	const mods = 0x0001 | 0x0002 | 0x4000 // Alt + Ctrl, sans répétition
	a, _, _ := pHotkey.Call(0, 1, mods, 'B')
	b, _, _ := pHotkey.Call(0, 2, mods, 'O')
	pHotkey.Call(0, 3, mods, 'S')
	wmu.Lock()
	hkOK = a != 0 && b != 0
	wmu.Unlock()
	var m msg
	for {
		r, _, _ := pGetMsg.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		if m.Message != 0x0312 {
			continue
		}
		if m.WParam == 1 {
			toggleVisible()
		} else if m.WParam == 3 {
			wmu.Lock()
			scans++
			wmu.Unlock()
		} else {
			on := !isTop()
			op := 100
			if on {
				op = overlayOpacity()
			}
			_ = applyWindow(winReq{Top: &on, Compact: &on, Op: op})
		}
	}
}

func openURL(u string) error {
	if r, _, _ := pExec.Call(0, u16("open"), u16(u), 0, 0, 1); r <= 32 {
		return errors.New("impossible d'ouvrir le navigateur")
	}
	return nil
}

func closeWindow() {
	wmu.Lock()
	h := find()
	wmu.Unlock()
	if h != 0 {
		pPostMsg.Call(h, 0x0010, 0, 0)
	}
}

func message(s string) { pMsgBox.Call(0, u16(s), u16("La Besace"), 0x40) }

func browser() string {
	if t := os.Getenv("BESACE_TEST"); t != "" {
		return t
	}
	for _, b := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LOCALAPPDATA")} {
		for _, p := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`, `BraveSoftware\Brave-Browser\Application\brave.exe`} {
			if b == "" {
				continue
			}
			if f := filepath.Join(b, p); exists(f) {
				return f
			}
		}
	}
	return ""
}

func exists(p string) bool { st, err := os.Stat(p); return err == nil && !st.IsDir() }

func run(u string) {
	if pDpiCtx.Find() == nil {
		pDpiCtx.Call(^uintptr(3)) // coordonnées exactes sur les écrans mis à l'échelle
	}
	go hotkeys()
	b := browser()
	if b == "" {
		_ = openURL(u)
		message("Edge et Chrome sont introuvables : la Besace s'est ouverte dans ton navigateur habituel, sans l'overlay.\n\nFerme ce message quand tu as fini de l'utiliser.")
		return
	}
	cmd := exec.Command(b, "--app="+u, "--user-data-dir="+filepath.Join(dataDir, "fenetre"), "--window-size=1240,860",
		"--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--disable-sync", "--disable-extensions",
		"--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
		"--autoplay-policy=no-user-gesture-required")
	if err := cmd.Start(); err != nil {
		message("La fenêtre n'a pas pu s'ouvrir : " + err.Error())
		return
	}
	go func() { _ = cmd.Wait() }()
	// L'app s'arrête quand sa fenêtre est fermée.
	seen, gone := false, 0
	for i := 0; ; i++ {
		select {
		case <-quitNow:
			time.Sleep(400 * time.Millisecond)
			return
		case <-time.After(time.Second):
		}
		wmu.Lock()
		h := find()
		wmu.Unlock()
		if h != 0 {
			seen, gone = true, 0
			continue
		}
		gone++
		if seen && gone >= 3 {
			time.Sleep(500 * time.Millisecond)
			return
		}
		if !seen && gone >= 60 {
			message("La fenêtre de la Besace ne s'est pas ouverte. Relance l'app, et vérifie que Microsoft Edge fonctionne.")
			return
		}
	}
}

// ---- capture de l'image affichée par la fenêtre Dofus. Uniquement des pixels de l'écran :
// aucun accès au processus du jeu, aucune touche ni aucun clic envoyés.
var (
	gdi32       = syscall.NewLazyDLL("gdi32.dll")
	pCursor     = user32.NewProc("GetCursorPos")
	pFromPt     = user32.NewProc("WindowFromPoint")
	pAncestor   = user32.NewProc("GetAncestor")
	pClient     = user32.NewProc("GetClientRect")
	pToScreen   = user32.NewProc("ClientToScreen")
	pGetDC      = user32.NewProc("GetDC")
	pReleaseDC  = user32.NewProc("ReleaseDC")
	pMemDC      = gdi32.NewProc("CreateCompatibleDC")
	pBitmap     = gdi32.NewProc("CreateCompatibleBitmap")
	pSelect     = gdi32.NewProc("SelectObject")
	pBlt        = gdi32.NewProc("BitBlt")
	pDIBits     = gdi32.NewProc("GetDIBits")
	pDelObj     = gdi32.NewProc("DeleteObject")
	pDelDC      = gdi32.NewProc("DeleteDC")
	reDofus     = regexp.MustCompile(`(?i)dofus| - \d+\.\d+\.\d+`)
	shotMu      sync.Mutex
	lastGameWin uintptr
)

type point struct{ X, Y int32 }

func scanAsked() int { wmu.Lock(); defer wmu.Unlock(); return scans }

func gameUnder(p point) uintptr {
	h, _, _ := pFromPt.Call(uintptr(uint32(p.X)) | uintptr(uint32(p.Y))<<32)
	if h == 0 {
		return 0
	}
	if r, _, _ := pAncestor.Call(h, 2); r != 0 {
		h = r
	}
	if !isGame(h) {
		return 0
	}
	return h
}

func isGame(h uintptr) bool {
	var t, c [256]uint16
	pClass.Call(h, uintptr(unsafe.Pointer(&c[0])), 256)
	pText.Call(h, uintptr(unsafe.Pointer(&t[0])), 256)
	return syscall.UTF16ToString(c[:]) == "UnityWndClass" && reDofus.MatchString(syscall.UTF16ToString(t[:]))
}

func clientArea(h uintptr) (x, y, w, ht int32, ok bool) {
	var r rect
	var o point
	a, _, _ := pClient.Call(h, uintptr(unsafe.Pointer(&r)))
	b, _, _ := pToScreen.Call(h, uintptr(unsafe.Pointer(&o)))
	return o.X, o.Y, r.R, r.B, a != 0 && b != 0 && r.R > 200 && r.B > 200
}

func gameCursor() cursorInfo {
	fg, _, _ := pForeground.Call()
	front := fg != 0 && isGame(fg)
	var p point
	if ok, _, _ := pCursor.Call(uintptr(unsafe.Pointer(&p))); ok == 0 {
		return cursorInfo{F: front}
	}
	h := gameUnder(p)
	if h == 0 {
		return cursorInfo{F: front}
	}
	x, y, w, ht, ok := clientArea(h)
	if !ok {
		return cursorInfo{F: front}
	}
	shotMu.Lock()
	lastGameWin = h
	shotMu.Unlock()
	return cursorInfo{OK: true, F: front, X: int(p.X - x), Y: int(p.Y - y), W: int(w), H: int(ht)}
}

type bmpInfo struct {
	Size          uint32
	Width, Height int32
	Planes, Bits  uint16
	Comp, Image   uint32
	PX, PY        int32
	Used, Imp     uint32
	_             [4]uint32
}

// shotGame photographie la fenêtre du jeu, ou la zone demandée ; renvoie aussi la taille totale.
func shotGame(z [4]int) ([]byte, int, int, int, int, error) {
	findGame()
	shotMu.Lock()
	defer shotMu.Unlock()
	none := errors.New("je ne trouve pas la fenêtre de Dofus : lance le jeu et connecte ton personnage")
	if lastGameWin == 0 {
		return nil, 0, 0, 0, 0, none
	}
	if ok, _, _ := pIsWin.Call(lastGameWin); ok == 0 {
		lastGameWin = 0
		return nil, 0, 0, 0, 0, none
	}
	x, y, w, h, ok := clientArea(lastGameWin)
	if !ok || w > 8000 || h > 5000 {
		return nil, 0, 0, 0, 0, none
	}
	fw, fh := w, h
	if z[2] > 0 && z[3] > 0 {
		zx, zy := max(0, min(int32(z[0]), w-1)), max(0, min(int32(z[1]), h-1))
		x, y, w, h = x+zx, y+zy, min(int32(z[2]), w-zx), min(int32(z[3]), h-zy)
	}
	bad := errors.New("Windows a refusé la capture d'écran")
	dc, _, _ := pGetDC.Call(0)
	if dc == 0 {
		return nil, 0, 0, 0, 0, bad
	}
	defer pReleaseDC.Call(0, dc)
	mem, _, _ := pMemDC.Call(dc)
	defer pDelDC.Call(mem)
	bm, _, _ := pBitmap.Call(dc, uintptr(w), uintptr(h))
	if mem == 0 || bm == 0 {
		return nil, 0, 0, 0, 0, bad
	}
	defer pDelObj.Call(bm)
	old, _, _ := pSelect.Call(mem, bm)
	done, _, _ := pBlt.Call(mem, 0, 0, uintptr(w), uintptr(h), dc, uintptr(x), uintptr(y), 0x00CC0020)
	pSelect.Call(mem, old)
	if done == 0 {
		return nil, 0, 0, 0, 0, bad
	}
	buf := make([]byte, int(w)*int(h)*4)
	bi := bmpInfo{Size: 40, Width: w, Height: -h, Planes: 1, Bits: 32}
	if n, _, _ := pDIBits.Call(mem, bm, 0, uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&bi)), 0); n == 0 {
		return nil, 0, 0, 0, 0, bad
	}
	return buf, int(w), int(h), int(fw), int(fh), nil
}
