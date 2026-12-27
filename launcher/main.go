package main

import (
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed app.html
var appHTML []byte

const Version = "1.7"
const Repo = "hanidayo/schoolgrades"

var (
	token     string
	dataDir   string
	exportDir string
	backupDir string
	dataFile  string
	lastPing  time.Time
	byeAt     time.Time
	pinged    bool
	mu        sync.Mutex
)

func writable(dir string) bool {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return false
	}
	f, err := os.CreateTemp(dir, ".w*")
	if err != nil {
		return false
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	return true
}

func setupDirs() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, _ = filepath.EvalSymlinks(exe)
	dataDir = filepath.Join(filepath.Dir(exe), "성적확인_자료")
	if !writable(dataDir) {
		home, _ := os.UserHomeDir()
		dataDir = filepath.Join(home, "Documents", "성적확인_자료")
		if !writable(dataDir) {
			return fmt.Errorf("자료를 저장할 폴더를 만들 수 없습니다: %s", dataDir)
		}
	}
	exportDir = filepath.Join(dataDir, "내보낸 파일")
	backupDir = filepath.Join(dataDir, "백업")
	os.MkdirAll(exportDir, 0o755)
	os.MkdirAll(backupDir, 0o755)
	dataFile = filepath.Join(dataDir, "scorecheck.dat")
	return nil
}

func randHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func safeName(n string) string {
	n = filepath.Base(strings.ReplaceAll(n, "\\", "/"))
	bad := `<>:"/\|?*&#'%` + "\x00"
	var sb strings.Builder
	for _, r := range n {
		if strings.ContainsRune(bad, r) || r < 32 {
			sb.WriteRune('_')
		} else {
			sb.WriteRune(r)
		}
	}
	s := strings.TrimSpace(sb.String())
	if s == "" || s == "." || s == ".." {
		s = "file"
	}
	return s
}

func uniquePath(dir, name string) string {
	p := filepath.Join(dir, name)
	if _, err := os.Stat(p); os.IsNotExist(err) {
		return p
	}
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	for i := 2; ; i++ {
		p = filepath.Join(dir, fmt.Sprintf("%s_%d%s", stem, i, ext))
		if _, err := os.Stat(p); os.IsNotExist(err) {
			return p
		}
	}
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

const dpHeader = "SGDPAPI1"

// 비밀번호 없이 저장되는 자료(enc:false)는 윈도우 계정(DPAPI)으로 암호화해 저장한다
func sealForDisk(b []byte) []byte {
	if !dpapiAvailable || !strings.HasPrefix(strings.TrimSpace(string(b[:min(len(b), 40)])), `{"enc":false`) {
		return b
	}
	p, err := dpapiProtect(b)
	if err != nil {
		return b
	}
	return append([]byte(dpHeader), p...)
}

func openFromDisk(b []byte) ([]byte, error) {
	if len(b) >= len(dpHeader) && string(b[:len(dpHeader)]) == dpHeader {
		p, err := dpapiUnprotect(b[len(dpHeader):])
		if err != nil {
			return nil, errors.New("이 자료는 다른 컴퓨터나 다른 윈도우 계정에서 만든 것이라 열 수 없습니다. 원래 컴퓨터에서 [설정 → 데이터 → 백업 파일 내려받기]로 옮겨 주세요")
		}
		return p, nil
	}
	return b, nil
}

func backup(data []byte) {
	name := filepath.Join(backupDir, "scorecheck_"+time.Now().Format("2006-01-02")+".dat")
	os.WriteFile(name, data, 0o600)
	files, _ := filepath.Glob(filepath.Join(backupDir, "scorecheck_*.dat"))
	sort.Strings(files)
	for len(files) > 30 {
		os.Remove(files[0])
		files = files[1:]
	}
}

func main() {
	cleanupOld()
	if err := setupDirs(); err != nil {
		fatal(err.Error())
		return
	}
	// 중복 실행 막기: 이미 켜져 있으면 그 창을 앞으로 가져오고 끝낸다
	lock := filepath.Join(dataDir, ".running")
	if !acquireSingle() {
		for i := 0; i < 24; i++ { // 먼저 켠 쪽 창이 막 뜨는 중일 수 있음
			if focusExisting() {
				return
			}
			time.Sleep(250 * time.Millisecond)
		}
		// 창은 닫았지만 프로그램이 아직 정리 중이면 그 창을 다시 연다
		if b, err := os.ReadFile(lock); err == nil {
			var info struct{ URL, Token string }
			if json.Unmarshal(b, &info) == nil && info.URL != "" {
				req, _ := http.NewRequest("GET", strings.Split(info.URL, "/?")[0]+"/api/ping", nil)
				req.Header.Set("X-Token", info.Token)
				c := http.Client{Timeout: 2 * time.Second}
				if res, err := c.Do(req); err == nil && res.StatusCode == 200 {
					res.Body.Close()
					openWindow(info.URL, false)
					return
				}
			}
		}
		fatal("성적 확인이 이미 실행 중입니다.\n작업 표시줄에서 '성적 확인' 창을 찾아 주세요.")
		return
	}
	if b, err := os.ReadFile(lock); err == nil && false {
		var info struct{ URL, Token string }
		if json.Unmarshal(b, &info) == nil && info.URL != "" {
			req, _ := http.NewRequest("GET", strings.Split(info.URL, "/?")[0]+"/api/ping", nil)
			req.Header.Set("X-Token", info.Token)
			c := http.Client{Timeout: 2 * time.Second}
			if res, err := c.Do(req); err == nil && res.StatusCode == 200 {
				res.Body.Close()
				openWindow(info.URL, false)
				return
			}
		}
	}
	token = randHex(24)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fatal("프로그램을 시작하지 못했습니다: " + err.Error())
		return
	}
	host := ln.Addr().String()
	url := "http://" + host + "/?t=" + token
	ib, _ := json.Marshal(map[string]string{"URL": url, "Token": token})
	os.WriteFile(lock, ib, 0o600)
	defer os.Remove(lock)

	mux := http.NewServeMux()
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Host != host || r.Header.Get("X-Token") != token {
				http.Error(w, "forbidden", 403)
				return
			}
			h(w, r)
		}
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host || r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Write(appHTML)
	})
	mux.HandleFunc("/favicon.ico", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })
	// 창을 닫을 때 보내는 신호 (sendBeacon은 헤더를 못 넣으므로 주소의 토큰으로 확인)
	mux.HandleFunc("/api/bye", func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host || r.URL.Query().Get("t") != token {
			http.Error(w, "forbidden", 403)
			return
		}
		mu.Lock()
		byeAt = time.Now()
		mu.Unlock()
		w.WriteHeader(204)
	})
	mux.HandleFunc("/api/ping", guard(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		lastPing, pinged = time.Now(), true
		mu.Unlock()
		w.Write([]byte("ok"))
	}))
	mux.HandleFunc("/api/load", guard(func(w http.ResponseWriter, r *http.Request) {
		raw, err := os.ReadFile(dataFile)
		if os.IsNotExist(err) {
			w.WriteHeader(200)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		b, err := openFromDisk(raw)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(b)
	}))
	mux.HandleFunc("/api/save", guard(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "POST", 405)
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 200<<20))
		if err != nil || !json.Valid(b) {
			http.Error(w, "잘못된 자료", 400)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		sealed := sealForDisk(b)
		if err := writeAtomic(dataFile, sealed); err != nil {
			http.Error(w, "저장 실패: "+err.Error(), 500)
			return
		}
		backup(sealed)
		w.Write([]byte("ok"))
	}))
	mux.HandleFunc("/api/file", guard(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "POST", 405)
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 200<<20))
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		p := uniquePath(exportDir, safeName(r.URL.Query().Get("name")))
		if err := os.WriteFile(p, b, 0o644); err != nil {
			http.Error(w, "저장 실패: "+err.Error(), 500)
			return
		}
		json.NewEncoder(w).Encode(map[string]string{"name": filepath.Base(p), "path": p})
	}))
	// HTML을 PDF로 저장 (Edge/Chrome 헤드리스 인쇄) → 내보내기 폴더
	mux.HandleFunc("/api/pdf", guard(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "POST", 405)
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 50<<20))
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		tmp, err := os.CreateTemp("", "scorecheck_print_*.html")
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		tmp.Write(b)
		tmp.Close()
		defer os.Remove(tmp.Name())
		p := uniquePath(exportDir, safeName(r.URL.Query().Get("name")))
		if err := htmlToPDF(tmp.Name(), p); err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		json.NewEncoder(w).Encode(map[string]string{"name": filepath.Base(p), "path": p})
	}))
	mux.HandleFunc("/api/version", guard(func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"version": Version, "repo": Repo, "dpapi": dpapiAvailable})
	}))
	mux.HandleFunc("/api/update/check", guard(func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(checkUpdate(r.URL.Query().Get("force") == "1"))
	}))
	mux.HandleFunc("/api/update/apply", guard(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "POST", 405)
			return
		}
		info := checkUpdate(true)
		if !info.Newer || info.URL == "" {
			http.Error(w, "새 버전이 없습니다", 400)
			return
		}
		if err := applyUpdate(info.URL); err != nil {
			http.Error(w, "업데이트 실패: "+err.Error(), 500)
			return
		}
		w.Write([]byte("ok"))
		go func() {
			time.Sleep(500 * time.Millisecond)
			os.Remove(lock)
			restartSelf()
			os.Exit(0)
		}()
	}))
	mux.HandleFunc("/api/claude/check", guard(func(w http.ResponseWriter, r *http.Request) {
		v, err := claudeVersion()
		if err != nil {
			json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": err.Error()})
			return
		}
		// 실제로 짧게 물어봐서 로그인까지 확인
		if _, err := runClaudeT("OK라고만 답하세요.", 90*time.Second); err != nil {
			json.NewEncoder(w).Encode(map[string]any{"ok": false, "version": v, "error": err.Error()})
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "version": v})
	}))
	mux.HandleFunc("/api/claude", guard(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "POST", 405)
			return
		}
		b, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		out, err := runClaude(string(b))
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Write([]byte(out))
	}))
	mux.HandleFunc("/api/openurl", guard(func(w http.ResponseWriter, r *http.Request) {
		u := r.URL.Query().Get("u")
		if strings.HasPrefix(u, "https://github.com/") || strings.HasPrefix(u, "https://claude.ai") || strings.HasPrefix(u, "https://code.claude.com") || strings.HasPrefix(u, "https://docs.claude.com") || strings.HasPrefix(u, "https://console.anthropic.com") || strings.HasPrefix(u, "https://console.cloud.google.com") || strings.HasPrefix(u, "https://entra.microsoft.com") || strings.HasPrefix(u, "https://portal.azure.com") || strings.HasPrefix(u, "https://myaccount.google.com") || strings.HasPrefix(u, "https://hanidayo.github.io") {
			openURL(u)
		}
		w.Write([]byte("ok"))
	}))
	// Claude Code 설치·로그인을 새 PowerShell/콘솔 창으로 연다
	mux.HandleFunc("/api/claude/console", guard(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("do") {
		case "install":
			if err := openConsole("powershell.exe", "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex; Write-Host ''; Write-Host '설치가 끝났으면 이 창을 닫고, 성적 확인 프로그램에서 [로그인 창 열기]를 누르세요.' -ForegroundColor Green"); err != nil {
				http.Error(w, "PowerShell을 열지 못했습니다: "+err.Error(), 500)
				return
			}
		case "login":
			p := findClaude()
			if p == "" {
				http.Error(w, "Claude Code를 찾지 못했습니다. 먼저 [설치 창 열기]로 설치를 마쳐 주세요.", 404)
				return
			}
			// 로그인만 다시 하는 명령 (claude auth login) — 창은 끝나도 열어 둠
			cmdline := "& '" + strings.ReplaceAll(p, "'", "''") + "' auth login; Write-Host ''; Write-Host '로그인이 끝났으면 이 창을 닫고, 성적 확인 프로그램에서 [연결 확인]을 누르세요.' -ForegroundColor Green"
			if err := openConsole("powershell.exe", "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", cmdline); err != nil {
				http.Error(w, "창을 열지 못했습니다: "+err.Error(), 500)
				return
			}
		default:
			http.Error(w, "?", 400)
			return
		}
		w.Write([]byte("ok"))
	}))
	mux.HandleFunc("/api/open", guard(func(w http.ResponseWriter, r *http.Request) {
		openFolder(exportDir)
		w.Write([]byte("ok"))
	}))
	_, port, _ := net.SplitHostPort(host)
	registerCloud(mux, guard, port)
	srv := &http.Server{Handler: mux}
	go srv.Serve(ln)
	// 원드라이브 로그인은 localhost 로 돌아오므로 IPv6(::1)에서도 같은 번호로 받는다
	if ln6, err := net.Listen("tcp", "[::1]:"+port); err == nil {
		go srv.Serve(ln6)
	}

	browserDone := make(chan struct{})
	go func() { openWindow(url, true); close(browserDone) }()

	start := time.Now()
	var closedAt time.Time
	for {
		time.Sleep(2 * time.Second)
		mu.Lock()
		lp, ok, bye := lastPing, pinged, byeAt
		mu.Unlock()
		if !ok && time.Since(start) > 90*time.Second {
			break
		}
		// 창을 닫았다는 신호 뒤 5초 동안 다시 연결이 없으면 끝 (새로고침이면 곧 ping이 온다)
		if !bye.IsZero() && time.Since(bye) > 5*time.Second && lp.Before(bye) {
			break
		}
		// 전용 브라우저 창이 닫힘
		select {
		case <-browserDone:
			if time.Since(start) > 15*time.Second {
				if closedAt.IsZero() {
					closedAt = time.Now()
				} else if time.Since(closedAt) > 6*time.Second && lp.Before(closedAt) {
					goto done
				}
			}
		default:
		}
		// 비상용: 오래 신호가 없으면 끝 (창이 가려져 타이머가 느려져도 끊기지 않도록 넉넉히)
		if ok && time.Since(lp) > 30*time.Minute {
			break
		}
		if headless() && time.Since(start) > 3*time.Hour {
			break
		}
	}
done:
	srv.Close()
}
