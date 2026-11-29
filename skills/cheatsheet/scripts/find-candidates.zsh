#!/bin/zsh

set -eu
setopt null_glob

if (( $# == 0 )); then
  candidate="${PWD:A}"
  while [[ "$candidate" != / ]]; do
    if [[ -f "$candidate/docs/40 Cheatsheet Procedure.md" &&
          ( -f "$candidate/00 Module Admin/10 Module Definition.yaml" ||
            -e "$candidate/00 Module Admin/01 Module Records.json" ||
            -L "$candidate/00 Module Admin/01 Module Records.json" ||
            -e "$candidate/00 Module Admin/00 Module.json" ||
            -L "$candidate/00 Module Admin/00 Module.json" ) ]]; then
      print -r -- "$candidate"
      exit 0
    fi
    candidate="${candidate:h}"
  done
  exit 0
fi

module_code="$1"
cloud_storage_root="${2:-$HOME/Library/CloudStorage}"
volumes_root="${3:-/Volumes}"

[[ "$module_code" =~ '^[A-Z][A-Z0-9]+$' ]] || {
  print -u2 -- "module code must be uppercase letters followed by letters or digits"
  exit 2
}

candidates=(
  "$cloud_storage_root"/GoogleDrive-*/My\ Drive/Modules/*/"$module_code"(N-/)
  "$volumes_root"/*/My\ Drive/Modules/*/"$module_code"(N-/)
)

typeset -a emitted
for candidate in "${candidates[@]}"; do
  [[ -f "$candidate/docs/40 Cheatsheet Procedure.md" ]] || continue
  resolved="${candidate:A}"
  (( ${emitted[(Ie)$resolved]} == 0 )) || continue
  emitted+=("$resolved")
  print -r -- "$resolved"
done
