#!/usr/bin/env bash
# NotifyHub 零依赖 Shell 客户端（支持参数或管道 stdin 直推）
# 用法示例：
#   export NOTIFYHUB_URL="https://your-worker.workers.dev"
#   export NOTIFYHUB_TOKEN="nh_your_key"
#   ./notify.sh -p backup -l success -t "备份完成" "耗时 12 秒，无异常"
#   echo "磁盘使用率 92%" | ./notify.sh -p server-01 -l warning -t "磁盘告警"

set -euo pipefail

PROJECT="${NOTIFYHUB_PROJECT:-}"
TARGET="${NOTIFYHUB_TARGET:-}"
LEVEL="info"
TITLE=""
DEDUP_KEY=""
SILENT=""

while getopts "p:g:l:t:d:s:" opt; do
  case "$opt" in
    p) PROJECT="$OPTARG" ;;
    g) TARGET="$OPTARG" ;;
    l) LEVEL="$OPTARG" ;;
    t) TITLE="$OPTARG" ;;
    d) DEDUP_KEY="$OPTARG" ;;
    s) SILENT="$OPTARG" ;;
    *)
      echo "Usage: $0 [-p project] [-g target] [-l level] [-t title] [-d dedup_key] [-s true|false] [message]" >&2
      exit 1
      ;;
  esac
done
shift $((OPTIND - 1))

if [[ -z "${NOTIFYHUB_URL:-}" || -z "${NOTIFYHUB_TOKEN:-}" ]]; then
  echo "Error: NOTIFYHUB_URL and NOTIFYHUB_TOKEN must be set" >&2
  exit 1
fi

if [[ $# -gt 0 ]]; then
  MESSAGE="$*"
elif [[ ! -t 0 ]]; then
  MESSAGE="$(cat)"
else
  echo "Error: message argument or stdin pipe is required" >&2
  exit 1
fi

ENDPOINT="${NOTIFYHUB_URL%/}"
if [[ "$ENDPOINT" != */v1/notify && "$ENDPOINT" != */notify ]]; then
  ENDPOINT="${ENDPOINT}/v1/notify"
fi

# 纯 Bash UTF-8 字节级 URL 编码，不依赖特定 curl 版本行为
urlencode() {
  local LC_ALL=C
  local str="$1"
  local i ch hex
  local out=""
  for (( i = 0; i < ${#str}; i++ )); do
    ch="${str:i:1}"
    case "$ch" in
      [a-zA-Z0-9.~_-]) out+="$ch" ;;
      *) printf -v hex '%%%02X' "'$ch"; out+="$hex" ;;
    esac
  done
  printf '%s' "$out"
}

# 使用 query 传元信息，正文通过 text/plain 原始发送（无需 JSON 转义）
QUERY="level=$(urlencode "$LEVEL")"
[[ -n "$PROJECT" ]] && QUERY="${QUERY}&project=$(urlencode "$PROJECT")"
[[ -n "$TARGET" ]] && QUERY="${QUERY}&target=$(urlencode "$TARGET")"
[[ -n "$TITLE" ]] && QUERY="${QUERY}&title=$(urlencode "$TITLE")"
[[ -n "$DEDUP_KEY" ]] && QUERY="${QUERY}&dedup_key=$(urlencode "$DEDUP_KEY")"
[[ -n "$SILENT" ]] && QUERY="${QUERY}&silent=$(urlencode "$SILENT")"

printf '%s' "$MESSAGE" | curl --silent --show-error --max-time 5 \
  -X POST "${ENDPOINT}?${QUERY}" \
  -H "Authorization: Bearer ${NOTIFYHUB_TOKEN}" \
  -H "Content-Type: text/plain; charset=UTF-8" \
  --data-binary @-
echo ""
