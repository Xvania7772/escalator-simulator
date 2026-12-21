#!/usr/bin/env bash
# Собирает эталонную сцену с нуля: build.sh <папка проекта> [hero|game|face]. Сначала запусти souls/setup.sh.
set -euo pipefail
R="$(cd "$(dirname "$0")" && pwd)"; T="${SOULS_TOOLS:-$HOME/souls-tools}"; P="$(mkdir -p "$1" && cd "$1" && pwd)"; SHOT="${2:-hero}"; PY="$T/venv/bin/python"
cp "$R"/*.gd "$R/project.godot" "$P/"
for n in keyframe turntable mask_view; do printf '[gd_scene load_steps=2 format=3]\n[ext_resource type="Script" path="res://%s.gd" id="1"]\n[node name="M" type="Node3D"]\nscript = ExtResource("1")\n' $n > "$P/$n.tscn"; done; cp "$P/keyframe.tscn" "$P/main.tscn"
python3 "$R/fetch_assets.py" "$P"
K="$P/ph/models/antique_katana_01"; cp "$K"/textures/*.jpg "$P/"
"$PY" "$R/mask_tex.py" "$P"; "$PY" "$R/moon_tex.py" "$P/moon.png"
"$PY" "$R/env.py" "$P/env.glb" >"$P/env.log" 2>&1
KN="$(find "$T/assets" -name Knight.glb | head -1)"
"$PY" "$R/hero.py" "$KN" "$K/antique_katana_01.gltf" "$P/hero.glb" ${CLIPS:-Idle,2H_Melee_Idle,Walking_A,Running_A,2H_Melee_Attack_Slice,T-Pose} >"$P/hero.log" 2>&1
"$T/godot" --headless --path "$P" --import >"$P/import.log" 2>&1
xvfb-run -a -s "-screen 0 1920x1080x24" "$T/godot" --audio-driver Dummy --path "$P" --resolution ${RES:-1280x720} res://keyframe.tscn -- shot=$SHOT frames=${FRAMES:-8} out="$P/$SHOT.png" 2>&1 | grep SHOT
