package main

// Mise à jour : compare la version à la dernière publiée sur GitHub, télécharge le nouvel exe, vérifie son empreinte,
// puis prend la place de l'ancien. Il sert au prochain lancement, ou tout de suite si le joueur clique « Redémarrer ».

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const repo = "https://github.com/KH0G4FTW/La-Besace"

type updState struct {
	State   string `json:"state"` // "", cherche, telecharge, pret, ajour, erreur
	Version string `json:"version"`
	Notes   string `json:"notes"`
	Err     string `json:"err"`
	Done    int64  `json:"done"`
	Size    int64  `json:"size"`
}

var (
	upMu    sync.Mutex
	upNow   updState
	upBusy  bool
	reVer   = regexp.MustCompile(`^\d+(\.\d+){1,3}$`)
	dl      = &http.Client{Timeout: 15 * time.Minute}
	quitNow = make(chan struct{})
)

func updBase() string { // adresse de test, seulement avec le faux jeu
	if t := os.Getenv("BESACE_MAJ"); t != "" && os.Getenv("BESACE_TEST") != "" {
		return t
	}
	return repo
}

func setUpd(f func(*updState)) { upMu.Lock(); f(&upNow); upMu.Unlock() }
func getUpd() updState         { upMu.Lock(); defer upMu.Unlock(); return upNow }

func fetch(u string, max int64) (*http.Response, error) {
	req, err := http.NewRequest("GET", u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "LaBesace/"+version)
	res, err := dl.Do(req)
	if err != nil {
		return nil, errors.New("connexion impossible")
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, fmt.Errorf("GitHub a répondu %d", res.StatusCode)
	}
	if res.ContentLength > max {
		res.Body.Close()
		return nil, errors.New("fichier trop gros")
	}
	return res, nil
}

// checkUpdate lance la recherche en arrière-plan ; une seule à la fois.
func checkUpdate() {
	upMu.Lock()
	if upBusy || upNow.State == "pret" {
		upMu.Unlock()
		return
	}
	upBusy = true
	upNow = updState{State: "cherche"}
	upMu.Unlock()
	go func() {
		err := update()
		upMu.Lock()
		upBusy = false
		if err != nil {
			upNow.State, upNow.Err = "erreur", err.Error()
		}
		s := upNow
		upMu.Unlock()
		if err != nil {
			logf("mise à jour impossible : %v", err)
		} else if s.State == "pret" {
			logf("mise à jour %s prête, elle servira au prochain lancement", s.Version)
		}
	}()
}

func update() error {
	res, err := fetch(updBase()+"/releases/latest/download/version.json", 1<<20)
	if err != nil {
		return err
	}
	var v struct {
		Version, Sha256, Notes string
		Size                   int64
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v)
	res.Body.Close()
	if err != nil || !reVer.MatchString(v.Version) || len(v.Sha256) != 64 || v.Size <= 0 || v.Size > 200<<20 {
		return errors.New("fiche de version illisible")
	}
	if cmpVer(v.Version, version) <= 0 {
		setUpd(func(u *updState) { u.State = "ajour" })
		return nil
	}
	setUpd(func(u *updState) {
		u.State, u.Version, u.Notes, u.Size = "telecharge", v.Version, v.Notes, v.Size
	})
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if p, e := filepath.EvalSymlinks(exe); e == nil {
		exe = p
	}
	next := exe + ".nouveau"
	f, err := os.Create(next)
	if err != nil {
		return errors.New("le dossier de la Besace n'est pas accessible en écriture")
	}
	defer os.Remove(next)
	res, err = fetch(updBase()+"/releases/download/v"+v.Version+"/LaBesace.exe", 200<<20)
	if err != nil {
		f.Close()
		return err
	}
	h, n, buf := sha256.New(), int64(0), make([]byte, 128<<10)
	for {
		k, e := res.Body.Read(buf)
		if k > 0 {
			n += int64(k)
			h.Write(buf[:k])
			if _, w := f.Write(buf[:k]); w != nil || n > v.Size {
				err = errors.New("écriture impossible")
				break
			}
			setUpd(func(u *updState) { u.Done = n })
		}
		if e == io.EOF {
			break
		}
		if e != nil {
			err = errors.New("téléchargement interrompu")
			break
		}
	}
	res.Body.Close()
	if e := f.Close(); err == nil && e != nil {
		err = e
	}
	if err != nil {
		return err
	}
	if n != v.Size || !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), v.Sha256) {
		return errors.New("le fichier reçu ne correspond pas à celui publié")
	}
	// Windows laisse renommer un programme en marche : l'ancien reste là jusqu'au prochain lancement.
	old := exe + ".ancien"
	_ = os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		return errors.New("impossible de remplacer le programme")
	}
	if err := os.Rename(next, exe); err != nil {
		_ = os.Rename(old, exe)
		return errors.New("impossible de remplacer le programme")
	}
	setUpd(func(u *updState) { u.State = "pret" })
	return nil
}

func cleanOld() { // l'ancien programme peut mettre un instant à se fermer
	exe, err := os.Executable()
	if err != nil {
		return
	}
	for i := 0; i < 20; i++ {
		if err := os.Remove(exe + ".ancien"); err == nil || os.IsNotExist(err) {
			return
		}
		time.Sleep(time.Second)
	}
}

var relaunching sync.Mutex // un seul redémarrage, même demandé deux fois

func relaunch() error {
	if !relaunching.TryLock() {
		return nil
	}
	ok := false
	defer func() {
		if !ok {
			relaunching.Unlock()
		}
	}()
	if getUpd().State != "pret" {
		return errors.New("aucune mise à jour prête")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe = strings.TrimSuffix(exe, ".ancien")
	c := exec.Command(exe, "-relance")
	c.Dir = filepath.Dir(exe)
	if err := c.Start(); err != nil {
		return errors.New("le redémarrage a échoué : relance la Besace toi-même")
	}
	logf("redémarrage pour la version %s", getUpd().Version)
	ok = true
	closeWindow()
	close(quitNow)
	return nil
}
