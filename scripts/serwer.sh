#!/bin/sh
# Uruchamia grę w sieci domowej, żeby zagrać na iPhonie.
# iPhone musi być w tej samej sieci Wi‑Fi co Mac.
cd "$(dirname "$0")/.." || exit 1
PORT=${1:-8000}
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
echo "Na iPhonie otwórz w Safari:  http://$IP:$PORT"
echo "(Ctrl+C kończy)"
exec python3 -m http.server "$PORT" --bind 0.0.0.0
