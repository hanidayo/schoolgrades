package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type UpdateInfo struct {
	Current string `json:"current"`
	Latest  string `json:"latest"`
	Newer   bool   `json:"newer"`
	Notes   string `json:"notes"`
	URL     string `json:"url"`
	Page    string `json:"page"`
	Error   string `json:"error,omitempty"`
}

var (
	updMu     sync.Mutex
	updCache  *UpdateInfo
	updCached time.Time
)

func verParts(v string) []int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	var out []int
	for _, p := range strings.Split(v, ".") {
		n, _ := strconv.Atoi(p)
		out = append(out, n)
	}
	return out
}

func newer(a, b string) bool { // a > b
	pa, pb := verParts(a), verParts(b)
	for i := 0; i < len(pa) || i < len(pb); i++ {
		x, y := 0, 0
		if i < len(pa) {
			x = pa[i]
		}
		if i < len(pb) {
			y = pb[i]
		}
		if x != y {
			return x > y
		}
	}
	return false
}

func checkUpdate() *UpdateInfo {
	updMu.Lock()
	defer updMu.Unlock()
	if updCache != nil && time.Since(updCached) < 10*time.Minute {
		return updCache
	}
	info := &UpdateInfo{Current: Version, Page: "https://github.com/" + Repo}
	c := http.Client{Timeout: 8 * time.Second}
	req, _ := http.NewRequest("GET", "https://raw.githubusercontent.com/"+Repo+"/main/release/latest.json?t="+strconv.FormatInt(time.Now().Unix(), 10), nil)
	req.Header.Set("User-Agent", "schoolgrades/"+Version)
	req.Header.Set("Cache-Control", "no-cache")
	res, err := c.Do(req)
	if err != nil {
		info.Error = "업데이트 서버에 연결하지 못했습니다"
		return info
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		info.Error = fmt.Sprintf("업데이트 확인 실패 (%d)", res.StatusCode)
		return info
	}
	var rel struct {
		Version string `json:"version"`
		Notes   string `json:"notes"`
		Exe     string `json:"exe"`
		Page    string `json:"page"`
	}
	if err := json.NewDecoder(res.Body).Decode(&rel); err != nil {
		info.Error = "업데이트 정보를 읽지 못했습니다"
		return info
	}
	info.Latest = "v" + strings.TrimPrefix(rel.Version, "v")
	info.Notes = rel.Notes
	info.Newer = newer(rel.Version, Version)
	if strings.HasPrefix(rel.Exe, "https://raw.githubusercontent.com/"+Repo+"/") || strings.HasPrefix(rel.Exe, "https://github.com/"+Repo+"/") {
		info.URL = rel.Exe
	}
	if rel.Page != "" {
		info.Page = rel.Page
	}
	updCache, updCached = info, time.Now()
	return info
}

func applyUpdate(url string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, _ = filepath.EvalSymlinks(exe)
	c := http.Client{Timeout: 5 * time.Minute}
	res, err := c.Get(url)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("내려받기 실패 (%d)", res.StatusCode)
	}
	tmp := exe + ".new"
	f, err := os.Create(tmp)
	if err != nil {
		return errors.New("프로그램 폴더에 쓸 수 없습니다: " + err.Error())
	}
	n, err := io.Copy(f, res.Body)
	f.Close()
	if err != nil || n < 1<<20 {
		os.Remove(tmp)
		return errors.New("내려받은 파일이 올바르지 않습니다")
	}
	old := exe + ".old"
	os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, exe); err != nil {
		os.Rename(old, exe)
		return err
	}
	return nil
}

func restartSelf() {
	exe, _ := os.Executable()
	cmd := exec.Command(exe)
	cmd.Dir = filepath.Dir(exe)
	cmd.Start()
}

func cleanupOld() {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	os.Remove(exe + ".old")
}

/* ---------- Claude 구독(Claude Code) 연동 ---------- */
func findClaude() string {
	if p, err := exec.LookPath("claude"); err == nil {
		return p
	}
	home, _ := os.UserHomeDir()
	for _, p := range []string{
		filepath.Join(home, ".local", "bin", "claude.exe"),
		filepath.Join(home, ".local", "bin", "claude"),
		filepath.Join(os.Getenv("APPDATA"), "npm", "claude.cmd"),
		filepath.Join(home, ".claude", "local", "claude.exe"),
	} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func claudeVersion() (string, error) {
	p := findClaude()
	if p == "" {
		return "", errors.New("Claude Code가 설치되어 있지 않습니다")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, "--version")
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return "", errors.New("Claude Code를 실행하지 못했습니다")
	}
	return strings.TrimSpace(string(out)), nil
}

func runClaude(prompt string) (string, error) {
	p := findClaude()
	if p == "" {
		return "", errors.New("Claude Code가 설치되어 있지 않습니다. [설정 → 세특 AI → 준비 방법]을 확인하세요")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, "-p", "--output-format", "text")
	cmd.Stdin = strings.NewReader(prompt)
	cmd.Dir = os.TempDir()
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	s := strings.TrimSpace(string(out))
	if err != nil {
		low := strings.ToLower(s)
		if strings.Contains(low, "login") || strings.Contains(low, "auth") || strings.Contains(low, "api key") {
			return "", errors.New("Claude 로그인이 필요합니다. 명령 창에서 claude 를 실행해 로그인하세요")
		}
		if s == "" {
			s = err.Error()
		}
		return "", errors.New("Claude 실행 오류: " + s)
	}
	return s, nil
}
