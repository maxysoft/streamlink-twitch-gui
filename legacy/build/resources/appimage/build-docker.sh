#!/usr/bin/env bash
set -e

APPDIR="${1}"
INSTALLDIR="${2}"
LIBDIR="${APPDIR}/usr/lib"


# ----


SELF=$(basename "$(readlink -f "${0}")")
log() {
  echo "[${SELF}] $@"
}
err() {
  log >&2 "$@"
  exit 1
}

[[ $# -lt 3 ]] && err "Invalid arguments"
shift 3

[[ -f /.dockerenv ]] || err "This script is supposed to be run from build.sh inside a docker container"


declare -A DEPS
for dep in "$@"; do
  DEPS["$(cut -d= -f2- <<< "${dep}")"]=$(cut -d= -f1 <<< "${dep}")
done


install_dependencies() {
  log "Installing missing dependencies"

  log "Installing packages: ${DEPS[@]}"
  yum install -y --setopt=tsflags= "${DEPS[@]}"

  log "Copying libraries and license files"
  ( set -x; mkdir -p "${LIBDIR}" )
  for lib in "${!DEPS[@]}"; do
    ( set -x; install -m755 -t "${LIBDIR}" "${lib}" )
    # split packages like libatomic ship their licenses in a sibling package from the same source RPM
    srpm=$(rpm -q --qf '%{SOURCERPM}' "${DEPS["${lib}"]}")
    found=
    for path in $(rpm -qa --qf '%{NAME}\t%{SOURCERPM}\n' \
      | awk -F '\t' -v srpm="${srpm}" '$2 == srpm { print $1 }' \
      | xargs rpm -ql \
      | grep -Ei '^/usr/share/(doc|licenses)/.*(copying|licen[cs]e|readme|terms).*'
    ); do
      # packages preinstalled with tsflags=nodocs list doc files that are not on disk
      [[ -f "${path}" ]] || continue
      ( set -x; install -Dm644 "${path}" "${APPDIR}${path}" )
      found=1
    done
    [[ -n "${found}" ]] || err "No license files found for ${DEPS["${lib}"]}"
  done
}

build_appimage() {
  log "Building appimage"
  [ "${SOURCE_DATE_EPOCH}" ] && mtime="@${SOURCE_DATE_EPOCH}" || mtime=now
  find "${APPDIR}" -exec touch --no-dereference "--date=${mtime}" '{}' '+'
  /usr/local/bin/mksquashfs "${APPDIR}" AppDir.sqfs -comp zstd -root-owned -noappend -b 128k
  cat /usr/local/share/appimage/runtime AppDir.sqfs > output
}

build() {
  install_dependencies
  build_appimage
}

build
