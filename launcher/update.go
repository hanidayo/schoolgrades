package main

import (
	"context"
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

// GitHub API(캐시 없음)를 먼저 쓰고, 막히면 raw 주소로
func ghGet(path string, timeout time.Duration) (*http.Response, error) {
	c := http.Client{Timeout: timeout}
	try := func(u string, api bool) (*http.Response, error) {
		req, _ := http.NewRequest("GET", u, nil)
		req.Header.Set("User-Agent", "schoolgrades/"+Version)
		req.Header.Set("Cache-Control", "no-cache")
		if api {
			req.Header.Set("Accept", "application/vnd.github.raw")
		}
		res, err := c.Do(req)
		if err != nil {
			return nil, err
		}
		if res.StatusCode != 200 {
			res.Body.Close()
			return nil, fmt.Errorf("%d", res.StatusCode)
		}
		return res, nil
	}
	res, err := try("https://api.github.com/repos/"+Repo+"/contents/"+path+"?ref=main&t="+strconv.FormatInt(time.Now().UnixNano(), 10), true)
	if err == nil {
		return res, nil
	}
	return try("https://raw.githubusercontent.com/"+Repo+"/main/"+path+"?t="+strconv.FormatInt(time.Now().Unix(), 10), false)
}

var updSHA string

func checkUpdate(force bool) *UpdateInfo {
	updMu.Lock()
	defer updMu.Unlock()
	if !force && updCache != nil && updCache.Error == "" && time.Since(updCached) < 10*time.Minute {
		return updCache
	}
	info := &UpdateInfo{Current: Version, Page: "https://github.com/" + Repo}
	res, err := ghGet("release/latest.json", 10*time.Second)
	if err != nil {
		info.Error = "업데이트 서버에 연결하지 못했습니다 (" + err.Error() + ")"
		return info
	}
	defer res.Body.Close()
	var rel struct {
		Version string `json:"version"`
		Notes   string `json:"notes"`
		Exe     string `json:"exe"`
		SHA256  string `json:"sha256"`
		Page    string `json:"page"`
	}
	if err := json.NewDecoder(res.Body).Decode(&rel); err != nil {
		info.Error = "업데이트 정보를 읽지 못했습니다"
		return info
	}
	info.Latest = "v" + strings.TrimPrefix(rel.Version, "v")
	info.Notes = rel.Notes
	info.Newer = newer(rel.Version, Version)
	info.URL = "release/schoolgrades.exe"
	updSHA = strings.ToLower(rel.SHA256)
	if rel.Page != "" {
		info.Page = rel.Page
	}
	updCache, updCached = info, time.Now()
	return info
}

func applyUpdate(path string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, _ = filepath.EvalSymlinks(exe)
	tmp := exe + ".new"
	var lastErr error
	for i := 0; i < 2; i++ {
		res, err := ghGet(path, 5*time.Minute)
		if err != nil {
			lastErr = fmt.Errorf("내려받기 실패 (%v)", err)
			continue
		}
		f, err := os.Create(tmp)
		if err != nil {
			res.Body.Close()
			return errors.New("프로그램 폴더에 쓸 수 없습니다. 바탕화면이나 문서 폴더로 성적확인 폴더를 옮긴 뒤 다시 시도하세요: " + err.Error())
		}
		h := sha256.New()
		n, err := io.Copy(io.MultiWriter(f, h), res.Body)
		res.Body.Close()
		f.Close()
		if err != nil || n < 1<<20 {
			os.Remove(tmp)
			lastErr = errors.New("내려받은 파일이 올바르지 않습니다")
			continue
		}
		if updSHA != "" && hex.EncodeToString(h.Sum(nil)) != updSHA {
			os.Remove(tmp)
			lastErr = errors.New("새 버전 파일이 아직 준비 중입니다. 5분쯤 뒤 다시 시도하세요")
			time.Sleep(2 * time.Second)
			continue
		}
		lastErr = nil
		break
	}
	if lastErr != nil {
		return lastErr
	}
	old := exe + ".old"
	os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		os.Remove(tmp)
		return errors.New("실행 파일을 바꾸지 못했습니다 (백신 프로그램이 막았을 수 있습니다): " + err.Error())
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
	return runClaudeT(prompt, 4*time.Minute)
}

func runClaudeT(prompt string, limit time.Duration) (string, error) {
	p := findClaude()
	if p == "" {
		return "", errors.New("Claude Code가 설치되어 있지 않습니다. [설정 → 세특 AI → 준비 방법]을 확인하세요")
	}
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, "-p", "--output-format", "text")
	cmd.Stdin = strings.NewReader(prompt)
	cmd.Dir = os.TempDir()
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	s := strings.TrimSpace(string(out))
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return "", errors.New("Claude 응답이 너무 오래 걸려 멈췄습니다. 잠시 뒤 다시 해 보세요")
		}
		if s == "" {
			s = err.Error()
		}
		if r := []rune(s); len(r) > 400 {
			s = string(r[:400]) + "…"
		}
		low := strings.ToLower(s)
		// 진짜 로그인 문제일 때만 로그인 안내 (원래 메시지도 함께 보여 줌)
		for _, k := range []string{"/login", "not logged in", "please log in", "please run claude", "invalid api key", "oauth token", "authentication_error", "failed to authenticate", "auth login", "unauthorized", "401"} {
			if strings.Contains(low, k) {
				return "", errors.New("Claude 로그인이 끝났습니다(기간 만료 등). [로그인 창 열기]로 다시 로그인하세요. (Claude 메시지: " + s + ")")
			}
		}
		return "", errors.New("Claude 실행 오류: " + s)
	}
	return s, nil
}
