# dsh-todo · 共享待办记事窗

给 DeepSeek Harness 的独立轻量插件：在会话右侧放一个可拖动、可缩放的悬浮小窗，显示**所有工作区共用的一份待办与记事**。你在任意会话里让 agent 记下的事，其他会话里打开小窗就能看到。

仓库：<https://github.com/guiyuan77/dsh-todo>

- **全局一份**：所有工作区、所有会话，甚至没有绑定工作区的会话都读写同一份清单；每条保留来源工作区。
- **实时**：小窗打开时每 3 秒刷新；agent 通过 `workspace_board` 工具读写。
- **顺手**：待办可勾选、记事可查看；正文可点开看全文，也可点行尾的小铅笔就地编辑。
- **记得住**：按住页眉拖动、拖右下角缩放（或聚焦后按方向键），关闭/刷新后回到上次位置与大小。
- **不突兀**：跟随 DSH 亮/暗主题；打开、关闭、拖动、缩放都有克制的交互动效。
- **独立**：一个 bundle 同包发布宿主与客户端；零构建、零运行时依赖。

## 安装

```powershell
dsh plugin --profile <profile> add github:guiyuan77/dsh-todo
```

把 `<profile>` 换成要安装的 profile 名（例如 `web`）。`plugin add` 会把包写进该 profile 的 `package.json` 与 `node_modules`；插件自带 `cordis.patch.yml`，由 bundle 层自动插入条目，不需要手工编辑 profile。桌面版会监听 profile 变动并自动重组，客户端按钮还没出现时刷新一次页面。

插件没有构建步骤，也没有运行时依赖。本地开发时可用 `link:` 指向源码目录：

```powershell
dsh plugin --profile <profile> add "link:D:\path\to\dsh-todo"
```

`link:` 保留到源码目录的链接，改完源码重新启用/刷新即可生效；`file:` 会拷贝一份安装副本。

> 暂未发布到 npm，请用上面的 GitHub 形式安装。

## 热插拔

- 在桌面端插件管理里**停用**：按钮、浮窗、`/workspace-board/api` 路由与 `workspace_board` 工具随插件卸载消失；**启用**后重新挂载，不需要重启 DSH。
- 数据不在安装目录里，禁用、卸载或换版本都不会丢；重新启用即恢复。
- 首次安装或大版本更新后，如客户端脚本尚未加载，刷新页面即可。

### 从旧的内嵌版 0.4.0 迁移

0.1.0 起数据改放在 DSH 的 data 目录。升级时先把旧插件目录里的两个文件复制过去，再禁用旧插件、启用本包：

```text
$DSH_HOME\data\dsh-todo\workspace-board.json
$DSH_HOME\data\dsh-todo\workspace-board.window.json
```

Windows 默认 `$DSH_HOME` 是 `%USERPROFILE%\.dsh`。两个版本的 schema 相同；本包不会自动扫描旧插件目录。

## 用法

- 左栏底部「待办记事」按钮开关小窗；`Esc` 或 × 关闭。
- 底部输入框：`Enter` 加到待办，`Shift+Enter` 换行；也可以点「加到待办」或「记为记事」。
- 点击正文打开完整预览；行尾铅笔进入编辑（`Enter` 保存、`Shift+Enter` 换行、`Esc` 取消）；垃圾桶删除。
- 按住页眉拖动，拖右下角手柄缩放；缩放按钮聚焦后 `←`/`→` 调宽、`↑`/`↓` 调高，按住 `Shift` 用更大步长。
- `Esc` 逐层退出：先结束拖动/缩放，再关预览，再取消编辑，最后关小窗；保存中按 `Esc` 不取消。

## Agent 工具：`workspace_board`

任何工作区的 agent 都可以调用它读写同一份全局清单：

| action | 作用 |
| --- | --- |
| `list` | 读取待办、记事与各自 id（最多先列 80 条，超出会提示） |
| `add_todo` | 新增待办，`text` 必填 |
| `add_note` | 新增记事，`text` 必填 |
| `update_entry` | 修改已有待办或记事的正文，`id` + `text` |
| `set_todo_done` | 勾选 / 取消勾选，`id` + `done` |
| `remove` | 删除一条待办或记事，`id` |

新条目的来源是调用时所在会话的工作区；没有工作区时来源为 `null`，界面显示“未标记来源”。工具会先 `list` 再改，并提示不要擅自改其他工作区来源的条目。

## 数据与边界

- **数据目录**：`$DSH_HOME/data/dsh-todo/`（`DSH_HOME` 有值优先，否则 `~/.dsh`）。`workspace-board.json` 存待办记事（schema v2），`workspace-board.window.json` 存窗口位置；首次写入时自动建目录。
- **卸载/禁用不删数据**；需要彻底清除或迁走时，请先备份，再手动删除 `$DSH_HOME/data/dsh-todo/`。
- **上限**：200 条待办 + 200 条记事，单条文本 2000 字符，请求体 64 KiB。所有写入串行落盘，临时文件 + 原子改名；坏 JSON 会改名 `.broken-<时间戳>` 留证。
- **共享范围仅本机这份 DSH 数据**：没有登录、云同步或多人协作；所有工作区共用一个清单是设计选择，不要放不相关项目的敏感信息。
- **网络面**：只挂载 `/workspace-board/api/board` 与 `/workspace-board/api/window`（GET/HEAD/POST；POST 需要同源且 JSON），不向外部发请求。路由注册时显式声明 `auth: 'required'`，由 DSH WebServer 做已认证 Peer 准入，未认证请求在进入处理函数前就被拒绝（实测 401）；处理函数内还会再验同源（Origin/Host 与 Fetch Metadata）。
- 窗口位置同时在本机 `localStorage` 的 `dsh.workspace-board.window.v1` 里缓存一份（离线/即刻恢复），宿主记录优先按 `updatedAt` 更新；窗口大小在宿主端限制为 240–2000 × 240–4000，界面常规范围为 320–720 × 340–2000。

更细的交互、存储格式、HTTP 字段和迁移规则见 [docs/DETAIL.md](docs/DETAIL.md)。

## 结构

```text
index.js              宿主：数据、HTTP 路由、workspace_board 工具
lib/client.js          客户端：按钮、浮窗、预览/编辑、拖动/缩放、主题
cordis.patch.yml       bundle 的单条目 insert（不是手工 profile 补丁）
locale/{zh,en}.json    插件管理里的标题与描述
docs/DETAIL.md         行为、数据格式与接口（维护者）
icon.svg               插件图标
assets/icon-1024.png   插件市场用 1024×1024 位图图标（由 icon.svg 渲染）
```

无构建步骤、无 `node_modules`、无外部依赖，只使用 Node 内置模块与 DSH 的 React/slots 扩展点。改动后可先 `node --check index.js` 与 `node --check lib/client.js`。

## 兼容与许可

- `engines.dsh`: `>=0.3.0-rc.1 <0.4.0`（在 DSH 0.3.0-rc.3 桌面端上开发与验证）。
- MIT © 2026 guiyuan77。
