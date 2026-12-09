#!/bin/sh
# 윈도우용 실행 파일 만들기 (Go 1.22 이상 필요)
set -e
cd "$(dirname "$0")"
python3 build.py
cd launcher
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H=windowsgui -s -w" -o ../dist/schoolgrades.exe .
echo "dist/schoolgrades.exe 완성"
