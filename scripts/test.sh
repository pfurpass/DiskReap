#!/usr/bin/env bash
# Typen, Formatierung, Lints und Tests in einem Durchlauf.
set -euo pipefail
cd "$(dirname "$0")/.."

make check
make test
