#!/usr/bin/env bash
# Builds downloads/ from a Driftwrite checkout. Needs Arch (makepkg).
# Same-named files are overwritten; remove old versions by hand.
#   driftwrite/build-packages.sh ../Driftwrite
set -euo pipefail
src="$(cd "${1:?path to the Driftwrite checkout}" && pwd)"
out="$(cd "$(dirname "$0")" && pwd)/downloads"
ver="$(sed -n 's/^version = "\(.*\)"/\1/p' "$src/pyproject.toml")"
work="$(mktemp -d)"; trap 'rm -rf "${work:?}"' EXIT
git -C "$src" archive --format=tar.gz --prefix="driftwrite-$ver/" -o "$work/driftwrite-$ver.tar.gz" HEAD
cat > "$work/PKGBUILD" <<PKG
pkgname=driftwrite
pkgver=$ver
pkgrel=1
pkgdesc="Distraction-free, forward-only writing app"
arch=('any')
url="https://thelimbostudio.com/driftwrite/"
license=('Apache-2.0')
depends=('python' 'gtk4' 'python-gobject')
optdepends=('python-pyenchant: spell check' 'hunspell-en_us: English dictionary')
source=("driftwrite-$ver.tar.gz")
sha256sums=('SKIP')
package() {
  cd "driftwrite-$ver"
  install -d "\$pkgdir/usr/lib/driftwrite" "\$pkgdir/usr/bin" "\$pkgdir/usr/share/icons"
  cp -r bin driftwrite "\$pkgdir/usr/lib/driftwrite/"
  ln -s /usr/lib/driftwrite/bin/driftwrite "\$pkgdir/usr/bin/driftwrite"
  cp -r data/icons/hicolor "\$pkgdir/usr/share/icons/"
  install -Dm644 data/io.github.driftwrite.Driftwrite.desktop -t "\$pkgdir/usr/share/applications/"
  install -Dm644 LICENSE -t "\$pkgdir/usr/share/licenses/driftwrite/"
}
PKG
(cd "$work" && PKGEXT=.pkg.tar.zst PKGDEST="$work" PACKAGER="The Limbo Studio <contact@thelimbostudio.com>" BUILDDIR="$work/build" makepkg -f --nodeps)
cp "$work/driftwrite-$ver.tar.gz" "$work/driftwrite-$ver-1-any.pkg.tar.zst" "$out/"
(cd "$out" && sha256sum "driftwrite-$ver.tar.gz" "driftwrite-$ver-1-any.pkg.tar.zst" > SHA256SUMS)
