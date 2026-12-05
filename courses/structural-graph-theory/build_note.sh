#!/usr/bin/env bash
set -euo pipefail
root_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if (($# > 1)); then echo "Использование: $0 [номер 1–30]" >&2; exit 2; fi
if (($#)); then raw_number=$1; else read -r -p "Номер урока (1–30): " raw_number; fi
if [[ ! $raw_number =~ ^[0-9]{1,2}$ ]]; then echo "Нужен номер 1–30" >&2; exit 2; fi
number=$((10#$raw_number))
if ((number < 1 || number > 30)); then echo "Нужен номер 1–30" >&2; exit 2; fi
exec python3 "$root_dir/scripts/build.py" --number "$number"
