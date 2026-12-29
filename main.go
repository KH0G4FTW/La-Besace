// La Besace : boîte à outils pour Dofus. Petit serveur local + fenêtre Edge en mode application.
// Ne lit pas le jeu, ne le modifie pas, n'envoie aucune touche ni aucun clic.
package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

//go:embed version.txt
var versionTxt string

var version = strings.TrimSpace(versionTxt)

const (
	addr    = "127.0.0.1:47821"
	maxBody = 32 << 20
)

var (
	token   string
	dataDir string
	mu      sync.Mutex
	client  = &http.Client{Timeout: 90 * time.Second}
)

// Seules adresses que l'app peut interroger.
var remotes = map[string]string{
	"version":     "https://api.dofusdu.de/dofus3/v1/meta/version",
	"equipment":   "https://api.dofusdu.de/dofus3/v1/fr/items/equipment/all",
	"sets":        "https://api.dofusdu.de/dofus3/v1/fr/sets/all",
	"resources":   "https://api.dofusdu.de/dofus3/v1/fr/items/resources/all",
	"consumables": "https://api.dofusdu.de/dofus3/v1/fr/items/consumables/all",
	"almanax":     "https://api.dofusdu.de/dofus3/v1/fr/almanax?range[size]=7",
}

func writeAtomic(name string, b []byte) error {
	mu.Lock()
	defer mu.Unlock()
	p := filepath.Join(dataDir, name)
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	if old, err := os.ReadFile(p); err == nil && json.Valid(old) {
		_ = os.WriteFile(p+".bak", old, 0o600)
	}
	return os.Rename(tmp, p)
}

func readValid(name string) []byte {
	mu.Lock()
	defer mu.Unlock()
	for _, n := range []string{name, name + ".bak"} {
		if b, err := os.ReadFile(filepath.Join(dataDir, n)); err == nil && json.Valid(b) {
			return b
		}
	}
	return nil
}

func fail(w http.ResponseWriter, code int, err error) { http.Error(w, err.Error(), code) }

func body(r *http.Request) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r.Body, maxBody+1))
	if err != nil {
		return nil, err
	}
	if len(b) > maxBody || !json.Valid(b) {
		return nil, errors.New("données illisibles")
	}
	return b, nil
}

func sendJSON(w http.ResponseWriter, b []byte) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(b)
}

func apiHandler(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("X-Besace") != token {
		fail(w, 403, errors.New("accès refusé"))
		return
	}
	switch r.Method + " " + strings.TrimPrefix(r.URL.Path, "/api/") {
	case "GET state":
		if b := readValid("state.json"); b != nil {
			sendJSON(w, b)
		} else {
			sendJSON(w, []byte("null"))
		}
	case "PUT state":
		b, err := body(r)
		if err == nil {
			err = writeAtomic("state.json", b)
		}
		if err != nil {
			fail(w, 500, err)
		}
	case "PUT data":
		b, err := body(r)
		if err == nil {
			err = writeAtomic("data-dofus3.json", b)
		}
		if err != nil {
			fail(w, 500, err)
		}
	case "GET info":
		beat()
		b, _ := json.Marshal(map[string]any{"version": version, "hotkey": hotkeyOK(), "top": isTop(), "scan": scanAsked(), "relance": len(os.Args) > 1 && os.Args[1] == "-relance"})
		sendJSON(w, b)
	case "POST journal": // lignes notées par l'interface
		var l []string
		if b, err := body(r); err != nil || len(b) > 20000 || json.Unmarshal(b, &l) != nil || len(l) > 40 {
			fail(w, 400, errors.New("journal illisible"))
			return
		}
		for _, x := range l {
			logf("%s", x)
		}
	case "GET journal":
		b, _ := os.ReadFile(logPath())
		if len(b) > 40000 {
			b = b[len(b)-40000:]
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write(bytes.ToValidUTF8(b, nil))
	case "POST journal/ouvrir":
		if err := openURL(dataDir); err != nil {
			fail(w, 500, err)
		}
	case "GET maj":
		b, _ := json.Marshal(getUpd())
		sendJSON(w, b)
	case "POST maj":
		checkUpdate()
	case "POST maj/relance":
		if err := relaunch(); err != nil {
			fail(w, 409, err)
		}
	case "GET keys":
		b, _ := json.Marshal(gameKeys())
		sendJSON(w, b)
	case "POST hint":
		var q hintReq
		b, err := body(r)
		if err != nil || json.Unmarshal(b, &q) != nil || len(q.Title) > 200 || len(q.Sub) > 300 || len(q.Key) > 60 {
			fail(w, 400, errors.New("consigne illisible"))
			return
		}
		o, _ := json.Marshal(map[string]bool{"game": showHint(q)})
		sendJSON(w, o)
	case "POST copie": // un prix à coller dans l'hôtel de vente : un nombre, jamais du texte
		var q struct {
			N int `json:"n"`
		}
		b, err := body(r)
		if err != nil || json.Unmarshal(b, &q) != nil || q.N < 1 || q.N > 2000000000 {
			fail(w, 400, errors.New("prix illisible"))
			return
		}
		o, _ := json.Marshal(map[string]bool{"ok": copyPrice(q.N)})
		sendJSON(w, o)
	case "POST suivi":
		var q trackReq
		b, err := body(r)
		if err != nil || json.Unmarshal(b, &q) != nil || len(q.List) > 40 || len(b) > 20000 {
			fail(w, 400, errors.New("suivi illisible"))
			return
		}
		o, _ := json.Marshal(showTrack(q))
		sendJSON(w, o)
	case "PUT pastilles": // z=x,y,l,h ; corps : image BGRA, vide pour un simple signe de vie, l nul pour effacer
		var z [4]int
		if n, _ := fmt.Sscanf(r.URL.Query().Get("z"), "%d,%d,%d,%d", &z[0], &z[1], &z[2], &z[3]); n != 4 || z[2] < 0 || z[3] < 0 || z[2] > 4000 || z[3] > 2000 {
			fail(w, 400, errors.New("zone illisible"))
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 4000*2000*4+1))
		if err != nil || len(b) != 0 && len(b) != z[2]*z[3]*4 {
			fail(w, 400, errors.New("image illisible"))
			return
		}
		if len(b) == 0 {
			b = nil
		}
		o, _ := json.Marshal(map[string]bool{"game": showBadges(b, z[0], z[1], z[2], z[3])})
		sendJSON(w, o)
	case "GET cursor":
		b, _ := json.Marshal(gameCursor())
		sendJSON(w, b)
	case "GET shot":
		// r=x,y,l,h : une zone de la fenêtre du jeu seulement
		var z [4]int
		if v := r.URL.Query().Get("r"); v != "" {
			if n, _ := fmt.Sscanf(v, "%d,%d,%d,%d", &z[0], &z[1], &z[2], &z[3]); n != 4 {
				fail(w, 400, errors.New("zone illisible"))
				return
			}
		}
		px, iw, ih, fw, fh, err := shotGame(z)
		if err != nil {
			fail(w, 409, err)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Size", fmt.Sprintf("%d %d", iw, ih))
		w.Header().Set("X-Full", fmt.Sprintf("%d %d", fw, fh))
		_, _ = w.Write(px)
	case "PUT diag": // image gardée sur le PC, à côté de l'app, quand une infobulle est illisible
		b, err := io.ReadAll(io.LimitReader(r.Body, maxBody))
		if err != nil || !strings.HasPrefix(string(b), "\x89PNG") {
			fail(w, 400, errors.New("image illisible"))
			return
		}
		if exe, err := os.Executable(); err == nil {
			_ = os.WriteFile(filepath.Join(filepath.Dir(exe), "diagnostic.png"), b, 0o644)
		}
	case "GET icon":
		n, err := strconv.Atoi(r.URL.Query().Get("g"))
		if err != nil || n <= 0 {
			fail(w, 400, errors.New("icône inconnue"))
			return
		}
		b, err := icon(n)
		if err != nil {
			fail(w, 502, err)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(b)
	case "GET remote":
		u, ok := remotes[r.URL.Query().Get("what")]
		if !ok {
			fail(w, 404, errors.New("source inconnue"))
			return
		}
		req, _ := http.NewRequest("GET", u, nil)
		req.Header.Set("User-Agent", "LaBesace/"+version)
		res, err := client.Do(req)
		if err != nil {
			fail(w, 502, errors.New("connexion impossible"))
			return
		}
		defer res.Body.Close()
		b, err := io.ReadAll(io.LimitReader(res.Body, 2*maxBody))
		if err != nil || res.StatusCode != 200 || !json.Valid(b) {
			fail(w, 502, fmt.Errorf("le service de données a répondu %d", res.StatusCode))
			return
		}
		sendJSON(w, b)
	case "POST window":
		var p winReq
		if b, err := body(r); err != nil || json.Unmarshal(b, &p) != nil {
			fail(w, 400, errors.New("demande illisible"))
			return
		}
		if err := applyWindow(p); err != nil {
			fail(w, 500, err)
		}
	case "POST open":
		var p struct{ URL string }
		b, err := body(r)
		if err != nil || json.Unmarshal(b, &p) != nil {
			fail(w, 400, errors.New("adresse illisible"))
			return
		}
		if u, err := url.Parse(p.URL); err != nil || u.Scheme != "https" || u.Host != "playekar.com" {
			fail(w, 400, errors.New("adresse non autorisée"))
			return
		}
		if err := openURL(p.URL); err != nil {
			fail(w, 500, err)
		}
	default:
		fail(w, 404, errors.New("inconnu"))
	}
}

type winReq struct {
	Top     *bool `json:"top"`
	Compact *bool `json:"compact"`
	Op      int   `json:"op"`
	Flash   bool  `json:"flash"`
}

func handler() http.Handler {
	sub, _ := fs.Sub(webFS, "web")
	files := http.FileServer(http.FS(sub))
	mux := http.NewServeMux()
	mux.HandleFunc("/api/", watched(apiHandler))
	mux.HandleFunc("/ping", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("besace"))
		if getUpd().State == "pret" { // le joueur relance l'app alors qu'une version l'attend : on passe dessus
			go func() { time.Sleep(200 * time.Millisecond); _ = relaunch() }()
			return
		}
		showWindow()
	})
	mux.HandleFunc("/data-dofus3.json", func(w http.ResponseWriter, r *http.Request) {
		// La copie mise à jour passe avant celle livrée avec l'app.
		if b := readValid("data-dofus3.json"); b != nil && newer(b) {
			sendJSON(w, b)
			return
		}
		files.ServeHTTP(w, r)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			b, _ := fs.ReadFile(sub, "index.html")
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(bytes.ReplaceAll(b, []byte("{{TOKEN}}"), []byte(token)))
			return
		}
		files.ServeHTTP(w, r)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr { // bloque les sites qui se feraient passer pour l'app
			fail(w, 403, errors.New("accès refusé"))
			return
		}
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://api.dofusdu.de; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	})
}

func newer(b []byte) bool {
	var c, e struct{ V string }
	f, err := webFS.ReadFile("web/data-dofus3.json")
	if err != nil || json.Unmarshal(b, &c) != nil || json.Unmarshal(f, &e) != nil {
		return false
	}
	return cmpVer(c.V, e.V) >= 0
}

func cmpVer(a, b string) int {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(x) || i < len(y); i++ {
		var p, q int
		if i < len(x) {
			_, _ = fmt.Sscan(x[i], &p)
		}
		if i < len(y) {
			_, _ = fmt.Sscan(y[i], &q)
		}
		if p != q {
			return p - q
		}
	}
	return 0
}

func main() {
	base, err := os.UserConfigDir()
	if err != nil {
		base = os.TempDir()
	}
	dataDir = filepath.Join(base, "LaBesace")
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		message("La Besace ne peut pas créer son dossier de sauvegarde : " + err.Error())
		return
	}
	t := make([]byte, 24)
	if _, err := rand.Read(t); err != nil {
		return
	}
	token = hex.EncodeToString(t)
	ln, err := net.Listen("tcp", addr)
	for i := 0; err != nil && i < 60 && len(os.Args) > 1 && os.Args[1] == "-relance"; i++ { // après une mise à jour : l'ancienne version se ferme
		time.Sleep(250 * time.Millisecond)
		ln, err = net.Listen("tcp", addr)
	}
	if err != nil {
		// Déjà lancée : on ramène la fenêtre existante.
		c := http.Client{Timeout: 3 * time.Second}
		if r, e := c.Get("http://" + addr + "/ping"); e == nil {
			b, _ := io.ReadAll(io.LimitReader(r.Body, 16))
			r.Body.Close()
			if string(b) == "besace" {
				return
			}
		}
		message("La Besace n'a pas pu démarrer : le port 47821 est déjà utilisé par un autre logiciel.")
		return
	}
	startLog()
	go cleanOld()
	srv := &http.Server{Handler: handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = srv.Serve(ln) }()
	run("http://" + addr + "/")
	logf("fermeture")
}

// overlayOpacity relit l'opacité choisie dans les réglages (utile pour le raccourci clavier).
func overlayOpacity() int {
	var s struct {
		UI struct {
			Op int `json:"op"`
		} `json:"ui"`
	}
	if b := readValid("state.json"); b != nil && json.Unmarshal(b, &s) == nil && s.UI.Op >= 35 {
		return s.UI.Op
	}
	return 100
}

// trackReq : contenu du panneau de suivi de quête.
type trackReq struct {
	On     bool     `json:"on"`
	List   []string `json:"list"`
	Sel    int      `json:"sel"`
	Goal   string   `json:"goal"`
	Where  string   `json:"where"`
	Steps  string   `json:"steps"`
	Mode   string   `json:"mode"` // fleche, ici, ou rien
	DX     float64  `json:"dx"`
	DY     float64  `json:"dy"`
	I      int      `json:"i"`
	N      int      `json:"n"`
	Flash  bool     `json:"flash"`
	Min    bool     `json:"min"`    // réduit en icône
	Travel string   `json:"travel"` // « x,y » pour la commande /travel, vide si inutile
	NoGo   string   `json:"nogo"`   // pourquoi il n'y a pas de trajet
	Copy   string   `json:"copy"`   // clé de l'objectif : à chaque nouvelle clé, /travel est copié
	Title  string   `json:"title"`  // nom affiché à la place de celui de la liste
	Next   string   `json:"next"`   // objectif d'après
	Tally  string   `json:"tally"`  // remplace « 1 sur 3 objectifs »
	Placed bool     `json:"placed"`
	X      int      `json:"x"` // dix millièmes de la fenêtre du jeu
	Y      int      `json:"y"`
	Size   int      `json:"size"`
}

type trackEvent struct {
	Kind string `json:"k"`
	V    int    `json:"v"`
	X    int    `json:"x"`
	Y    int    `json:"y"`
}

type trackRes struct {
	Game   bool         `json:"game"`
	Events []trackEvent `json:"ev"`
}

// cursorInfo : position de la souris dans la fenêtre Dofus, si elle est au-dessus.
type cursorInfo struct {
	OK bool `json:"ok"`
	X  int  `json:"x"`
	Y  int  `json:"y"`
	W  int  `json:"w"`
	H  int  `json:"h"`
	F  bool `json:"front"` // Dofus est la fenêtre active
}

var iconSlots = make(chan struct{}, 4) // 4 téléchargements à la fois : le service est tenu par un bénévole

func icon(n int) ([]byte, error) {
	dir := filepath.Join(dataDir, "icones")
	p := filepath.Join(dir, strconv.Itoa(n)+".png")
	if b, err := os.ReadFile(p); err == nil && len(b) > 60 {
		return b, nil
	}
	iconSlots <- struct{}{}
	defer func() { <-iconSlots }()
	for try := 1; try <= 5; try++ {
		req, _ := http.NewRequest("GET", fmt.Sprintf("https://api.dofusdu.de/dofus3/v1/img/item/%d-64.png", n), nil)
		req.Header.Set("User-Agent", "LaBesace/"+version)
		res, err := client.Do(req)
		if err != nil {
			return nil, errors.New("connexion impossible")
		}
		b, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		res.Body.Close()
		if err == nil && res.StatusCode == 200 && bytes.HasPrefix(b, []byte("\x89PNG")) {
			if os.MkdirAll(dir, 0o700) == nil {
				tmp := p + ".tmp"
				if os.WriteFile(tmp, b, 0o600) == nil {
					_ = os.Rename(tmp, p)
				}
			}
			return b, nil
		}
		if res.StatusCode == 404 {
			return nil, errors.New("icône absente")
		}
		time.Sleep(time.Duration(try) * 1200 * time.Millisecond)
	}
	return nil, errors.New("le service d'icônes est saturé")
}

// hintReq : consigne affichée par-dessus le jeu. Titre vide = rien à afficher.
type hintReq struct {
	Key   string `json:"key"`
	Title string `json:"title"`
	Sub   string `json:"sub"`
	Done  bool   `json:"done"`
}
