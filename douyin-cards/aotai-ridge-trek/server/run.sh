#!/bin/sh
set -e

# 加载bashrc中的环境变量
if [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi

export NJS_SERVER_PORT=8000

# 服务立即启动；SQL 在受管的独立子进程初始化。
exec node scripts/start-server.js
