"""Build Wordy’s Mac app, drag-to-install disk image, and ZIP."""
import argparse
import hashlib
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


def build_installer(app, target, work):
    from dmgbuild import build_dmg

    width, height = 560, 350
    icon_y = 160
    artwork = work / 'installer.svg'
    background = work / 'installer.png'
    for scale, image in ((1, background), (2, work / 'installer@2x.png')):
        artwork.write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width * scale}" height="{height * scale}" viewBox="0 0 {width} {height}">
  <rect width="{width}" height="{height}" fill="#f1f4ef"/>
  <text x="{width // 2}" y="72" text-anchor="middle" fill="#1b3328"
    font-family="Helvetica Neue, sans-serif" font-size="26" font-weight="600">Drag Wordy to Applications</text>
  <path transform="translate({width // 2} {icon_y})" d="M -25 0 H 25 M 11 -14 L 25 0 L 11 14"
    fill="none" stroke="#1e7a3c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="{width // 2}" y="263" text-anchor="middle" fill="#34463d"
    font-family="Helvetica Neue, sans-serif" font-size="14">If macOS blocks Wordy, go to System Settings → Privacy &amp; Security.</text>
  <text x="{width // 2}" y="285" text-anchor="middle" fill="#34463d"
    font-family="Helvetica Neue, sans-serif" font-size="14">Choose Open Anyway for Wordy if you trust the download.</text>
</svg>''', encoding='utf-8')
        subprocess.run(['sips', '-s', 'format', 'png', artwork, '--out', image], check=True, stdout=subprocess.DEVNULL)
    build_dmg(str(target), 'Wordy', settings={
        'format': 'UDZO',
        'files': [str(app)],
        'symlinks': {'Applications': '/Applications'},
        'icon_locations': {app.name: (150, icon_y), 'Applications': (width - 150, icon_y)},
        'background': str(background),
        'window_rect': ((140, 140), (width, height)),
        'icon_size': 92,
        'text_size': 13,
    })


REPO = 'https://github.com/Dhwdue/Wordy'
SPARKLE = '2.11.1'
SPARKLE_SHA256 = 'd1ab0b72bb04127d1bc3c530a65521a69399149c772d18937e4b5a18a73ade98'
PUBLIC_KEY = 'KH46NtoDqaD8mkfz18rDawDAZ6rjYX7wOnUAWCC1dRM='


def sparkle_sdk():
    """Use the same verified Sparkle build for embedding and signing releases."""
    sdk = ROOT / 'build' / ('sparkle-' + SPARKLE)
    archive = sdk / f'Sparkle-{SPARKLE}.tar.xz'
    sdk.mkdir(parents=True, exist_ok=True)
    if not archive.is_file():
        url = f'https://github.com/sparkle-project/Sparkle/releases/download/{SPARKLE}/{archive.name}'
        subprocess.run(['curl', '-fLsS', '--retry', '3', '--proto', '=https', '--output', archive, url], check=True)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SPARKLE_SHA256:
        raise SystemExit(f'Unexpected Sparkle checksum. Remove {archive} and retry.')
    subprocess.run(['tar', '-xJf', archive, '-C', sdk], check=True)
    return sdk


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview', action='store_true', help='Use a separate bundle and notebook for local testing.')
    preview = parser.parse_args().preview
    if sys.platform != 'darwin':
        raise SystemExit('Build the Mac app on macOS.')
    sdk = sparkle_sdk()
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
                '--osx-bundle-identifier', 'app.wordy.notebook' + ('.preview' if preview else ''), '--icon', str(tmp / 'Wordy.icns'),
                '--workpath', str(tmp / 'build'), '--specpath', work, '--distpath', str(tmp / 'dist')]
        args.extend(['--add-data', str(ROOT / 'runtime-defaults.json') + ':.'])
        args.extend(['--add-data', str(ROOT / 'LICENSE') + ':licenses/wordy'])
        python_license = Path(sysconfig.get_path('stdlib')) / 'LICENSE.txt'
        args.extend(['--add-data', str(python_license) + ':licenses/python'])
        from importlib.metadata import distribution
        dist = distribution('pyinstaller')
        for file in dist.files:
            if file.name in ('COPYING.txt', 'COPYING', 'LICENSE.txt') and 'licenses' in file.parts:
                args.extend(['--add-data', str(dist.locate_file(file)) + ':licenses/pyinstaller'])
        subprocess.run(args + [str(ROOT / 'desktop.py')], check=True)
        app = tmp / 'dist/Wordy.app'
        interface = app / 'Contents/Resources/interface'
        assets = BrowserAssets(ROOT)
        for file in ('index.html', 'styles.css', 'assets/icon.svg', 'docs/ai-setup.md', 'docs/ai-setup.zh-CN.md'):
            path = interface / file
            path.parent.mkdir(parents=True, exist_ok=True)
            data, _ = assets.read('/' + file)
            if file == 'index.html':
                data = data.replace(b'type="module" src="app.js"', b'src="desktop.js"')
            elif file.endswith('.md'):
                # Keep links between the two guides within the bundled app.
                path = path.with_suffix('.html')
                data = data.replace(b'.md"', b'.html"').replace(b'href="/styles.css"', b'href="../styles.css"')
            path.write_bytes(data)
        subprocess.run([str(ROOT / 'node_modules/.bin/esbuild'), str(ROOT / 'app.js'), '--bundle', '--format=iife',
                        '--target=safari14', f'--outfile={interface / "desktop.js"}'], check=True)
        framework = app / 'Contents/Frameworks/Sparkle.framework'
        subprocess.run(['ditto', sdk / 'Sparkle.framework', framework], check=True)
        license_dir = app / 'Contents/Resources/licenses/sparkle'
        license_dir.mkdir(exist_ok=True)
        (license_dir / 'LICENSE').write_bytes((sdk / 'LICENSE').read_bytes())
        launcher = app / 'Contents/MacOS/Wordy'
        worker = launcher.with_name('wordy-worker')
        launcher.rename(worker)
        subprocess.run(['clang', '-Os', '-mmacosx-version-min=11.0', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit', '-framework', 'Carbon',
                        '-F', str(sdk), str(ROOT / 'scripts/launcher.m'), '-o', str(launcher)], check=True)
        info = app / 'Contents/Info.plist'
        with info.open('rb') as f:
            metadata = plistlib.load(f)
        metadata.update(CFBundleShortVersionString='0.4.0', CFBundleVersion='13', WordyRepository=REPO, LSMinimumSystemVersion='11.0',
                        CFBundleDisplayName='Wordy Preview' if preview else 'Wordy',
                        LSMultipleInstancesProhibited=True,
                        NSAppTransportSecurity={'NSAllowsArbitraryLoads': True})
        if not preview:
            metadata.update(SUFeedURL=REPO + '/releases/latest/download/appcast.xml',
                            SUPublicEDKey=PUBLIC_KEY, SUEnableAutomaticChecks=False,
                            SUAutomaticallyUpdate=False, SUVerifyUpdateBeforeExtraction=True,
                            SURequireSignedFeed=True, SURequireFeedBundleIdentifier=True)
        with info.open('wb') as f:
            plistlib.dump(metadata, f)
        subprocess.run(['codesign', '--force', '--sign', '-', '--identifier', 'app.wordy.worker', str(worker)], check=True)
        subprocess.run(['codesign', '--force', '--sign', '-', str(app)], check=True)
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
        if preview:
            app = app.rename(app.with_name('Wordy Preview.app'))
        target = DIST / (('Wordy-Preview' if preview else 'Wordy') + '-macOS-' + platform.machine())
        archive = target.with_suffix('.zip')
        subprocess.run(['ditto', '-c', '-k', '--norsrc', '--keepParent', str(app), str(archive)], check=True)
        print(archive)
        if not preview:
            installer = target.with_suffix('.dmg')
            build_installer(app, installer, tmp)
            print(installer)


if __name__ == '__main__':
    main()
