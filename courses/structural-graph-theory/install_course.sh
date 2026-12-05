#!/usr/bin/env bash
set -euo pipefail
root_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
destination=${1:-"$HOME/lessons/self_courses/structural_graph_theory_course"}
if [[ -e "$destination" ]]; then echo "Папка уже существует; перенос остановлен: $destination" >&2; exit 1; fi
mkdir -p -- "$(dirname -- "$destination")"
mkdir -- "$destination"
cp -a -- "$root_dir/." "$destination/"
echo "Курс скопирован: $destination"
