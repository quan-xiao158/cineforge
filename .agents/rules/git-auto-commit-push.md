---
trigger: always_on
description: CineForge 项目级 Git 自动提交与推送规则（覆盖 main、特性分支与多 Git Worktree 快进合入策略）
---

# CineForge Git 自动提交与推送规则

本规则仅对 CineForge 仓库生效（随 Git 同步至所有分支与 worktree）。完成代码、配置或文档修改后，按本规则自动执行提交与推送，无需用户再次口头催促。

---

## 1. 触发时机与豁免条件

**自动触发**：修改、新增或删除仓库受控文件，且对应验证/测试通过后，在结束本轮回复前自动完成提交与推送。

**以下情况豁免（不自动提交推送）**：
- 纯只读问答、调研、审查或未改动受控文件；
- 测试/校验失败、任务尚未完成或仍处于中间草稿态；
- 用户明确要求“先不提交”“只改不推”或“留作本地测试”；
- 仅产生被 `.gitignore` 忽略的运行态文件或产物。

---

## 2. 提交前安全红线（硬门禁）

1. **禁止提交敏感文件与大体积资产**：暂存前核查清单，严禁提交 `.env`、`.env.*`、密钥/Cookie、本地 `data/catalog.db`、`data/blobs/`、`.safetensors` 模型权重，以及体积 `> 10 MB` 的未忽略媒体或二进制文件。
2. **精准暂存**：仅 `git add` 与当前任务相关的文件；若工作区已存在用户此前未提交的无关脏文件，**禁止无脑 `git add -A`** 将无关改动混入同一提交。
3. **禁止危险 Git 操作**：严禁使用 `git push --force`、`git push --force-with-lease`、`git reset --hard` 或 `git commit --no-verify`（除非用户本轮明确书面授权）。
4. **提交信息规范**：采用 Conventional Commits 格式（`feat` / `fix` / `refactor` / `docs` / `chore` / `test`），例如：
   `feat(assets): add Vault sync manifest checksum verification`

---

## 3. 分支与 Git Worktree 分流策略

提交前先识别当前分支与 worktree 布局：

```bash
git rev-parse --abbrev-ref HEAD && git worktree list --porcelain
```

### 场景 A：当前位于 `main` 分支
1. 执行 `git fetch origin main`；
2. 确认本地 `main` 未落后远端（`git merge-base --is-ancestor origin/main HEAD`）；
3. 精准暂存并提交当前改动；
4. 执行 `git push origin main`。
5. 若远端领先（non-fast-forward），**停止推送并如实汇报**，不强推、不擅自变基覆盖历史。

### 场景 B：当前位于非 `main` 特性分支或 Linked Git Worktree
1. **先提交并推送当前分支**：
   - 精准暂存并提交当前改动；
   - 若当前分支尚未绑定远端上游，执行 `git push -u origin <branch>`；已有上游则执行 `git push`。
2. **再尝试严格无冲突快进（Fast-Forward）合入 `main`**：
   - 执行 `git fetch origin main`；
   - 从 `git worktree list --porcelain` 中定位 `main` 是否已被检出及对应路径 `<main_path>`：
     - **若 `main` 已检出在 `<main_path>` 且 `git -C <main_path> status --porcelain` 非空**（存在未提交改动）：**严禁触碰 `main`**，跳过合入并在汇报中注明原因；
   - 仅当以下两条**同时成立**（严格可纯快进、零分叉、零冲突风险）时执行合入：
     - `git merge-base --is-ancestor main HEAD`
     - `git merge-base --is-ancestor origin/main HEAD`
   - 执行合入与推送（**严禁在当前特性 worktree 中执行 `git checkout main`**）：
     - 若 `main` 已检出在 `<main_path>`：
       ```bash
       git -C "<main_path>" merge --ff-only "<branch>" && git -C "<main_path>" push origin main
       ```
     - 若 `main` 未在任何 worktree 检出：
       ```bash
       git fetch . "<branch>:main" && git push origin main
       ```
   - 若不满足上述纯快进条件（例如 `main` 与当前分支已分叉、存在其他提交或潜在冲突）：保留当前分支远端推送结果，**自动跳过合入 `main`**，并在汇报中说明原因供用户决定后续 PR/Merge。

### 场景 C：Detached HEAD
停止提交与推送，明确提示用户当前处于游离 `HEAD` 状态并建议创建/切换至目标分支。

### 场景 D：Swarm / 多 Agent 并行协作期间
- 子 Worker 在未经验收前，**不得擅自推送远端或修改 `main`**；
- 由 Coordinator 汇总验收、确认全量验证通过后，再按场景 A / B 统一执行提交与推送。

---

## 4. 失败与阻断处理

遇到认证失效、网络超时、Hook 拒绝或 non-fast-forward 等阻断时：
- **不强推、不回滚代码、不重复盲试**；
- 保留已完成的本地 commit，在回复中如实报告失败命令、核心错误信息及当前 commit 哈希，交由用户处理。

---

## 5. 完成汇报模板

每次自动提交推送结束后，在最终回复末尾附加简洁的 2–3 行摘要：

```text
Git 同步：分支 `<branch>` | 提交 `<short_sha>` | 远端 `origin/<branch>` 已推送
main 同步：已快进合入并推送 `origin/main`（或：已跳过 — <具体原因>）
```
