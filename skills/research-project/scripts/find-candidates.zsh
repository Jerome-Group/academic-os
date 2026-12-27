#!/bin/zsh

set -eu
setopt null_glob extended_glob

current=false
chat_route=""
local_identity=""
if [[ "${1:-}" == --current ]]; then
  current=true
  shift
elif [[ "${1:-}" == --learning-chat || "${1:-}" == --exercise-chat ]]; then
  current=true
  chat_route="${1#--}"
  chat_route="${chat_route%-chat}"
  shift
elif [[ "${1:-}" == --local ]]; then
  (( $# >= 2 )) || exit 2
  local_identity="$2"
  shift 2
  [[ -n "$local_identity" && "$local_identity" != */* && "$local_identity" != *$'\n'* ]] || exit 2
fi

normalize_identity() {
  local value="${(L)1}"
  value="${value##[[:space:]]#}"
  value="${value%%[[:space:]]#}"
  REPLY="${value//[[:space:]_-]##/ }"
}

cloud_storage_root="${1:-$HOME/Library/CloudStorage}"
volumes_root="${2:-/Volumes}"

roots=(
  "$cloud_storage_root"/GoogleDrive-*/My\ Drive/Modules/Research(N-/)
  "$volumes_root"/*/My\ Drive/Modules/Research(N-/)
)

ordinary_file() {
  [[ ! -L "$1" && -f "$1" && -r "$1" ]]
}

local_router() {
  local candidate="$1"
  [[ ! -L "$candidate" && -d "$candidate" &&
     ! -e "$candidate/00 Project Admin" && ! -L "$candidate/00 Project Admin" &&
     ! -e "$candidate/00 Module Admin" && ! -L "$candidate/00 Module Admin" ]] &&
    ordinary_file "$candidate/AGENTS.md" &&
    ordinary_file "$candidate/AGENT_INSTRUCTIONS.md"
}

if $current; then
  resolved="${PWD:A}"
  for root in "${roots[@]}"; do
    [[ "${resolved:h}" == "${root:A}" ]] || continue
    if [[ -L "$PWD" || "$resolved" == *$'\n'* || "$resolved" == *$'\r'* ]]; then
      print -ru2 -- "Current Research folder must have an ordinary single-line path"
      exit 2
    fi
    admin="$resolved/00 Project Admin"
    if [[ ! -L "$admin" && -d "$admin" &&
          ! -e "$resolved/00 Module Admin" && ! -L "$resolved/00 Module Admin" ]] &&
        ordinary_file "$admin/10 Project Definition.json" &&
        ordinary_file "$admin/00 Project Profile.md" &&
        ordinary_file "$resolved/AGENTS.md"; then
      if [[ -n "$chat_route" ]]; then
        packet="$(/usr/bin/osascript -l JavaScript "${0:A:h}/read-lesson.js" "$resolved" "$chat_route")"
        print -rl -- standard "$resolved" "$packet"
      else
        print -rl -- standard "$resolved"
      fi
      exit 0
    fi
    if local_router "$resolved"; then
      print -rl -- local "$resolved"
      exit 0
    fi
    print -ru2 -- "No ordinary current Research router at: $resolved"
    exit 2
  done
  exit 0
fi

if [[ -n "$local_identity" ]]; then
  normalize_identity "$local_identity"
  wanted="$REPLY"
  [[ -n "$wanted" ]] || exit 2
  typeset -a local_matches
  for root in "${roots[@]}"; do
    for candidate in "$root"/*(N); do
      normalize_identity "${candidate:t}"
      [[ "$REPLY" == "$wanted" ]] || continue

      admin="$candidate/00 Project Admin"
      canonical="$admin/10 Project Definition.json"
      if [[ -e "$canonical" || -L "$canonical" ]]; then
        [[ -d "$candidate" ]] && continue
      fi
      if ! local_router "$candidate"; then
        print -ru2 -- "No ordinary local Research router at: $candidate"
        exit 2
      fi
      resolved="${candidate:A}"
      (( ${local_matches[(Ie)$resolved]} == 0 )) || continue
      local_matches+=("$resolved")
    done
  done
  if (( ${#local_matches} > 1 )); then
    print -ru2 -- "Ambiguous local Research identity: $local_identity"
    exit 2
  fi
  if (( ${#local_matches} == 1 )); then
    print -r -- "${local_matches[1]}"
  fi
  exit 0
fi

typeset -a emitted
for root in "${roots[@]}"; do
  for candidate in "$root"/*(N-/); do
    canonical="$candidate/00 Project Admin/10 Project Definition.json"
    [[ -e "$canonical" || -L "$canonical" ]] || continue

    resolved="${candidate:A}"
    (( ${emitted[(Ie)$resolved]} == 0 )) || continue
    emitted+=("$resolved")
    print -r -- "$resolved"
  done
done
