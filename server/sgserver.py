#!/usr/bin/env python3
"""성적 확인 — 나만 쓰는 모바일 앱 서버 (M6용)

- 모바일 앱 화면(www/index.html)을 보여 주고, PC 프로그램과 휴대폰이 주고받는 자료를 보관합니다.
- 자료는 PC 프로그램에서 이미 암호화되어 옵니다. 서버는 여는 열쇠를 모르고, 암호문만 저장합니다.
- 서버 열쇠(token)가 맞는 요청만 받습니다. 기한이 지나도 자료를 지우지 않습니다.
표준 라이브러리만 씁니다 (python3 sgserver.py).
"""
import hmac, json, os, secrets, sys, threading, time, urllib.request
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'data')
WWW = os.path.join(HERE, 'www')
CONF = os.path.join(HERE, 'config.json')
APP_URL = 'https://raw.githubusercontent.com/hanidayo/schoolgrades/main/docs/my/index.html'
MAX_BODY = 40 << 20
LOCK = threading.Lock()
FAILS = {}  # ip -> [count, until]


def load_conf():
    if os.path.exists(CONF):
        with open(CONF, encoding='utf-8') as f:
            c = json.load(f)
    else:
        c = {}
    changed = False
    if not c.get('token'):
        c['token'] = secrets.token_urlsafe(24); changed = True
    c.setdefault('port', 18096); c.setdefault('host', '127.0.0.1'); c.setdefault('keep_history', 30)
    if changed or not os.path.exists(CONF):
        with open(CONF, 'w', encoding='utf-8') as f:
            json.dump(c, f, ensure_ascii=False, indent=2)
        os.chmod(CONF, 0o600)
    return c


CFG = load_conf()
os.makedirs(os.path.join(DATA, 'edits'), exist_ok=True)
os.makedirs(os.path.join(DATA, 'history'), exist_ok=True)
os.makedirs(WWW, exist_ok=True)


def db_version():
    try:
        with open(os.path.join(DATA, 'db.v')) as f:
            return int(f.read().strip() or 0)
    except Exception:
        return 0


def write_atomic(path, data: bytes):
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)


def refresh_app():
    """GitHub에서 최신 모바일 앱 화면을 받아 둡니다 (실패해도 기존 화면 유지)."""
    try:
        with urllib.request.urlopen(APP_URL, timeout=20) as r:
            b = r.read()
        if b.startswith(b'<!DOCTYPE html') and len(b) > 10000:
            write_atomic(os.path.join(WWW, 'index.html'), b)
            return True
    except Exception as e:
        print('앱 화면 받기 실패:', e, file=sys.stderr)
    return False


def app_updater():
    while True:
        time.sleep(6 * 3600)
        refresh_app()


class H(BaseHTTPRequestHandler):
    server_version = 'sgserver/1'

    def log_message(self, fmt, *a):
        sys.stderr.write('%s %s\n' % (self.address_string(), fmt % a))

    def client_ip(self):
        return self.headers.get('X-Forwarded-For', self.client_address[0]).split(',')[0].strip()

    def send(self, code, body=b'', ctype='application/json; charset=utf-8', extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        if self.path.startswith('/api/'):
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Headers', 'X-SG-Token, Content-Type')
            self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def authed(self):
        ip = self.client_ip(); now = time.time()
        f = FAILS.get(ip)
        if f and f[1] > now:
            self.send(429, {'error': '잠시 뒤 다시 하세요'}); return False
        tok = self.headers.get('X-SG-Token', '')
        if hmac.compare_digest(tok.encode(), CFG['token'].encode()):
            FAILS.pop(ip, None); return True
        c = (f[0] if f else 0) + 1
        FAILS[ip] = [c, now + (60 if c >= 5 else 0)]
        time.sleep(1)
        self.send(401, {'error': '서버 열쇠가 맞지 않습니다'}); return False

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX_BODY:
            raise ValueError('크기가 맞지 않습니다')
        return self.rfile.read(n)

    def do_OPTIONS(self):
        self.send(204)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        p = self.path.split('?')[0]
        if p in ('/', '/index.html'):
            f = os.path.join(WWW, 'index.html')
            if not os.path.exists(f):
                refresh_app()
            if os.path.exists(f):
                with open(f, 'rb') as fh:
                    return self.send(200, fh.read(), 'text/html; charset=utf-8')
            return self.send(503, '앱 화면을 아직 받지 못했습니다', 'text/plain; charset=utf-8')
        if p == '/api/ping':
            if not self.authed(): return
            info = {'ok': True, 'version': 1}
            pk = os.path.join(DATA, 'pkg.json')
            if os.path.exists(pk):
                info['pkgAt'] = int(os.path.getmtime(pk) * 1000)
            info['edits'] = len(os.listdir(os.path.join(DATA, 'edits')))
            return self.send(200, info)
        if p in ('/api/db', '/api/db/head'):
            if not self.authed(): return
            f = os.path.join(DATA, 'db.json')
            if not os.path.exists(f):
                return self.send(200, {'v': 0})
            if p == '/api/db/head':
                return self.send(200, {'v': db_version()})
            with open(f, 'rb') as fh:
                return self.send(200, fh.read())
        if p == '/api/pkg':
            if not self.authed(): return
            pk = os.path.join(DATA, 'pkg.json')
            if not os.path.exists(pk):
                return self.send(404, {'error': '아직 올라온 자료가 없습니다'})
            with open(pk, 'rb') as fh:
                b = fh.read()
            etag = '"%d"' % int(os.path.getmtime(pk) * 1000)
            if self.headers.get('If-None-Match') == etag:
                return self.send(304, b'', extra={'ETag': etag})
            return self.send(200, b, extra={'ETag': etag})
        if p == '/api/edits':
            if not self.authed(): return
            d = os.path.join(DATA, 'edits'); out = []
            for n in sorted(os.listdir(d)):
                if n.endswith('.json'):
                    try:
                        with open(os.path.join(d, n), encoding='utf-8') as fh:
                            out.append({'id': n[:-5], 'box': json.load(fh)})
                    except Exception:
                        pass
            return self.send(200, out)
        self.send(404, {'error': 'not found'})

    def do_PUT(self):
        if self.path.split('?')[0] == '/api/db':
            return self.put_db()
        if self.path.split('?')[0] != '/api/pkg':
            return self.send(404, {'error': 'not found'})
        if not self.authed(): return
        try:
            b = self.body(); box = json.loads(b)
            if box.get('sg') != 1 or box.get('kind') != 'mine' or 'c' not in box:
                raise ValueError('성적 확인 자료가 아닙니다')
        except Exception as e:
            return self.send(400, {'error': str(e)})
        with LOCK:
            pk = os.path.join(DATA, 'pkg.json')
            if os.path.exists(pk):  # 이전 자료는 기록으로 남김 (최근 N개)
                h = os.path.join(DATA, 'history', time.strftime('%Y%m%d-%H%M%S') + '.json')
                os.replace(pk, h)
                hs = sorted(os.listdir(os.path.join(DATA, 'history')))
                for old in hs[:-int(CFG.get('keep_history', 30))]:
                    os.remove(os.path.join(DATA, 'history', old))
            write_atomic(pk, b)
        self.send(200, {'ok': True, 'at': int(time.time() * 1000)})

    def put_db(self):
        # 자료 통째로 올리기: base(이 기기가 마지막으로 맞춘 판 번호)가 지금 판과 같을 때만 받는다
        if not self.authed(): return
        q = self.path.split('?', 1)[1] if '?' in self.path else ''
        try:
            base = int(dict(kv.split('=', 1) for kv in q.split('&') if '=' in kv).get('base', '-1'))
            b = self.body(); box = json.loads(b)
            if box.get('sg') != 1 or box.get('kind') != 'db' or 'c' not in box:
                raise ValueError('성적 확인 자료가 아닙니다')
        except Exception as e:
            return self.send(400, {'error': str(e)})
        with LOCK:
            cur = db_version()
            if base != cur:
                return self.send(409, {'error': '다른 기기에서 먼저 바뀌었습니다', 'v': cur})
            f = os.path.join(DATA, 'db.json')
            if os.path.exists(f):
                h = os.path.join(DATA, 'history', 'db-' + time.strftime('%Y%m%d-%H%M%S') + '.json')
                os.replace(f, h)
                hs = sorted(x for x in os.listdir(os.path.join(DATA, 'history')) if x.startswith('db-'))
                for old in hs[:-int(CFG.get('keep_history', 30))]:
                    os.remove(os.path.join(DATA, 'history', old))
            v = cur + 1
            write_atomic(f, json.dumps({'v': v, 'at': int(time.time() * 1000), 'by': box.get('by', ''), 'box': box}, ensure_ascii=False).encode())
            write_atomic(os.path.join(DATA, 'db.v'), str(v).encode())
        self.send(200, {'ok': True, 'v': v})

    def do_POST(self):
        if self.path.split('?')[0] != '/api/edits':
            return self.send(404, {'error': 'not found'})
        if not self.authed(): return
        try:
            b = self.body(); box = json.loads(b)
            if box.get('sg') != 1 or box.get('kind') != 'mine-edits' or 'c' not in box:
                raise ValueError('수정 내용이 아닙니다')
        except Exception as e:
            return self.send(400, {'error': str(e)})
        eid = time.strftime('%Y%m%d%H%M%S') + '-' + secrets.token_hex(4)
        write_atomic(os.path.join(DATA, 'edits', eid + '.json'), b)
        self.send(200, {'ok': True, 'id': eid})

    def do_DELETE(self):
        if self.path.split('?')[0] != '/api/edits':
            return self.send(404, {'error': 'not found'})
        if not self.authed(): return
        q = self.path.split('?', 1)[1] if '?' in self.path else ''
        ids = [x for x in dict(kv.split('=', 1) for kv in q.split('&') if '=' in kv).get('ids', '').split(',') if x]
        n = 0
        for i in ids:
            if all(ch.isalnum() or ch == '-' for ch in i):
                f = os.path.join(DATA, 'edits', i + '.json')
                if os.path.exists(f):
                    os.remove(f); n += 1
        self.send(200, {'ok': True, 'deleted': n})


def main():
    if len(sys.argv) > 1 and sys.argv[1] == 'token':
        print(CFG['token']); return
    if len(sys.argv) > 1 and sys.argv[1] == 'update-app':
        print('ok' if refresh_app() else 'fail'); return
    if not os.path.exists(os.path.join(WWW, 'index.html')):
        refresh_app()
    threading.Thread(target=app_updater, daemon=True).start()
    srv = ThreadingHTTPServer((CFG['host'], int(CFG['port'])), H)
    print('성적 확인 서버: http://%s:%s' % (CFG['host'], CFG['port']))
    srv.serve_forever()


if __name__ == '__main__':
    main()
