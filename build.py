"""web/ 폴더의 파일을 한 HTML로 합쳐 launcher/app.html 을 만듭니다."""
import base64, pathlib
ROOT = pathlib.Path(__file__).resolve().parent
W = ROOT / 'web'
r = lambda n: (W / n).read_text(encoding='utf-8')
ICON = base64.b64encode((ROOT / 'icon' / 'i128.png').read_bytes()).decode()
html = f'''<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>성적 확인</title>
<link rel="icon" type="image/png" href="data:image/png;base64,{ICON}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@400;500;700;900&display=swap">
<style id="css-student">{r('student.css')}</style>
<style>{r('app.css')}</style></head>
<body><div id="app"></div><div id="kiosk-root"></div><div id="print-root"></div>
<script id="src-xio">{r('xlsxio.js')}</script>
<script id="src-core">{r('core.js')}</script>
<script id="src-sv">{r('studentview.js')}</script>
<script>{r('app.js')}</script>
</body></html>'''
(ROOT / 'launcher' / 'app.html').write_text(html, encoding='utf-8')
print('launcher/app.html', len(html))
