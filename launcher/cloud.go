package main

// 구글 드라이브·원드라이브 연결 (태블릿으로 암호화된 성적 파일 전달용)
// - 로그인은 OAuth(PKCE). 이 PC의 기본 브라우저에서 로그인하고, 결과는 이 프로그램이 직접 받습니다.
// - 갱신 토큰은 자료 폴더의 cloud.dat 에 Windows 사용자 계정으로 잠가(DPAPI) 저장합니다.
// - 올리는 파일은 이미 앱에서 AES-256으로 암호화된 상태이고, 열쇠는 QR에만 들어 있습니다.

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type cloudAcct struct {
	ClientID string `json:"clientId"`
	Secret   string `json:"secret,omitempty"`
	Refresh  string `json:"refresh"`
	Folder   string `json:"folder,omitempty"`
	User     string `json:"user,omitempty"`
}
type cloudStore struct {
	G *cloudAcct `json:"g,omitempty"`
	O *cloudAcct `json:"o,omitempty"`
}
type pendingAuth struct {
	P, ClientID, Secret, Verifier, Redirect string
	At                                      time.Time
}

var (
	cmu       sync.Mutex
	cstore    cloudStore
	cpending  = map[string]*pendingAuth{}
	cstatus   = map[string]string{} // p -> "", "wait", "ok", "error: ..."
	access    = map[string]string{}
	accessExp = map[string]time.Time{}
	hc        = &http.Client{Timeout: 60 * time.Second}
)

const cloudDPHeader = "SGCLOUD1"

func cloudFile() string { return filepath.Join(dataDir, "cloud.dat") }
func loadCloud() {
	b, err := os.ReadFile(cloudFile())
	if err != nil {
		return
	}
	if bytes.HasPrefix(b, []byte(cloudDPHeader)) {
		if p, err := dpapiUnprotect(b[len(cloudDPHeader):]); err == nil {
			b = p
		} else {
			return
		}
	}
	json.Unmarshal(b, &cstore)
}
func saveCloud() {
	b, _ := json.Marshal(cstore)
	if dpapiAvailable {
		if p, err := dpapiProtect(b); err == nil {
			b = append([]byte(cloudDPHeader), p...)
		}
	}
	writeAtomic(cloudFile(), b)
}
func acct(p string) *cloudAcct {
	if p == "g" {
		return cstore.G
	}
	return cstore.O
}

func pkce() (string, string) {
	v := randHex(32)
	h := sha256.Sum256([]byte(v))
	return v, base64.RawURLEncoding.EncodeToString(h[:])
}

// 로그인 시작: 기본 브라우저로 로그인 화면을 연다
func cloudConnect(p, clientID, secret, port string) error {
	clientID = strings.TrimSpace(clientID)
	if clientID == "" {
		return errors.New("클라이언트 ID를 먼저 넣어 주세요")
	}
	if p == "g" && strings.TrimSpace(secret) == "" {
		return errors.New("구글은 클라이언트 보안 비밀번호도 필요합니다")
	}
	ver, ch := pkce()
	state := randHex(16)
	var auth, redirect string
	if p == "g" {
		redirect = "http://127.0.0.1:" + port + "/oauth/cb"
		q := url.Values{"client_id": {clientID}, "redirect_uri": {redirect}, "response_type": {"code"},
			"scope": {"https://www.googleapis.com/auth/drive.file"}, "code_challenge": {ch}, "code_challenge_method": {"S256"},
			"access_type": {"offline"}, "prompt": {"consent"}, "state": {state}}
		auth = "https://accounts.google.com/o/oauth2/v2/auth?" + q.Encode()
	} else {
		redirect = "http://localhost:" + port + "/oauth/cb"
		q := url.Values{"client_id": {clientID}, "redirect_uri": {redirect}, "response_type": {"code"}, "response_mode": {"query"},
			"scope": {"Files.ReadWrite offline_access User.Read"}, "code_challenge": {ch}, "code_challenge_method": {"S256"}, "state": {state}, "prompt": {"select_account"}}
		auth = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?" + q.Encode()
	}
	cmu.Lock()
	cpending[state] = &pendingAuth{P: p, ClientID: clientID, Secret: strings.TrimSpace(secret), Verifier: ver, Redirect: redirect, At: time.Now()}
	cstatus[p] = "wait"
	cmu.Unlock()
	openURL(auth)
	return nil
}

func tokenURL(p string) string {
	if p == "g" {
		return "https://oauth2.googleapis.com/token"
	}
	return "https://login.microsoftonline.com/common/oauth2/v2.0/token"
}

type tokRes struct {
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	Expires int    `json:"expires_in"`
	Err     string `json:"error"`
	Desc    string `json:"error_description"`
}

func postToken(p string, form url.Values) (*tokRes, error) {
	res, err := hc.PostForm(tokenURL(p), form)
	if err != nil {
		return nil, fmt.Errorf("인터넷 연결을 확인해 주세요 (%v)", err)
	}
	defer res.Body.Close()
	var t tokRes
	json.NewDecoder(res.Body).Decode(&t)
	if t.Access == "" {
		d := t.Desc
		if d == "" {
			d = t.Err
		}
		if len(d) > 300 {
			d = d[:300]
		}
		return nil, fmt.Errorf("로그인 실패: %s", d)
	}
	return &t, nil
}

// 로그인 화면에서 돌아온 결과 처리 (/oauth/cb)
func cloudCallback(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	cmu.Lock()
	pa := cpending[q.Get("state")]
	delete(cpending, q.Get("state"))
	cmu.Unlock()
	page := func(ok bool, msg string) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		color := "#167A55"
		if !ok {
			color = "#C03535"
		}
		fmt.Fprintf(w, `<!DOCTYPE html><meta charset="utf-8"><title>성적 확인</title><body style="font-family:'Malgun Gothic',sans-serif;background:#E9ECF6;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="background:#F6F7FC;border-radius:28px;padding:36px 44px;box-shadow:8px 8px 20px rgba(140,150,190,.4)"><h2 style="color:%s;margin:0 0 10px">%s</h2><p style="color:#5E6584">이 창은 닫아도 됩니다. 성적 확인 프로그램으로 돌아가세요.</p></div></body>`, color, msg)
	}
	if pa == nil {
		page(false, "로그인 요청을 찾지 못했습니다. 프로그램에서 다시 시도해 주세요.")
		return
	}
	setSt := func(s string) { cmu.Lock(); cstatus[pa.P] = s; cmu.Unlock() }
	if e := q.Get("error"); e != "" {
		setSt("error: 로그인을 취소했거나 거부되었습니다 (" + e + ")")
		page(false, "연결하지 못했습니다")
		return
	}
	form := url.Values{"client_id": {pa.ClientID}, "code": {q.Get("code")}, "code_verifier": {pa.Verifier}, "grant_type": {"authorization_code"}, "redirect_uri": {pa.Redirect}}
	if pa.P == "g" {
		form.Set("client_secret", pa.Secret)
	} else {
		form.Set("scope", "Files.ReadWrite offline_access User.Read")
	}
	t, err := postToken(pa.P, form)
	if err != nil {
		setSt("error: " + err.Error())
		page(false, "연결하지 못했습니다")
		return
	}
	if t.Refresh == "" {
		setSt("error: 갱신 토큰을 받지 못했습니다. 다시 연결해 주세요.")
		page(false, "연결하지 못했습니다")
		return
	}
	a := &cloudAcct{ClientID: pa.ClientID, Secret: pa.Secret, Refresh: t.Refresh}
	cmu.Lock()
	if pa.P == "g" {
		cstore.G = a
	} else {
		cstore.O = a
	}
	access[pa.P] = t.Access
	accessExp[pa.P] = time.Now().Add(time.Duration(t.Expires-60) * time.Second)
	cmu.Unlock()
	a.User = whoAmI(pa.P, t.Access)
	cmu.Lock()
	saveCloud()
	cstatus[pa.P] = "ok"
	cmu.Unlock()
	page(true, "연결되었습니다")
}

func whoAmI(p, tok string) string {
	var u string
	var v map[string]any
	if p == "g" {
		u = "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)"
	} else {
		u = "https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,mail"
	}
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	res, err := hc.Do(req)
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	json.NewDecoder(res.Body).Decode(&v)
	if p == "g" {
		if us, ok := v["user"].(map[string]any); ok {
			s, _ := us["emailAddress"].(string)
			return s
		}
		return ""
	}
	if s, _ := v["mail"].(string); s != "" {
		return s
	}
	s, _ := v["userPrincipalName"].(string)
	return s
}

func accessToken(p string) (string, error) {
	cmu.Lock()
	a := acct(p)
	if a == nil {
		cmu.Unlock()
		return "", errors.New("클라우드가 연결되어 있지 않습니다. [설정 → 모바일·태블릿]에서 연결해 주세요.")
	}
	if access[p] != "" && time.Now().Before(accessExp[p]) {
		t := access[p]
		cmu.Unlock()
		return t, nil
	}
	form := url.Values{"client_id": {a.ClientID}, "refresh_token": {a.Refresh}, "grant_type": {"refresh_token"}}
	if p == "g" {
		form.Set("client_secret", a.Secret)
	} else {
		form.Set("scope", "Files.ReadWrite offline_access User.Read")
	}
	cmu.Unlock()
	t, err := postToken(p, form)
	if err != nil {
		return "", errors.New("클라우드 로그인이 만료되었습니다. [설정 → 모바일·태블릿]에서 다시 연결해 주세요. (" + err.Error() + ")")
	}
	cmu.Lock()
	defer cmu.Unlock()
	access[p] = t.Access
	accessExp[p] = time.Now().Add(time.Duration(t.Expires-60) * time.Second)
	if t.Refresh != "" && acct(p) != nil {
		acct(p).Refresh = t.Refresh
		saveCloud()
	}
	return t.Access, nil
}

func doJSON(method, u, tok string, body io.Reader, ctype string, out any) (int, error) {
	req, _ := http.NewRequest(method, u, body)
	req.Header.Set("Authorization", "Bearer "+tok)
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	res, err := hc.Do(req)
	if err != nil {
		return 0, fmt.Errorf("인터넷 연결을 확인해 주세요 (%v)", err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		var e struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		json.Unmarshal(b, &e)
		m := e.Error.Message
		if m == "" {
			m = strings.TrimSpace(string(b))
			if len(m) > 200 {
				m = m[:200]
			}
		}
		return res.StatusCode, fmt.Errorf("%d %s", res.StatusCode, m)
	}
	if out != nil {
		json.Unmarshal(b, out)
	}
	return res.StatusCode, nil
}

const cloudFolderName = "성적확인_모바일"

type upRes struct {
	ID  string `json:"id"`
	URL string `json:"url,omitempty"`
}

func cloudUpload(p, name string, data []byte) (*upRes, error) {
	tok, err := accessToken(p)
	if err != nil {
		return nil, err
	}
	if p == "g" {
		cmu.Lock()
		folder := cstore.G.Folder
		cmu.Unlock()
		if folder != "" { // 지워졌는지 확인
			var f struct {
				Trashed bool `json:"trashed"`
			}
			if _, err := doJSON("GET", "https://www.googleapis.com/drive/v3/files/"+folder+"?fields=trashed", tok, nil, "", &f); err != nil || f.Trashed {
				folder = ""
			}
		}
		if folder == "" {
			var f struct {
				ID string `json:"id"`
			}
			mb, _ := json.Marshal(map[string]any{"name": cloudFolderName, "mimeType": "application/vnd.google-apps.folder"})
			if _, err := doJSON("POST", "https://www.googleapis.com/drive/v3/files?fields=id", tok, bytes.NewReader(mb), "application/json", &f); err != nil {
				return nil, fmt.Errorf("구글 드라이브 폴더를 만들지 못했습니다: %v", err)
			}
			folder = f.ID
			cmu.Lock()
			cstore.G.Folder = folder
			saveCloud()
			cmu.Unlock()
		}
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		h := textproto.MIMEHeader{}
		h.Set("Content-Type", "application/json; charset=UTF-8")
		pw, _ := mw.CreatePart(h)
		mb, _ := json.Marshal(map[string]any{"name": name, "parents": []string{folder}})
		pw.Write(mb)
		h2 := textproto.MIMEHeader{}
		h2.Set("Content-Type", "application/octet-stream")
		pw2, _ := mw.CreatePart(h2)
		pw2.Write(data)
		mw.Close()
		var f struct {
			ID string `json:"id"`
		}
		if _, err := doJSON("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", tok, &buf, "multipart/related; boundary="+mw.Boundary(), &f); err != nil {
			return nil, fmt.Errorf("구글 드라이브에 올리지 못했습니다: %v", err)
		}
		pb, _ := json.Marshal(map[string]string{"role": "reader", "type": "anyone"})
		if _, err := doJSON("POST", "https://www.googleapis.com/drive/v3/files/"+f.ID+"/permissions", tok, bytes.NewReader(pb), "application/json", nil); err != nil {
			doJSON("DELETE", "https://www.googleapis.com/drive/v3/files/"+f.ID, tok, nil, "", nil)
			return nil, fmt.Errorf("링크 공유를 켜지 못했습니다. 학교(기관) 구글 계정은 외부 공유가 막혀 있을 수 있어요: %v", err)
		}
		return &upRes{ID: f.ID}, nil
	}
	u := "https://graph.microsoft.com/v1.0/me/drive/root:/" + url.PathEscape(cloudFolderName) + "/" + url.PathEscape(name) + ":/content?@microsoft.graph.conflictBehavior=replace"
	var it struct {
		ID string `json:"id"`
	}
	if _, err := doJSON("PUT", u, tok, bytes.NewReader(data), "application/octet-stream", &it); err != nil {
		return nil, fmt.Errorf("원드라이브에 올리지 못했습니다: %v", err)
	}
	link, err := cloudLink("o", it.ID)
	if err != nil {
		return nil, err
	}
	return &upRes{ID: it.ID, URL: link}, nil
}

// 원드라이브: 로그인 없이 받을 수 있는 임시 주소(약 1시간 유효)
func cloudLink(p, id string) (string, error) {
	if p != "o" {
		return "", nil
	}
	tok, err := accessToken(p)
	if err != nil {
		return "", err
	}
	var it map[string]any
	if _, err := doJSON("GET", "https://graph.microsoft.com/v1.0/me/drive/items/"+url.PathEscape(id)+"?select=id,@microsoft.graph.downloadUrl", tok, nil, "", &it); err != nil {
		return "", fmt.Errorf("원드라이브 주소를 만들지 못했습니다: %v", err)
	}
	s, _ := it["@microsoft.graph.downloadUrl"].(string)
	if s == "" {
		return "", errors.New("원드라이브 내려받기 주소를 받지 못했습니다")
	}
	return s, nil
}

func cloudDelete(p, id string) error {
	tok, err := accessToken(p)
	if err != nil {
		return err
	}
	var u string
	if p == "g" {
		u = "https://www.googleapis.com/drive/v3/files/" + url.PathEscape(id)
	} else {
		u = "https://graph.microsoft.com/v1.0/me/drive/items/" + url.PathEscape(id)
	}
	code, err := doJSON("DELETE", u, tok, nil, "", nil)
	if code == 404 {
		return nil
	}
	return err
}

func registerCloud(mux *http.ServeMux, guard func(http.HandlerFunc) http.HandlerFunc, port string) {
	loadCloud()
	mux.HandleFunc("/oauth/cb", cloudCallback)
	mux.HandleFunc("/api/cloud/status", guard(func(w http.ResponseWriter, r *http.Request) {
		cmu.Lock()
		defer cmu.Unlock()
		out := map[string]any{}
		for _, p := range []string{"g", "o"} {
			a := acct(p)
			m := map[string]any{"connected": a != nil, "state": cstatus[p]}
			if a != nil {
				m["user"] = a.User
				m["clientId"] = a.ClientID
			}
			out[p] = m
		}
		json.NewEncoder(w).Encode(out)
	}))
	mux.HandleFunc("/api/cloud/connect", guard(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ P, ClientID, Secret string }
		json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
		if in.P != "g" && in.P != "o" {
			http.Error(w, "알 수 없는 클라우드", 400)
			return
		}
		if err := cloudConnect(in.P, in.ClientID, in.Secret, port); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		w.Write([]byte("ok"))
	}))
	mux.HandleFunc("/api/cloud/disconnect", guard(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Query().Get("p")
		cmu.Lock()
		if p == "g" {
			cstore.G = nil
		} else {
			cstore.O = nil
		}
		delete(access, p)
		cstatus[p] = ""
		saveCloud()
		cmu.Unlock()
		w.Write([]byte("ok"))
	}))
	mux.HandleFunc("/api/cloud/upload", guard(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ P, Name, Data string }
		if err := json.NewDecoder(io.LimitReader(r.Body, 64<<20)).Decode(&in); err != nil {
			http.Error(w, "잘못된 요청", 400)
			return
		}
		res, err := cloudUpload(in.P, safeName(in.Name), []byte(in.Data))
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		json.NewEncoder(w).Encode(res)
	}))
	mux.HandleFunc("/api/cloud/link", guard(func(w http.ResponseWriter, r *http.Request) {
		s, err := cloudLink(r.URL.Query().Get("p"), r.URL.Query().Get("id"))
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		json.NewEncoder(w).Encode(map[string]string{"url": s})
	}))
	mux.HandleFunc("/api/cloud/delete", guard(func(w http.ResponseWriter, r *http.Request) {
		if err := cloudDelete(r.URL.Query().Get("p"), r.URL.Query().Get("id")); err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		w.Write([]byte("ok"))
	}))
}
