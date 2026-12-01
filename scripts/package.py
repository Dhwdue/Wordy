"""Build the self-contained Wordy Mac app and its release ZIP."""
from pathlib import Path
import platform
import plistlib
import subprocess
import sys
import sysconfig
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
# This script is also run directly, with scripts/ as Python's import root.
sys.path.insert(0, str(ROOT))
from wordy.assets import BrowserAssets


def main():
    if sys.platform != 'darwin':
        raise SystemExit('Build the Mac app on macOS.')
    DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        tmp = Path(work)
        iconset = tmp / 'Wordy.iconset'
        iconset.mkdir()
        subprocess.run(['sips', '-s', 'format', 'png', ROOT / 'assets/icon.svg', '--out', tmp / 'icon.png'], check=True, stdout=subprocess.DEVNULL)
        for size in (16, 32, 128, 256, 512):
            for scale in (1, 2):
                px = str(size * scale)
                name = 'icon_%dx%d%s.png' % (size, size, '@2x' if scale == 2 else '')
                subprocess.run(['sips', '-z', px, px, tmp / 'icon.png', '--out', iconset / name], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(['iconutil', '-c', 'icns', iconset], check=True)
        args = [sys.executable, '-m', 'PyInstaller', '--windowed', '--onedir', '--name', 'Wordy',
                '--osx-bundle-identifier', 'app.wordy.notebook', '--icon', str(tmp / 'Wordy.icns'),
                '--workpath', str(tmp / 'build'), '--specpath', work, '--distpath', str(tmp / 'dist')]
        for file in BrowserAssets(ROOT):
            args.extend(['--add-data', str(ROOT / file) + ':' + str(Path(file).parent)])
        args.extend(['--add-data', str(ROOT / 'LICENSE') + ':licenses/wordy'])
        python_license = Path(sysconfig.get_path('stdlib')) / 'LICENSE.txt'
        args.extend(['--add-data', str(python_license) + ':licenses/python'])
        from importlib.metadata import distribution
        dist = distribution('pyinstaller')
        for file in dist.files:
            if file.name in ('COPYING.txt', 'COPYING', 'LICENSE.txt') and 'licenses' in file.parts:
                args.extend(['--add-data', str(dist.locate_file(file)) + ':licenses/pyinstaller'])
        subprocess.run(args + [str(ROOT / 'bridge.py')], check=True)
        app = tmp / 'dist/Wordy.app'
        launcher = app / 'Contents/MacOS/Wordy'
        launcher.rename(launcher.with_name('wordy-server'))
        subprocess.run(['clang', '-Os', '-mmacosx-version-min=11.0', '-fobjc-arc', '-framework', 'Foundation',
                        str(ROOT / 'scripts/launcher.m'), '-o', str(launcher)], check=True)
        info = app / 'Contents/Info.plist'
        with info.open('rb') as f:
            metadata = plistlib.load(f)
        metadata.update(CFBundleShortVersionString='0.1.2', CFBundleVersion='3', LSMinimumSystemVersion='11.0')
        metadata['LSUIElement'] = True  # The browser window contains the Quit button.
        with info.open('wb') as f:
            plistlib.dump(metadata, f)
        subprocess.run(['codesign', '--force', '--sign', '-', '--identifier', 'app.wordy.server',
                        str(launcher.with_name('wordy-server'))], check=True)
        subprocess.run(['codesign', '--force', '--sign', '-', str(app)], check=True)
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
        target = DIST / ('Wordy-macOS-' + platform.machine() + '.zip')
        subprocess.run(['ditto', '-c', '-k', '--norsrc', '--keepParent', str(app), str(target)], check=True)
        print(target)


if __name__ == '__main__':
    main()
