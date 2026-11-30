# stali-cli 🚀

Công cụ dòng lệnh (CLI) tương tác và trình quản lý cấu hình cho **Stali API** (`https://api.stali.vn`), xây dựng bằng **TypeScript**, **Bun** và **React trong Terminal (Ink)** với validation an toàn bằng **Zod**.

## ⚡ Quickstart (user — ~30 giây)

```bash
npm install -g stali-cli@latest

# Cách nhanh nhất — một lệnh (auth + gateway + check)
stali -k sk-stali-xxxxxxxx
# hoặc
stali setup -k sk-stali-xxxxxxxx   # stali onboard = alias của setup
stali setup -k sk-stali-... --json  # schemaVersion: 2 + pendingGateway

# Kiểm tra
stali status          # hoặc: stali ready / stali check
stali user            # hướng dẫn lệnh user
stali help advanced   # toàn bộ lệnh (configure, plugins, …)
stali info --json    # xem setup.ready + nextCommand
```

Lấy API key: [api.stali.vn/dashboard/keys](https://api.stali.vn/dashboard/keys)

**Hướng dẫn đầy đủ (một trang):** [docs/ONBOARDING.md](docs/ONBOARDING.md) — setup, doctor strict, git pre-commit mẫu.

---

## ✨ Tính năng

- 🎨 **Giao diện Terminal (Ink)**: wizard, menu mũi tên, spinner
- 🔑 **Quản lý token**: `~/.stali/config.json` (chmod 0600), validate prefix `sk-stali-`
- 📊 **Bảng giá realtime**: `GET /v1/models` với Zod
- 🔌 **19 app AI (17 tự động)**: Claude Code, Codex CLI, OpenClaw, DeepSeek TUI, Qwen Code, OpenCode, Kilo Code, Droid CLI, Cline, Roo Code, Grok Build, jcode, Aider, Crush, Goose, Continue, Zed; Cowork và Gemini CLI cần thao tác tay
- 🌐 **Gateway**: `stali scan` / `stali gw` — quét app đang dùng và nối vào Stali (một đường duy nhất: `configure`, `configure-all`, `doctor --fix`, `setup` đều gọi cùng luồng này)
- 🩺 **Doctor**: `stali doctor` — chẩn đoán từng tool bằng parser schema; `--fix` nối lại tool chưa trỏ Stali
- ✅ **Verify**: `stali verify` — gọi API thật kiểm tra key và model
- 🛡️ **Backup timestamp**: `<file>.YYYYMMDD_HHmmss.bak` + `stali restore`
- 🔌 **Plugins**: `stali plugins list|sync` — registry `~/.stali/plugins.json`
- 🌐 **Custom API**: `stali config set base-url <url>`
- 🌐 **i18n**: `--lang vi|en` hoặc `STALI_LANG`

Lịch sử phiên bản: xem [CHANGELOG.md](CHANGELOG.md).

---

## 🚀 Cài đặt

```bash
# Nhanh nhất — npm global (prebuilt dist, ~0 transitive deps, chỉ cần Node >= 18)
npm install -g stali-cli
# hoặc tắt fund/audit của npm CLI:
npm install -g stali-cli --no-fund --no-audit
bash scripts/npm-install-global.sh

# curl installer (git source / standalone / npm auto)
curl -fsSL https://api.stali.vn/install/stali-cli.sh | bash
STALI_CLI_INSTALL_METHOD=npm bash scripts/install.sh   # npm only

# Windows standalone (PowerShell)
$env:STALI_CLI_VERSION = "v3.12.0"; irm .../scripts/install.ps1 | iex

# Dev từ source (cần Bun để build)
git clone https://github.com/ngocvu/stali-cli.git && cd stali-cli && bun install && bun run build
```

## 📁 Cấu trúc thư mục (~/.stali)

| Path | Mục đích |
|------|----------|
| `~/.stali/cli` | Source + build stali-cli |
| `~/.stali/bin` | Lệnh `stali` (wrapper, không nằm trong `.bun`) |
| `~/.stali/config.json` | API key đã lưu (wizard) |
| `~/.bun` | Chỉ Bun runtime |

```bash
stali paths   # In đường dẫn trên máy bạn
```

---

```bash
stali                              # Wizard tương tác
stali setup -k sk-stali-...        # auth + gateway + kiểm tra (alias: onboard)
stali status                       # trạng thái nhanh (alias: ready)
stali scan                         # quét app AI đang dùng
stali gateway install -k ...       # nối app đã phát hiện (--all: mọi tool)
stali configure <tool> -k ...      # nối một tool (alias của gateway install --only <tool> --force)
stali configure-all -k ...         # alias của gateway install (--tools a,b = --only)
stali doctor [--json|--strict]     # chẩn đoán; --fix để sửa
stali verify                       # xác minh key + model bằng API thật
stali check --strict               # CI gate
stali restore -t claude            # khôi phục backup gần nhất
stali auth login|status|logout
stali update                       # cập nhật CLI
stali help advanced                # toàn bộ lệnh và cờ
```

### CI / automation

```bash
# Gate deploy: auth + toàn bộ tool (bỏ plugin nếu chưa dùng)
stali check --strict --tools-only --json

# Gate plugin sync (plugins.json phải có entry và đã trỏ Stali)
stali check --strict --plugins-only --json

# Diagnostic đầy đủ (tools + plugins + meta)
stali doctor --json
```

Exit code: `0` = pass, `1` = fail health, `2` = lỗi CLI (vd. cờ xung đột).

---

## 🛠️ Phát triển

```bash
bun install
bun run typecheck
bun test
bun run build
bun run src/index.ts
```

---

## 📄 License

MIT © Stali API
