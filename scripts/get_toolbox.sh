#!/usr/bin/env bash
#
# Download Google's MCP Toolbox for Databases binary into backend/agents/clinic_plan/bin/.
#
# The agent starts this binary over stdio as its MCP server (backend/agents/clinic_plan/toolbox/
# tools.yaml holds our fixed-SQL tools). The binary is about 300 MB and differs per
# platform, so it is not committed. Run this once, from the repo root:
#
#     bash scripts/get_toolbox.sh
#
# Works in Cloud Shell and on Linux, macOS and Git Bash on Windows.

set -euo pipefail

VERSION="1.19.0"
DEST="backend/agents/clinic_plan/bin"

case "$(uname -s)" in
  Linux*)               os="linux";   name="toolbox" ;;
  Darwin*)              os="darwin";  name="toolbox" ;;
  MINGW*|MSYS*|CYGWIN*) os="windows"; name="toolbox.exe" ;;
  *) echo "Unsupported system: $(uname -s)" >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64)  arch="amd64" ;;
  arm64|aarch64) arch="arm64" ;;
  *) echo "Unsupported processor: $(uname -m)" >&2; exit 1 ;;
esac

url="https://storage.googleapis.com/mcp-toolbox-for-databases/v${VERSION}/${os}/${arch}/${name}"
mkdir -p "${DEST}"
echo "Downloading MCP Toolbox ${VERSION} (${os}/${arch})..."
curl -fSL -o "${DEST}/${name}" "${url}"
chmod +x "${DEST}/${name}"
"${DEST}/${name}" --version
echo "Ready: ${DEST}/${name}"
