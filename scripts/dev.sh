#!/usr/bin/env bash
# Starts the Spring Boot backend in the background and Expo in the foreground.
# Backend output goes to backend/bootRun.log. However Expo stops (Ctrl+C, a crash, closing the
# terminal), the backend is stopped too.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$ROOT/backend/bootRun.log"
BACKEND_PORT="${PORT:-8080}"

# Is a CampawsApplication JVM listening on the backend port? Prints its PIDs.
backend_pids() {
  local pid
  for pid in $(lsof -ti "tcp:$BACKEND_PORT" -sTCP:LISTEN 2>/dev/null || true); do
    if ps -o command= -p "$pid" 2>/dev/null | grep -q CampawsApplication; then echo "$pid"; fi
  done
}

cleanup() {
  trap - EXIT INT TERM HUP
  if [[ -n "${TUNNEL_PID:-}" ]]; then kill "$TUNNEL_PID" 2>/dev/null || true; fi
  if [[ -n "${BACKEND_PID:-}" ]]; then
    echo "Stopping backend..."
    # The backend runs in its own process group: stop Gradle and everything it started.
    kill -TERM -- "-$BACKEND_PID" 2>/dev/null || kill "$BACKEND_PID" 2>/dev/null || true
    # bootRun starts the app in a separate JVM that can outlive Gradle; stop it by its port.
    local pid
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      pid="$(backend_pids)"
      [[ -z "$pid" ]] && break
      kill $pid 2>/dev/null || true
      sleep 1
    done
  fi
}
trap cleanup EXIT INT TERM HUP

if lsof -ti "tcp:$BACKEND_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $BACKEND_PORT is already in use:"
  lsof -i "tcp:$BACKEND_PORT" -sTCP:LISTEN
  if [[ -n "$(backend_pids)" ]]; then
    echo "That's a CampawsApplication left over from an earlier run. Stop it with: kill $(backend_pids | tr '\n' ' ')"
  fi
  exit 1
fi

echo "Starting backend (logs: backend/bootRun.log)..."
# set -m gives the backend its own process group, so cleanup can stop all of it at once.
set -m
(cd "$ROOT/backend" && exec ./gradlew bootRun) >"$LOG" 2>&1 &
BACKEND_PID=$!
set +m

# Optional: CAMPAWS_TUNNEL=1 ./scripts/dev.sh
# Publishes the backend at a public https URL (needs `brew install cloudflared`) so any phone
# can reach it from any network, e.g. when campus Wi-Fi blocks phone-to-laptop traffic or a
# friend wants to start a walk that you can watch. Pair it with `npx expo start --tunnel`.
if [[ "${CAMPAWS_TUNNEL:-}" == "1" ]]; then
  command -v cloudflared >/dev/null || { echo "Install cloudflared first: brew install cloudflared"; exit 1; }
  TLOG="$ROOT/backend/tunnel.log"
  cloudflared tunnel --url "http://localhost:$BACKEND_PORT" >"$TLOG" 2>&1 &
  TUNNEL_PID=$!
  for _ in $(seq 1 30); do
    URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$TLOG" | head -1 || true)"
    [[ -n "$URL" ]] && break
    sleep 1
  done
  [[ -n "${URL:-}" ]] || { echo "Tunnel didn't start; see $TLOG"; exit 1; }
  export EXPO_PUBLIC_API_URL="$URL"
  echo "Backend public URL: $URL"
fi

cd "$ROOT"
npx expo start "$@"
