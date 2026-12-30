#!/bin/sh
# Testy gier (PAN, tysiąc, makao, pasjans) w JavaScriptCore (silnik JS Safari).
# ./tests/run.sh           – testy
# ./tests/run.sh --sila    – dodatkowo porównanie siły poziomów komputera
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
PRE=""
[ "$1" = "--sila" ] && PRE="-e globalThis.STRENGTH=1"
"$JSC" $PRE js/engine.js js/ai.js js/match.js js/store.js tests/run.js || exit 1
"$JSC" js/tysiac.js js/tysiac-ai.js tests/tysiac.js || exit 1
"$JSC" js/makao.js js/makao-ai.js tests/makao.js || exit 1
exec "$JSC" js/pasjans.js tests/pasjans.js
