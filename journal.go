package main

// Journal : une ligne par évènement utile (démarrage, blocage, erreur, mise à jour), pour comprendre un problème après coup.
// Il reste sur le PC, dans le dossier de sauvegarde, et ne contient ni équipement, ni quêtes, ni image.

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var logMu sync.Mutex

// La fenêtre donne signe de vie chaque seconde : un long silence veut dire qu'elle est figée.
var beatAt atomic.Int64

func beat() {
	now := time.Now().UnixMilli()
	if last := beatAt.Swap(now); last > 0 && now-last > 6000 && now-last < 600000 {
		logf("la fenêtre n'a pas répondu pendant %.0f s", float64(now-last)/1000)
	}
}

func logPath() string { return filepath.Join(dataDir, "journal.txt") }

func logf(format string, a ...any) {
	line := strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' {
			return ' '
		}
		return r
	}, fmt.Sprintf(format, a...))
	if len(line) > 600 {
		line = strings.ToValidUTF8(line[:600], "") + "…"
	}
	logMu.Lock()
	defer logMu.Unlock()
	p := logPath()
	if st, err := os.Stat(p); err == nil && st.Size() > 512<<10 { // au-delà de 512 Ko, on repart d'un fichier neuf et on garde l'ancien
		_ = os.Rename(p, strings.TrimSuffix(p, ".txt")+"-ancien.txt")
	}
	f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s  %s\r\n", time.Now().Format("2006-01-02 15:04:05"), line)
}

func startLog() {
	// Si l'app plante, Go écrit lui-même la cause ici.
	if f, err := os.OpenFile(filepath.Join(dataDir, "plantage.txt"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		if st, e := f.Stat(); e == nil && st.Size() > 512<<10 {
			_ = f.Truncate(0)
		}
		_ = debug.SetCrashOutput(f, debug.CrashOptions{})
		f.Close()
	}
	logf("--- La Besace %s démarre (%s, %d cœurs)", version, runtime.GOOS, runtime.NumCPU())
	go func() { // mémoire et tâches en cours, seulement si elles gonflent
		var top uint64 = 300 << 20
		for {
			time.Sleep(time.Minute)
			var m runtime.MemStats
			runtime.ReadMemStats(&m)
			if m.Sys > top || runtime.NumGoroutine() > 400 {
				logf("mémoire : %d Mo, %d tâches", m.Sys>>20, runtime.NumGoroutine())
				top = m.Sys + 200<<20
			}
		}
	}()
}

// watched note les demandes anormalement lentes et les erreurs internes, sans arrêter l'app.
func watched(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		t := time.Now()
		defer func() {
			if e := recover(); e != nil {
				logf("erreur interne pendant %s : %v %s", r.URL.Path, e, debug.Stack())
				http.Error(w, "erreur interne", 500)
			}
			if d := time.Since(t); d > 1500*time.Millisecond && !strings.HasSuffix(r.URL.Path, "/remote") && !strings.HasSuffix(r.URL.Path, "/icon") && !strings.HasSuffix(r.URL.Path, "/maj") {
				logf("lent : %s %s a pris %.1f s", r.Method, r.URL.Path, d.Seconds())
			}
		}()
		h(w, r)
	}
}
