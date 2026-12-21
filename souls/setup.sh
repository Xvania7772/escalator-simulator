#!/usr/bin/env bash
# Ставит инструменты вне репозитория. Можно запускать повторно.
set -euo pipefail
V=4.8-stable; D="${SOULS_TOOLS:-$HOME/souls-tools}"; T="$HOME/.local/share/godot/export_templates/4.8.stable"
mkdir -p "$D/assets" "$T"
dl() { # с докачкой: большие файлы иногда обрываются на середине
  for i in 1 2 3 4 5 6; do curl -sSfL -C - -o "$1.part" "$2" && { mv "$1.part" "$1"; return 0; }; sleep $((i*3)); done
  return 1
}
godot() {
  [ -x "$D/godot" ] && return 0
  dl "$D/g.zip" "https://github.com/godotengine/godot/releases/download/$V/Godot_v${V}_linux.x86_64.zip"
  unzip -qo "$D/g.zip" -d "$D"; mv "$D/Godot_v${V}_linux.x86_64" "$D/godot"; rm "$D/g.zip"
}
templates() {
  [ -f "$T/windows_release_x86_64.exe" ] && return 0
  dl "$D/t.tpz" "https://github.com/godotengine/godot/releases/download/$V/Godot_v${V}_export_templates.tpz"
  unzip -qo -j "$D/t.tpz" templates/version.txt 'templates/web_nothreads_*.zip' 'templates/windows_*_x86_64*.exe' -d "$T"; rm "$D/t.tpz"
}
blender() {
  [ -x "$D/venv/bin/python" ] || python3 -m venv "$D/venv"
  "$D/venv/bin/python" -c 'import bpy, numpy' 2>/dev/null || "$D/venv/bin/pip" install -q bpy numpy pillow
}
kaykit() {
  for r in KayKit-Character-Pack-Adventures-1.0 KayKit-Character-Pack-Skeletons-1.0; do
    [ -d "$D/assets/$r" ] || git clone -q --depth 1 "https://github.com/KayKit-Game-Assets/$r.git" "$D/assets/$r"
  done
}
vulkan() {
  [ -f /usr/share/vulkan/icd.d/lvp_icd.json ] && return 0
  { apt-get update && apt-get install -y mesa-vulkan-drivers; } >"$D/apt.log" 2>&1
}
pids=(); for f in godot templates blender kaykit vulkan; do $f & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
"$D/godot" --version; "$D/venv/bin/python" -c 'import bpy;print("Blender",bpy.app.version_string)'
echo "Готово: $D"
