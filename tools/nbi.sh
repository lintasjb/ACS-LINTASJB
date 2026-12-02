#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — CLI Northbound Interface (NBI) GenieACS
#
#  Penggunaan:
#    ./tools/nbi.sh devices ['{"_lastInform":{"$gt":"..."}}']
#    ./tools/nbi.sh device <device_id>
#    ./tools/nbi.sh reboot <device_id>
#    ./tools/nbi.sh refresh <device_id> InternetGatewayDevice.DeviceInfo
#    ./tools/nbi.sh set <device_id> <parameter> <value> [type]
#    ./tools/nbi.sh provision <device_id> <provision> [arg...]
#    ./tools/nbi.sh download <device_id> <file> [fileType]
#    ./tools/nbi.sh task <device_id> '<json-task>'
#    ./tools/nbi.sh tag <device_id> <tag>
#    ./tools/nbi.sh untag <device_id> <tag>
#    ./tools/nbi.sh delete <device_id>
#    ./tools/nbi.sh raw <METHOD> <path> [json-body]
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

BASE="${NBI_BASE:-http://127.0.0.1:${NBI_HOST_PORT:-7557}}"

if ! command -v curl >/dev/null 2>&1; then
  echo "ERROR: curl tidak ditemukan." >&2
  exit 1
fi

pretty() {
  if command -v jq >/dev/null 2>&1; then
    jq .
  else
    cat
  fi
}

urlencode() {
  if command -v jq >/dev/null 2>&1; then
    printf '%s' "$1" | jq -sRr @uri
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import sys,urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"
  else
    # Fallback: cukup untuk device ID standar GenieACS.
    printf '%s' "$1" | sed -e 's/%/%25/g' -e 's/ /%20/g' -e 's/#/%23/g' -e 's/?/%3F/g' -e 's/&/%26/g'
  fi
}

json_string() {
  if command -v jq >/dev/null 2>&1; then
    jq -Rn --arg v "$1" '$v'
  else
    printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
  fi
}

json_value() {
  case "$1" in
    true|false|null)
      printf '%s' "$1"
      ;;
    *)
      if printf '%s' "$1" | grep -Eq '^-?[0-9]+([.][0-9]+)?$'; then
        printf '%s' "$1"
      else
        json_string "$1"
      fi
      ;;
  esac
}

post_task() {
  local id="$1"
  local body="$2"
  local enc
  enc="$(urlencode "$id")"
  curl -sS -X POST \
    -H 'Content-Type: application/json' \
    --data-binary "$body" \
    "${BASE}/devices/${enc}/tasks?connection_request" | pretty
}

usage() {
  sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
}

CMD="${1:-}"
shift || true

case "$CMD" in
  devices)
    QUERY="${1:-}"
    PROJECTION="${2:-}"
    if [ -n "$PROJECTION" ]; then
      curl -sS -G "${BASE}/devices/" \
        --data-urlencode "query=${QUERY}" \
        --data-urlencode "projection=${PROJECTION}" | pretty
    elif [ -n "$QUERY" ]; then
      curl -sS -G "${BASE}/devices/" --data-urlencode "query=${QUERY}" | pretty
    else
      curl -sS "${BASE}/devices/" | pretty
    fi
    ;;

  device)
    ID="${1:?device_id wajib}"
    PROJECTION="${2:-}"
    ENC="$(urlencode "$ID")"
    if [ -n "$PROJECTION" ]; then
      curl -sS -G "${BASE}/devices/${ENC}/" \
        --data-urlencode "projection=${PROJECTION}" | pretty
    else
      curl -sS "${BASE}/devices/${ENC}/" | pretty
    fi
    ;;

  tasks)
    QUERY="${1:-}"
    if [ -n "$QUERY" ]; then
      curl -sS -G "${BASE}/tasks/" --data-urlencode "query=${QUERY}" | pretty
    else
      curl -sS "${BASE}/tasks/" | pretty
    fi
    ;;

  reboot)
    ID="${1:?device_id wajib}"
    post_task "$ID" '{"name":"reboot"}'
    ;;

  refresh)
    ID="${1:?device_id wajib}"
    OBJECT="${2:?objectName wajib}"
    post_task "$ID" "{\"name\":\"refreshObject\",\"objectName\":$(json_string "$OBJECT")}"
    ;;

  set)
    ID="${1:?device_id wajib}"
    PARAM="${2:?parameter wajib}"
    VALUE="${3:?value wajib}"
    TYPE="${4:-}"
    if [ -n "$TYPE" ]; then
      case "$TYPE" in
        *boolean*|*int*|*Int*|*unsigned*)
          TVALUE="$(json_value "$VALUE")"
          ;;
        *)
          TVALUE="$(json_string "$VALUE")"
          ;;
      esac
      BODY="{\"name\":\"setParameterValues\",\"parameterValues\":[[$(json_string "$PARAM"),${TVALUE},$(json_string "$TYPE")]]}"
    else
      BODY="{\"name\":\"setParameterValues\",\"parameterValues\":[[$(json_string "$PARAM"),$(json_value "$VALUE")]]}"
    fi
    post_task "$ID" "$BODY"
    ;;

  provision)
    ID="${1:?device_id wajib}"
    NAME="${2:?nama provision wajib}"
    shift 2
    ARGS=""
    for arg in "$@"; do
      if [ -n "$ARGS" ]; then ARGS="${ARGS},"; fi
      ARGS="${ARGS}$(json_string "$arg")"
    done
    if [ -n "$ARGS" ]; then
      BODY="{\"name\":\"provisions\",\"provisions\":[[$(json_string "$NAME"),${ARGS}]]}"
    else
      BODY="{\"name\":\"provisions\",\"provisions\":[[$(json_string "$NAME")]]}"
    fi
    post_task "$ID" "$BODY"
    ;;

  download)
    ID="${1:?device_id wajib}"
    FILE="${2:?nama file wajib}"
    FILETYPE="${3:-1 Firmware Upgrade Image}"
    BODY="{\"name\":\"download\",\"fileType\":$(json_string "$FILETYPE"),\"fileName\":$(json_string "$FILE")}"
    post_task "$ID" "$BODY"
    ;;

  task)
    ID="${1:?device_id wajib}"
    BODY="${2:?json task wajib}"
    post_task "$ID" "$BODY"
    ;;

  tag)
    ID="${1:?device_id wajib}"
    TAG="${2:?tag wajib}"
    ENC="$(urlencode "$ID")"
    curl -sS -X POST "${BASE}/devices/${ENC}/tags/$(urlencode "$TAG")" | pretty
    ;;

  untag)
    ID="${1:?device_id wajib}"
    TAG="${2:?tag wajib}"
    ENC="$(urlencode "$ID")"
    curl -sS -X DELETE "${BASE}/devices/${ENC}/tags/$(urlencode "$TAG")" | pretty
    ;;

  delete)
    ID="${1:?device_id wajib}"
    ENC="$(urlencode "$ID")"
    curl -sS -X DELETE "${BASE}/devices/${ENC}" | pretty
    ;;

  raw)
    METHOD="${1:?METHOD wajib}"
    PATH_="${2:?path wajib}"
    BODY="${3:-}"
    if [ -n "$BODY" ]; then
      curl -sS -X "$METHOD" -H 'Content-Type: application/json' \
        --data-binary "$BODY" "${BASE}${PATH_}" | pretty
    else
      curl -sS -X "$METHOD" "${BASE}${PATH_}" | pretty
    fi
    ;;

  *)
    usage
    exit 1
    ;;
esac
