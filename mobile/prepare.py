# Runs after "npx cap add android": web address, camera, icons and version.
import json, os, re, shutil, glob
from pathlib import Path

def edit(path, old, new):
    p = Path(path)
    s = p.read_text()
    assert old in s, f'{old!r} not found in {path}'
    p.write_text(s.replace(old, new, 1))

assets = Path('android/app/src/main/assets/public')
# The GitHub variable API_URL can point the app somewhere else; without it, the app uses the live site.
url = (os.environ.get('API_URL', '').strip() or 'https://saaq-cloth.vercel.app').rstrip('/')
assert url.startswith('https://'), 'API_URL must start with https://'
(assets / 'config.js').write_text(f'window.API_BASE = {json.dumps(url)}\n')
# The pages are inside the app, and older Android web views block Capacitor's own script under this rule.
index = assets / 'index.html'
index.write_text(re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n?', '', index.read_text()))

manifest = 'android/app/src/main/AndroidManifest.xml'
edit(manifest, 'android:allowBackup="true"', 'android:allowBackup="false"')
edit(manifest, '    <application', '    <queries>\n        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>\n    </queries>\n\n    <application')

res = Path('android/app/src/main/res')
shutil.rmtree(res / 'mipmap-anydpi-v26', ignore_errors=True)
for folder in glob.glob('icons/mipmap-*'):
    for icon in Path(folder).glob('*.png'):
        shutil.copy(icon, res / Path(folder).name / icon.name)
for splash in res.glob('drawable*/splash.png'):
    shutil.copy('icons/splash.png', splash)

gradle = 'android/app/build.gradle'
build = int(os.environ.get("GITHUB_RUN_NUMBER", "1"))
edit(gradle, 'versionCode 1', f'versionCode {build}')
# The same number as the release tag (v1.0.N), so update apps can tell which version is installed.
edit(gradle, 'versionName "1.0"', f'versionName "{os.environ.get("VERSION") or f"1.0.{build}"}"')
