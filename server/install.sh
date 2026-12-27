#!/usr/bin/env bash
# 성적 확인 — 나만 쓰는 모바일 앱 서버 설치 (M6 Ubuntu)
# 다시 실행하면 서버만 새 버전으로 바꾸고, 서버 열쇠와 자료는 그대로 둡니다.
set -euo pipefail
DOMAIN="${DOMAIN:-grades.hanidayo.kr}"
DIR="$HOME/sgserver"
RAW="https://raw.githubusercontent.com/hanidayo/schoolgrades/main/server"
mkdir -p "$DIR"
echo "▶ 서버 파일 받기"
curl -fsSL "$RAW/sgserver.py" -o "$DIR/sgserver.py.new" && mv "$DIR/sgserver.py.new" "$DIR/sgserver.py"
chmod 700 "$DIR"
python3 "$DIR/sgserver.py" update-app >/dev/null || true
TOKEN="$(python3 "$DIR/sgserver.py" token)"
PORT="$(python3 -c "import json;print(json.load(open('$DIR/config.json'))['port'])")"

echo "▶ 자동 실행 등록 (sudo 비밀번호를 물을 수 있습니다)"
sudo tee /etc/systemd/system/sgserver.service >/dev/null <<EOF
[Unit]
Description=성적 확인 모바일 앱 서버
After=network-online.target

[Service]
User=$USER
WorkingDirectory=$DIR
ExecStart=/usr/bin/python3 $DIR/sgserver.py
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now sgserver >/dev/null 2>&1 || true
sudo systemctl restart sgserver
sleep 1
systemctl is-active --quiet sgserver && echo "  서버 실행 중 (127.0.0.1:$PORT)" || { echo "  서버가 켜지지 않았습니다: journalctl -u sgserver -n 30"; exit 1; }

echo "▶ Caddy 주소 연결 ($DOMAIN)"
CF=/etc/caddy/Caddyfile
if [ -f "$CF" ]; then
  if grep -q "^$DOMAIN" "$CF"; then
    echo "  이미 등록되어 있습니다"
  else
    printf '\n%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$PORT" | sudo tee -a "$CF" >/dev/null
    sudo caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1 && sudo systemctl reload caddy && echo "  등록했습니다" || echo "  Caddy 설정 확인 필요: sudo caddy validate --config $CF"
  fi
else
  echo "  /etc/caddy/Caddyfile 을 찾지 못했습니다. Caddy 설정에 아래를 넣어 주세요:"
  printf '  %s {\n  \treverse_proxy 127.0.0.1:%s\n  }\n' "$DOMAIN" "$PORT"
fi

echo
echo "================ 완료 ================"
echo " 주소      : https://$DOMAIN"
echo " 서버 열쇠 : $TOKEN"
echo " (PC 프로그램 [설정 → 내 모바일 앱]에 주소와 서버 열쇠를 넣으세요)"
echo "======================================"
