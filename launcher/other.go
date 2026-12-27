//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
)

func headless() bool                                { return true }
func fatal(msg string)                              { fmt.Fprintln(os.Stderr, msg) }
func openWindow(url string, wait bool)              { fmt.Println("URL:", url) }
func openFolder(dir string)                         { fmt.Println("open", dir) }
func openURL(u string)                              { fmt.Println("url", u) }
func openConsole(name string, args ...string) error { return exec.Command(name, args...).Start() }

func hideWindow(cmd *exec.Cmd) {}

func acquireSingle() bool { return true }
func focusExisting() bool { return false }

func htmlToPDF(htmlPath, outPath string) error {
	return fmt.Errorf("PDF 저장은 윈도우에서만 됩니다")
}

// 윈도우가 아니면 DPAPI가 없으므로 그대로 둔다 (개발·시험용)
func dpapiProtect(b []byte) ([]byte, error)   { return b, nil }
func dpapiUnprotect(b []byte) ([]byte, error) { return b, nil }

const dpapiAvailable = false
