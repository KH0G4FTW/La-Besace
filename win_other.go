//go:build !windows

package main

import "errors"

func hotkeyOK() bool           { return false }
func isTop() bool              { return false }
func applyWindow(winReq) error { return nil }
func showWindow()              {}
func closeWindow()             {}
func openURL(string) error     { return nil }
func message(s string)         { println(s) }
func run(u string)             { println(u); select {} }

func scanAsked() int              { return 0 }
func gameCursor() cursorInfo      { return cursorInfo{} }
func showTrack(trackReq) trackRes { return trackRes{} }
func shotGame([4]int) ([]byte, int, int, int, int, error) {
	return nil, 0, 0, 0, 0, errors.New("la capture fonctionne sous Windows")
}

func gameKeys() map[string]string                { return map[string]string{} }
func showHint(hintReq) bool                      { return false }
func showBadges([]byte, int, int, int, int) bool { return true }
func copyPrice(int) bool                         { return false }
