#!/usr/bin/env bash
set -euo pipefail

if [[ -t 1 ]] && command -v tput >/dev/null 2>&1 && [[ "$(tput colors 2>/dev/null || echo 0)" -ge 8 ]]; then
  BOLD=$(tput bold); DIM=$(tput dim); RESET=$(tput sgr0)
  BLUE=$(tput setaf 4); GREEN=$(tput setaf 2); YELLOW=$(tput setaf 3)
else
  BOLD=""; DIM=""; RESET=""; BLUE=""; GREEN=""; YELLOW=""
fi

_STAGE_INDEX=0
_MINUTES_ELAPSED=0

_clear() {
  [[ -t 1 ]] || return 0
  if command -v tput >/dev/null 2>&1; then tput clear; else printf '\033[2J\033[3J\033[H'; fi
}

stage() {
  _clear
  _STAGE_INDEX=$((_STAGE_INDEX + 1))
  local remaining=$((TOTAL_MINUTES - _MINUTES_ELAPSED))
  (( remaining < 0 )) && remaining=0
  _MINUTES_ELAPSED=$((_MINUTES_ELAPSED + ${2:-0}))
  printf '\n%s%s▸ Stage %s/%s · %s%s  %s(~%s min left)%s\n' \
    "$BOLD" "$BLUE" "$_STAGE_INDEX" "$TOTAL_STAGES" "$1" "$RESET" "$DIM" "$remaining" "$RESET"
}

say()  { printf '  %s\n' "$1"; }
step() { printf '  %s•%s %s\n' "$BLUE" "$RESET" "$1"; }
note() { printf '  %s%s%s\n' "$DIM" "$1" "$RESET"; }
warn() { printf '  %s⚠ %s%s\n' "$YELLOW" "$1" "$RESET"; }

pause() {
  printf '  %s%s%s ' "$DIM" "${1:-Press Enter to continue}" "$RESET"
  read -r _ || true
}

confirm() {
  local reply=""
  printf '  %s? %s [y/N] ' "$YELLOW" "$1"
  read -r reply || true
  [[ "$reply" =~ ^[Yy] ]]
}

TOTAL_STAGES=8
TOTAL_MINUTES=30
_clear
say "Academic OS Calendar setup · $TOTAL_STAGES stages · about $TOTAL_MINUTES minutes"
note "Review each Google approval in your browser. You can stop and rerun with saved credentials."
pause "Press Enter to start"

HOME_DIR="$(cd ~ && pwd)"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SECRETS_DIR="${ACADEMIC_OS_SECRETS_DIR:-$HOME_DIR/.config/academic-os}"
CONFIG_PATH="${ACADEMIC_OS_CONFIG_PATH:-$SECRETS_DIR/academic-os.config.json}"
READ_CLIENT_PATH="$SECRETS_DIR/calendar-read-client.json"
WRITE_CLIENT_PATH="$SECRETS_DIR/calendar-write-client.json"
READ_CREDENTIAL_PATH="$SECRETS_DIR/calendar-read.credentials.json"
WRITE_CREDENTIAL_PATH="$SECRETS_DIR/calendar-write.credentials.json"
READ_SCOPES="https://www.googleapis.com/auth/calendar.calendarlist.readonly,https://www.googleapis.com/auth/calendar.events.readonly"
WRITE_SCOPES="https://www.googleapis.com/auth/calendar.calendars,https://www.googleapis.com/auth/calendar.events"

require_command() {
  command -v "$1" >/dev/null 2>&1 || {
    warn "required command is unavailable: $1"
    exit 1
  }
}

validate_client_file() {
  jq -e '.installed.client_id and .installed.client_secret and .installed.project_id' \
    "$1" >/dev/null
}

validate_user_credentials() {
  jq -e '.type == "authorized_user" and (.refresh_token | type == "string" and length > 0)' \
    "$1" >/dev/null
}

prompt_value() {
  local variable="$1" prompt="$2" default_value="$3" input
  printf '  %s%s%s ' "$BOLD" "$prompt" "$RESET"
  read -r input || true
  [[ -z "$input" ]] && input="$default_value"
  printf -v "$variable" '%s' "$input"
}

authorize_user_credentials() {
  local role="$1" client_path="$2" scopes="$3" output_path="$4"

  if [[ -e "$output_path" ]]; then
    if ! confirm "Replace the existing $role credential file?"; then
      validate_user_credentials "$output_path" || {
        warn "existing credential is not a valid authorized-user file: $output_path"
        exit 1
      }
      note "kept existing $role credential file"
      return 0
    fi
  fi

  say "A browser approval page will open for the $role Calendar scopes."
  step "Approve only after checking the requested scope level; return here when Google finishes."
  node "$REPO_ROOT/scripts/authorize-google-credentials.mjs" \
    --surface calendar \
    --role "$role" \
    --client "$client_path" \
    --scopes "$scopes" \
    --output "$output_path"
  validate_user_credentials "$output_path" || {
    warn "OAuth helper produced an unexpected credential format"
    exit 1
  }
  note "stored $role user credential at $output_path"
}

write_private_config() {
  local horizon="$1" temporary
  run_cli config validate --config "$CONFIG_PATH" --json
  temporary=$(mktemp "$SECRETS_DIR/academic-os.config.json.XXXXXX")
  jq \
    --arg horizon "$horizon" \
    --arg read_path "$READ_CREDENTIAL_PATH" \
    --arg write_path "$WRITE_CREDENTIAL_PATH" \
    '.calendar = {
      managementHorizon: $horizon,
      credentials: {
        scheduledRead: $read_path,
        interactiveWrite: $write_path
      }
    }' \
    "$CONFIG_PATH" > "$temporary"
  if ! run_cli config validate --config "$temporary" --json; then
    rm -f "$temporary"
    return 1
  fi
  chmod 600 "$temporary"
  mv "$temporary" "$CONFIG_PATH"
}

run_cli() {
  (cd "$REPO_ROOT" && node dist/src/cli.js "$@")
}

stage "Check private inputs" 2
require_command jq
require_command node
require_command npm
[[ -f "$CONFIG_PATH" ]] || { warn "private config is missing: $CONFIG_PATH"; exit 1; }
(cd "$REPO_ROOT" && npm run build)
run_cli config validate --config "$CONFIG_PATH" --json
[[ -f "$READ_CLIENT_PATH" ]] || { warn "read OAuth client is missing: $READ_CLIENT_PATH"; exit 1; }
[[ -f "$WRITE_CLIENT_PATH" ]] || { warn "write OAuth client is missing: $WRITE_CLIENT_PATH"; exit 1; }
validate_client_file "$READ_CLIENT_PATH" || { warn "invalid read OAuth client JSON"; exit 1; }
validate_client_file "$WRITE_CLIENT_PATH" || { warn "invalid write OAuth client JSON"; exit 1; }
chmod 700 "$SECRETS_DIR"
chmod 600 "$READ_CLIENT_PATH" "$WRITE_CLIENT_PATH" "$CONFIG_PATH"
say "Private config and both Desktop OAuth client files are present."
note "No credential contents are printed or committed."

stage "Authorize Calendar read access" 5
pause "Press Enter to start the read-only Google approval"
authorize_user_credentials "read" "$READ_CLIENT_PATH" "$READ_SCOPES" "$READ_CREDENTIAL_PATH"

stage "Authorize Calendar write access" 5
pause "Press Enter to start the interactive-write Google approval"
authorize_user_credentials "write" "$WRITE_CLIENT_PATH" "$WRITE_SCOPES" "$WRITE_CREDENTIAL_PATH"

stage "Configure private academic-os Calendar paths" 3
default_horizon="$(TZ=Asia/Singapore date '+%Y-%m-%dT00:00:00+08:00')"
run_cli config validate --config "$CONFIG_PATH" --json
current_drive_mount=$(jq -er '.driveMount' "$CONFIG_PATH")
current_state_root=$(jq -er '.stateRoot' "$CONFIG_PATH")
management_horizon=""
say "Existing Drive mount: $current_drive_mount"
say "Existing private state root: $current_state_root"
prompt_value management_horizon "Management horizon (Enter for $default_horizon):" "$default_horizon"
write_private_config "$management_horizon"
note "Updated only the private calendar block in $CONFIG_PATH."

stage "Preview Owned-calendar setup" 3
say "The next report is read-only; it will not create calendars."
run_cli calendar setup --config "$CONFIG_PATH" --json

stage "Apply reviewed calendar setup" 3
say "Review the preview above. Only missing secondary calendars may be created."
if confirm "Create the previewed Commitments/Routine calendars and persist exact IDs?"; then
  run_cli calendar setup --config "$CONFIG_PATH" --apply --json
else
  warn "calendar creation was not approved; stopping before any Google write"
  finish
  exit 0
fi

stage "Initial pull-only Calendar Refresh" 3
say "This reads the three Owned calendars and writes only private mirror state."
run_cli calendar refresh --config "$CONFIG_PATH" --json

stage "Install daily local Refresh" 6
say "This installs a per-user macOS LaunchAgent at 05:00 Asia/Singapore."
if confirm "Install the Calendar Refresh LaunchAgent now?"; then
  (cd "$REPO_ROOT" && node scripts/install-calendar-refresh-launchd.mjs --config "$CONFIG_PATH")
else
  note "LaunchAgent installation skipped; it can be run later from the operator guide."
fi

say "Routine/event migration is intentionally not performed by this wizard."
note "Review the exact live series and approve Promotion separately."

say "Calendar setup complete."
