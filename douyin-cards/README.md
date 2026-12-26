# 抖音兴趣卡（个人页作品）工坊

`douyin-cards/` 是 CineForge 的另一大核心分支功能，用于统一管理**抖音兴趣卡**与**个人页作品**工程（包含兴趣卡与兴趣卡落地页），与 AI 短片制片（`stories/`）、视频人物替换（`swaps/`）及自动发布管线（`douyin_pipeline/`）并列。

## 现有作品目录

| 目录 | 作品名称 | 项目 ID |
| --- | --- | --- |
| `midnight-bbq-stall/` | 深夜滋滋烤串摊 | `card_7722727665966664483_ext` |
| `vintage-popcorn-popper/` | 村口老式爆米花 | `card_7723492847491582756_ext` |
| `clarksville-cave-dive/` | 深潜克拉克斯洞 | `card_7723587248465824554_ext` |
| `aotai-ridge-trek/` | 穿越鳌太线极境演练 | `card_7723635446420622120_ext` |

## 标准协作工作流

- **工具依赖**：全局 `interest-card-cli` 与全局技能 `douyin-interest-card-cli`。
- **目录规范**：新建或拉取的兴趣卡 / 个人页作品工程统一存放在 `douyin-cards/<card-slug>/`。
- **常用流程**：
  1. 进入目标卡片目录 `douyin-cards/<card-slug>/`；
  2. 先执行版本检查：`interest-card-cli upgrade --check --json`；
  3. 按 `DESIGN.md` 与平台规范在本地编辑兴趣卡及兴趣卡落地页（切勿改动 `scripts/`、`server/scripts/` 下的受保护脚本）；
  4. 同步与校验：`interest-card-cli push` / `interest-card-cli verify`；
  5. 封面制作（未首次发布或允许修改封面时）：`interest-card-cli cover`；
  6. 预检与发布：`interest-card-cli precheck --json` → `interest-card-cli publish submit --json`。

## Git 边界与新环境恢复

- 各子工程中的本地运行态、平台技能副本与缓存目录（`.dycard/`、`.agents/`、`.claude/`、`.cursor/`、`.workbuddy/`、`.artifacts/`、`.tmp/`、`node_modules/`、`dist*/`、`.turbo/`、`.pnpm-store/`）默认由仓库根目录 `.gitignore` 忽略，**不纳入 Git**，仅提交业务源码、配置、`DESIGN.md` 与锁文件。
- 在新机器克隆仓库后，可通过以下命令恢复对应工程的本地元数据与平台技能：

```bash
interest-card-cli pull <projectId> douyin-cards/<card-slug> --json
# 或仅补装工程内平台技能
cd douyin-cards/<card-slug> && interest-card-cli skills install --agent <agent> --json
```
