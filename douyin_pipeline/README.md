# 咕咕嘎嘎抖音每日自动发布流水线

免 API Key 方案：用 Gemini 提前批量生成 20～30 张图 + 文案放进 `queue/`，本机每天早上 **09:00** 由 macOS `launchd` + Playwright 自动发到抖音创作者中心。

## 目录结构

- `queue/`：待发队列（图片与同名 `.json` 成对存放，按文件名排序依次发送）
- `published/`：已发布自动归档
- `logs/`：每日运行日志与关键节点截图
- `history.json`：发布历史记录
- `publisher.py`：核心脚本（`status` / `login` / `publish` / `install-launchd`）

## 首次使用（3 步）

### 1. 安装 Playwright 与 Chromium

```bash
cd /Users/quanxingxiao/workspace/cineforge
uv pip install playwright
.venv/bin/python -m playwright install chromium
```

### 2. 扫码保存抖音创作者中心登录态

```bash
.venv/bin/python douyin_pipeline/publisher.py login
```

在弹出的浏览器窗口里用抖音 App 扫码登录，看到创作者中心首页后回终端按回车即可保存（登录态保存在 `~/.douyin_playwright_profile`）。

### 3. 测试一次（不真发）再启用每天 09:00 定时任务

```bash
# 查看库存
.venv/bin/python douyin_pipeline/publisher.py status

# 有头预览填表（停在发布前，会存截图到 logs/）
.venv/bin/python douyin_pipeline/publisher.py publish --dry-run --headed

# 生成 launchd plist 并按提示启用每天 09:00 自动执行
.venv/bin/python douyin_pipeline/publisher.py install-launchd
```

## 日常提醒

- 抖音网页端登录态通常能保持数天到数周；若 `logs/` 里出现 `login_expired` 截图，重新运行一次 `login` 即可恢复。
- 发布后图片和 `.json` 会自动移入 `published/`；如果中途失败会保留在 `queue/`，不会丢稿。
- **视频发布模式**：可通过 `uv run cineforge queue-douyin stories/<story_id>/storyboard.json` 自动抽取最清晰封面并写入 `queue/<timestamp>_<story_id>/`（含 `video.mp4` + `cover.png` + `meta.json`，`type: "video"`）。
- **超时重试与告警**：`publish --retries 2` 会在页面超时（退出码 `4`）时自动退避重试；登录态过期（退出码 `2`）不会盲目重试，并会触发 macOS 通知。配置环境变量 `DOUYIN_ALERT_WEBHOOK_URL` 后（兼容飞书/Lark 文本机器人），还会同步推送告警消息。
