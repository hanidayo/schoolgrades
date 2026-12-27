//go:build windows

package main

import (
	"context"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"
)

func headless() bool { return false }

func fatal(msg string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	box := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString(msg)
	c, _ := syscall.UTF16PtrFromString("성적 확인")
	box.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), 0x10)
}

func findBrowser() string {
	pf := os.Getenv("ProgramFiles")
	pf86 := os.Getenv("ProgramFiles(x86)")
	la := os.Getenv("LOCALAPPDATA")
	for _, p := range []string{
		filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(la, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(la, `Google\Chrome\Application\chrome.exe`),
	} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func openWindow(url string, wait bool) {
	b := findBrowser()
	if b == "" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return
	}
	prof := filepath.Join(os.Getenv("LOCALAPPDATA"), "ScoreCheck", "browser")
	os.MkdirAll(prof, 0o755)
	cmd := exec.Command(b, "--app="+url, "--user-data-dir="+prof, "--no-first-run", "--no-default-browser-check",
		"--window-size=1440,920", "--disable-features=Translate,msEdgeSidebarV2", "--lang=ko",
		// 다른 창에 가려져 있어도 연결 신호(ping)가 끊기지 않게
		"--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows")
	if err := cmd.Start(); err != nil {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return
	}
	if wait {
		cmd.Wait()
	}
}

func openFolder(dir string) { exec.Command("explorer", dir).Start() }

func openURL(u string) { exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start() }

// 새 콘솔 창에서 실행 (설치·로그인용)
func openConsole(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	if home, err := os.UserHomeDir(); err == nil {
		cmd.Dir = home
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x00000010} // CREATE_NEW_CONSOLE
	return cmd.Start()
}

func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

/* ---------- DPAPI: 윈도우 계정에 묶어 암호화 ---------- */
type dataBlob struct {
	cbData uint32
	pbData *byte
}

var (
	crypt32       = syscall.NewLazyDLL("crypt32.dll")
	kernel32      = syscall.NewLazyDLL("kernel32.dll")
	procProtect   = crypt32.NewProc("CryptProtectData")
	procUnprotect = crypt32.NewProc("CryptUnprotectData")
	procLocalFree = kernel32.NewProc("LocalFree")
	dpEntropy     = []byte("schoolgrades-local-v1")
)

func blobOf(b []byte) *dataBlob {
	if len(b) == 0 {
		return &dataBlob{}
	}
	return &dataBlob{cbData: uint32(len(b)), pbData: &b[0]}
}

func blobBytes(d *dataBlob) []byte {
	out := make([]byte, d.cbData)
	copy(out, unsafe.Slice(d.pbData, d.cbData))
	return out
}

func dpapiProtect(b []byte) ([]byte, error) {
	var out dataBlob
	r, _, err := procProtect.Call(uintptr(unsafe.Pointer(blobOf(b))), 0, uintptr(unsafe.Pointer(blobOf(dpEntropy))), 0, 0, 0x1, uintptr(unsafe.Pointer(&out)))
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	return blobBytes(&out), nil
}

func dpapiUnprotect(b []byte) ([]byte, error) {
	var out dataBlob
	r, _, err := procUnprotect.Call(uintptr(unsafe.Pointer(blobOf(b))), 0, uintptr(unsafe.Pointer(blobOf(dpEntropy))), 0, 0, 0x1, uintptr(unsafe.Pointer(&out)))
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	return blobBytes(&out), nil
}

const dpapiAvailable = true

// Edge/Chrome 헤드리스로 HTML 파일을 PDF로 인쇄
func htmlToPDF(htmlPath, outPath string) error {
	b := findBrowser()
	if b == "" {
		return errors.New("Edge나 Chrome을 찾지 못했습니다")
	}
	prof := filepath.Join(os.Getenv("LOCALAPPDATA"), "ScoreCheck", "pdf")
	os.MkdirAll(prof, 0o755)
	u := (&url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(htmlPath)}).String()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, b, "--headless=new", "--disable-gpu", "--no-first-run", "--no-pdf-header-footer",
		"--user-data-dir="+prof, "--print-to-pdf="+outPath, u)
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if st, e := os.Stat(outPath); e == nil && st.Size() > 0 {
		return nil
	}
	if err != nil {
		return errors.New("PDF 만들기 실패: " + err.Error() + " " + string(out))
	}
	return errors.New("PDF 파일이 만들어지지 않았습니다")
}

// ---------- 중복 실행 막기 ----------
var singleMutex uintptr

// 이 PC에서 처음 켠 것이면 true. 이미 켜져 있으면 false.
func acquireSingle() bool {
	name, _ := syscall.UTF16PtrFromString("Local\\ScoreCheckSingleInstance")
	h, _, err := kernel32.NewProc("CreateMutexW").Call(0, 0, uintptr(unsafe.Pointer(name)))
	if h == 0 {
		return true
	}
	if errno, ok := err.(syscall.Errno); ok && errno == 183 { // ERROR_ALREADY_EXISTS
		syscall.CloseHandle(syscall.Handle(h))
		return false
	}
	singleMutex = h
	return true
}

// 이미 열려 있는 '성적 확인' 창을 앞으로 가져온다
func focusExisting() bool {
	user32 := syscall.NewLazyDLL("user32.dll")
	getText := user32.NewProc("GetWindowTextW")
	visible := user32.NewProc("IsWindowVisible")
	var found uintptr
	cb := syscall.NewCallback(func(hwnd, _ uintptr) uintptr {
		if v, _, _ := visible.Call(hwnd); v == 0 {
			return 1
		}
		buf := make([]uint16, 256)
		n, _, _ := getText.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), 256)
		if n > 0 && syscall.UTF16ToString(buf[:n]) == "성적 확인" {
			found = hwnd
			return 0
		}
		return 1
	})
	user32.NewProc("EnumWindows").Call(cb, 0)
	if found == 0 {
		return false
	}
	if ic, _, _ := user32.NewProc("IsIconic").Call(found); ic != 0 {
		user32.NewProc("ShowWindow").Call(found, 9) // SW_RESTORE
	}
	user32.NewProc("SetForegroundWindow").Call(found)
	return true
}
