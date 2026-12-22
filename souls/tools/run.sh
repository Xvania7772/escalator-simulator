#!/usr/bin/env bash
# run.sh gpu|cpu|check|import [аргументы godot]: запуск с программным Vulkan, без графики, проверка скриптов, импорт. TMO — предел в секундах
T="${SOULS_TOOLS:-$HOME/souls-tools}"; P="$(cd "$(dirname "$0")/../game" && pwd)"; m=$1; shift; F='^$|Vulkan |Godot Engine|MSAA|OpenGL|editor.*DONE|\[92m|\[0m|icon.png|load_image|main.tscn|resource_format_text|_load \(core'
case $m in
 gpu) timeout ${TMO:-110} xvfb-run -a -s "-screen 0 ${SCR:-1920x1080}x24" "$T/godot" --audio-driver Dummy --path "$P" "$@" 2>&1 | grep --line-buffered -vE "$F";;
 check) timeout 60 "$T/godot" --headless --path "$P" res://dev/check.tscn 2>&1 | grep --line-buffered -vE "$F";;
 import) timeout ${TMO:-300} "$T/godot" --headless --path "$P" --import 2>&1 | grep -E "ERROR|WARN|at:" | grep --line-buffered -vE "$F" | head -20;;
 *) timeout ${TMO:-110} "$T/godot" --headless --path "$P" "$@" 2>&1 | grep --line-buffered -vE "$F";;
esac
