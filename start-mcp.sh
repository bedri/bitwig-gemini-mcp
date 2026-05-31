#!/bin/bash
# Launcher script for the Bitwig MCP Server
cd "$(dirname "$0")"
exec node mcp-server.js
