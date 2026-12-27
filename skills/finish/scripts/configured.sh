#!/bin/bash
set -uC
umask 077

usage() {
  cat >&2 <<'USAGE'
Usage: bash configured.sh <absolute academic-os executable> start <config> <academic root> <cursor JSON> <request output> <startup output> [task ID]
       bash configured.sh <absolute academic-os executable> commit <config> <academic root> <startup report> <reviewed input> <request output> <commit output> [snapshot]
       bash configured.sh <absolute academic-os executable> verify <config> <academic root> <commit report> <readback output>
USAGE
  exit 2
}

(( $# >= 2 )) || usage
cli=$1
action=$2
shift 2
[[ "$cli" == /* && -f "$cli" && -x "$cli" ]] || usage
for tool in node jq; do
  command -v "$tool" >/dev/null || {
    printf 'Finish requires %s.\n' "$tool" >&2
    exit 2
  }
done
scripts=$(cd -- "$(dirname -- "$0")" && pwd -P) || exit 2

unused() {
  local output
  for output; do
    if [[ -z "$output" || -e "$output" || -L "$output" ]]; then
      printf 'Finish requires a fresh private output path: %s\n' "$output" >&2
      return 2
    fi
  done
}

finish_report() {
  local output=$1 projection=$2 code=0
  shift 2
  { "$cli" finish "$@" --json || code=$?; } >"$output" || return 2
  if [[ -s "$output" ]]; then
    jq -ce "$projection" <"$output" || {
      (( code != 0 )) || code=2
    }
  elif (( code == 0 )); then
    printf '%s\n' 'Finish returned no JSON report.' >&2
    code=2
  fi
  return "$code"
}

case "$action" in
  start)
    (( $# == 5 || $# == 6 )) || usage
    config=$1 root=$2 cursor=$3 request=$4 report=$5
    shift 5
    unused "$request" "$report" || exit 2
    node "$scripts/inspect.mjs" "$root" "$cursor" "$@" >"$request" || exit "$?"
    finish_report "$report" '
      def receipts: map({sessionId,activityId,digest,phase,kind,taskLink});
      {outcome,target,definitionSha256,failure,error,issue,observations,latestRecord,
       page,tasks,pendingTaskOperations,nextTaskOperationOffset,
       recent:(.recent // [] | receipts),pending:(.pending // [] | receipts),
       workspace:(.workspace | del(.documents))},
      .workspace.documents[]?
    ' --config "$config" --request "$request" --start
    ;;
  commit)
    (( $# == 6 || $# == 7 )) || usage
    config=$1 root=$2 startup=$3 input=$4 request=$5 report=$6
    shift 6
    unused "$request" "$report" || exit 2
    node "$scripts/compose.mjs" "$root" "$startup" "$input" "$@" >"$request" || exit "$?"
    finish_report "$report" '
      {outcome,failure,error,issue,observations,task,clock,
       receipt:(.receipt | {sessionId,activityId,digest,phase,record,taskLink})}
    ' --config "$config" --request "$request"
    ;;
  verify)
    (( $# == 4 )) || usage
    config=$1 root=$2 commit=$3 report=$4 request=$4.inspect.json
    unused "$request" "$report" || exit 2
    node "$scripts/compose.mjs" --verify-record "$root" "$commit" >"$request" || exit "$?"
    finish_report "$report" '
      def receipts: map({sessionId,activityId,digest,phase,record,taskLink});
      {outcome,failure,error,issue,observations,latestRecord,tasks,effort,page,
       pendingTaskOperations,nextTaskOperationOffset,
       recent:(.recent // [] | receipts),pending:(.pending // [] | receipts)}
    ' --config "$config" --request "$request"
    code=$?
    (( code == 0 )) || exit "$code"
    jq -e --slurpfile saved "$commit" '
      $saved[0] as $published |
      def publication: {sessionId,activityId,digest,record,selection};
      .outcome == "inspected" and .target == $published.target and
      .definitionSha256 == $published.definitionSha256 and
      any(.recent[]?, .pending[]?; publication == ($published.receipt | publication))
    ' <"$report" >/dev/null || {
      printf '%s\n' 'No matching publication receipt. Inspect further pages or reconcile before continuing.' >&2
      exit 2
    }
    ;;
  *) usage ;;
esac
