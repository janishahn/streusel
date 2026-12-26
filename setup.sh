#!/usr/bin/env bash
# Install native tools in the user data directory on Ubuntu 24.04 x86-64.
set -euo pipefail
home=${XDG_DATA_HOME:-$HOME/.local/share}/strudel-studio
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$home"/{usr/bin,sfz}
room=false
samples=false
banks=false
for opt in "$@"; do
  case "$opt" in
    --room) room=true ;;
    --samples) samples=true ;;
    --banks) samples=true; banks=true ;;
    *) echo "Unknown option: $opt" >&2; exit 1 ;;
  esac
done
for tool in uv ffmpeg; do
  command -v "$tool" >/dev/null || { echo "Install $tool first" >&2; exit 1; }
done
install_packages() (
  cd "$tmp"
  apt-get download "$@"
  for package in *.deb; do dpkg-deb -x "$package" "$home"; done
)
if [[ ! -x "$home/usr/bin/csound" ]] && ! command -v csound >/dev/null; then
  install_packages csound csound-data libcsound64-6.0 liblo7 libportaudio2 libportmidi0
fi
if $room; then
  if [[ ! -x "$home/usr/bin/faust" ]]; then
    install_packages faust faust-common libfaust2t64 libmicrohttpd12t64 libllvm17t64 libsndfile1-dev
  fi
  LD_LIBRARY_PATH="$home/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}" \
    "$home/usr/bin/faust" -I "$home/usr/share/faust" -a "$home/usr/share/faust/sndfile.cpp" \
    src/room.dsp -o "$tmp/room.cpp"
  g++ -DFILE_MODE=INPUT_OUTPUT_FILE -O3 -I"$home/usr/include" "$tmp/room.cpp" -l:libsndfile.so.1 -o "$home/usr/bin/studio-room"
fi
if $samples && [[ ! -x "$home/usr/bin/sfizz_render" ]] && ! command -v sfizz_render >/dev/null; then
  git clone --filter=blob:none --no-checkout https://github.com/sfztools/sfizz.git "$tmp/sfizz"
  git -C "$tmp/sfizz" checkout b5c5ba495c65ff2b870421b1150aeb1929d0a8bc
  git -C "$tmp/sfizz" submodule update --init --recursive
  cmake -S "$tmp/sfizz" -B "$tmp/build" -G Ninja -DCMAKE_BUILD_TYPE=Release -DSFIZZ_JACK=OFF -DSFIZZ_RENDER=ON
  cmake --build "$tmp/build" --target sfizz_render -j4
  install "$tmp/build/clients/sfizz_render" "$home/usr/bin/"
fi
if $banks; then
  library() {
    local dir="$home/sfz/$1"
    if [[ ! -d "$dir/.git" ]]; then
      git clone --filter=blob:none --no-checkout "https://github.com/sfzinstruments/$1.git" "$dir"
    fi
    git -C "$dir" sparse-checkout set --no-cone '/*' '!*.mp3'
    git -C "$dir" checkout "$2"
  }
  library jlearman.jRhodes3d 4508215a0ec6613a2af19d6f4dc7b329e0e7bba0
  library MTG.SoloSax b494d256549b3d088fdec176ce82867f8a1f58b2
  library WilkinsonAudio.NakedDrums 407732a548606ac715ad8f3fbac63d9f4df77c0d
fi
