#!/bin/bash
# Stand-in for Firstmate's bin/fm-inbox.sh, for the sample page and the tests only.
# It keeps the same files and answers in the same JSON formats; no Firstmate and no python3 are needed.
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/inbox.mjs" "$@"
