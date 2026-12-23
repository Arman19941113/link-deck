# Link Deck

[English](README.md)

Link Deck 是一个浏览器起始页，方便你整理、搜索和打开常用链接。

![Link Deck 中文首页](public/preview/link-deck-home-zh.png)

## 功能特性

- 按分类整理链接，拖拽调整顺序或移到其他分类。
- 搜索标题、备注和网址，支持用拼音查找中文内容。
- 使用网站图标、内置图标、图片网址或本地文件。
- 自定义语言、主题色、卡片大小和视觉风格。
- 导出和恢复 JSON 备份，备份包含上传的图标文件。

## 数据与隐私

默认构建和 GitHub Pages 版将链接、分类和上传的图标保存在当前浏览器中。无需账号，可安装为 PWA 并离线使用。自动获取网站图标或加载外部图片时，浏览器可能会访问其他网站。

清理站点数据或更换浏览器前，请在「设置 → 数据」中导出备份。

## 快捷键

| 操作         | macOS                     | Windows / Linux            |
| ------------ | ------------------------- | -------------------------- |
| 搜索         | `Cmd + K`                 | `Ctrl + K`                 |
| 打开选中链接 | `Cmd + Enter`             | `Ctrl + Enter`             |
| 编辑选中链接 | `Cmd + Shift + E`         | `Ctrl + Shift + E`         |
| 新建链接     | `Cmd + Shift + O`         | `Ctrl + Shift + O`         |
| 删除选中链接 | `Cmd + Shift + Backspace` | `Ctrl + Shift + Backspace` |
| 撤销删除链接 | `Cmd + Z`                 | `Ctrl + Z`                 |
| 显示快捷键   | `Cmd + /`                 | `Ctrl + /`                 |

## 开发

使用 Node.js 26 和 pnpm 12，在项目根目录运行以下命令。

```bash
pnpm install
pnpm dev
```

| 任务                     | 命令                              |
| ------------------------ | --------------------------------- |
| 检查格式、代码规范和类型 | `pnpm check`                      |
| 运行测试                 | `pnpm test`                       |
| 运行本地版浏览器测试     | `pnpm test:e2e`                   |
| 构建并在本地预览         | `pnpm build && pnpm preview`      |
| 更新中英文 README 截图   | `pnpm exec vp run capture:readme` |

README 截图默认使用本机安装的 Google Chrome，可通过 `PLAYWRIGHT_CHANNEL` 指定其他浏览器通道。首次运行浏览器测试前，执行 `pnpm exec playwright install chromium`。

## 私有 Sites 版本

私有 Sites 版需要联网并登录 ChatGPT。链接、分类和上传的图标可在设备间共享，显示偏好保留在各设备上。

- 请等「正在保存…」消失后再离开。因断网或关页中断的修改不会在下次访问时自动补交。
- 可在「设置 → 数据」中导入本地版备份。导入、重置或清空会替换当前账号的全部链接数据。单次导入的列表和图标元数据上限为 1,900,000 字节，图片文件另计。
- 删除链接后，云端会保留已上传的图标文件，以便撤销删除。

在独立的 Sites 发布副本中构建并测试 Worker。两种构建都会覆盖 `dist/`。

```bash
pnpm build:sites
pnpm test:sites
```

将 `dist/server/index.js` 与 `drizzle/` 中的迁移一起发布。在 `.openai/hosting.json` 中保留项目 ID，将 D1 绑定为 `DB`、R2 绑定为 `BUCKET`，省略 `static`。Worker 依赖 Sites 验证用户身份。
