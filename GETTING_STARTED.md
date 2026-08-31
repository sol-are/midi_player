# MIDI Player - Getting Started

最新のフルスタック構成（Next.js + FastAPI）で MIDI 正規化・可視化を行うためのセットアップ手順です。開発と検証に必要なコマンドをすべてこのページに集約しました。

---

## 1. 前提条件

| 種別 | バージョン | 備考 |
| --- | --- | --- |
| Node.js | 26.x 以上 | `node -v` で確認 |
| pnpm | 11.x 以上 | `npm install -g pnpm` または `corepack enable pnpm` |
| Python | 3.13.x（自動） | `uv` が仮想環境を管理 |
| uv | 0.4.x 以上 | <https://docs.astral.sh/uv/> |
| Docker (任意) | 24.x 以上 | dev/prod プロファイルで使用 |

> **uv のインストール**
> ```bash
> curl -LsSf https://astral.sh/uv/install.sh | sh
> # または
> pip install uv
> ```

---

## 2. 初期セットアップ

```bash
# リポジトリルートで実行
git clone <repo>
cd midi_player

# フロントエンド依存
pnpm install

# バックエンド依存（uv が Python 3.13 を取得）
uv sync

# 環境変数（必要に応じて）
cp .env.example .env
```

---

## 3. 開発サーバーの起動

### 3.1 スクリプト一発起動（推奨）

```bash
chmod +x scripts/dev.sh
./scripts/dev.sh
```

### 3.2 手動で起動する場合

```bash
# ターミナル1: フロントエンド
pnpm dev

# ターミナル2: バックエンド（リポジトリルートで実行）
uv run uvicorn backend.main:app --reload --host 0.0.0.0 --port 8100
```

> ❗ バックエンドは常にリポジトリルートから `backend.main:app` で起動します（`backend/` 内で `main:app` を指定する形式は廃止）。

### 3.3 Docker Compose

```bash
# 本番相当
docker-compose --profile prod up --build

# 開発用（ホットリロード付き）
docker-compose --profile dev up frontend-dev backend-dev
```

---

## 4. 動作確認

| URL | 用途 |
| --- | --- |
| <http://localhost:3100> | Next.js UI |
| <http://localhost:8100> | FastAPI エンドポイント |
| <http://localhost:8100/docs> | OpenAPI (Swagger UI) |
| <http://localhost:8100/healthz> | ヘルスチェック |

### API スモークテスト

```bash
curl -s http://localhost:8100/healthz | jq
```

ジョブAPIの例:

```bash
# 正規化ジョブ投入
curl -X POST http://localhost:8100/normalize/async \
  -H "Content-Type: application/json" \
  -d '{"midi_data": {...}, "options": {}}'

# ステータス確認
curl http://localhost:8100/jobs/<JOB_ID>
```

---

## 5. 日常ワークフロー

### 5.1 pnpm タスク

| コマンド | 説明 |
| --- | --- |
| `pnpm dev` | Next.js 開発サーバー |
| `pnpm lint` | ESLint |
| `pnpm type-check` | TypeScript 型チェック |
| `pnpm test` | Vitest（ユニット） |
| `pnpm test:e2e` | Playwright E2E |
| `pnpm test:e2e:ui` | Playwright UI モード |
| `pnpm build && pnpm start` | 本番ビルド/起動 |

### 5.2 Python 側

```bash
uv run pytest
```

### 5.3 CI

`.github/workflows/ci.yml` で Node 26 (pnpm) / Python 3.13 のテストを自動実行します。  
PR 作成前に `pnpm lint && pnpm type-check && uv run pytest` をローカルで行うと安全です。

---

## 6. 主要フォルダー

| パス | 内容 |
| --- | --- |
| `src/app` | Next.js App Router |
| `src/lib` | Zustandストア、APIクライアント、React Query hooks |
| `src/components` | UI/UX コンポーネント（ピアノロール等） |
| `backend/app` | FastAPI ファクトリ、設定、ミドルウェア |
| `backend/services` | Parser / Normalizer / Validator などのサービス層 |
| `backend/domain` | ルールクラス、テキストユーティリティ |
| `backend/services/jobs.py` | 非同期ジョブキュー（インメモリ） |

---

## 7. よくある問題と対処

| 症状 | 対応 |
| --- | --- |
| `ModuleNotFoundError: No module named 'backend'` | リポジトリルートで `uv sync` 後に `uv run uvicorn backend.main:app ...` を実行する |
| ポート 3100/8100 が使用中 | `lsof -ti:3100 -ti:8100 | xargs kill -9` |
| uv が見つからない | 「前提条件」を再確認し uv を再インストール |
| MIDI 解析失敗 | ファイル破損 / 非対応形式 / 50MB超過を確認 |

---

## 8. 次のステップ

- [README.md](./README.md): プロジェクト概要と機能一覧  
- [backend/](./backend/): FastAPI サービス詳細  
- [tests/e2e](./tests/e2e): Playwright シナリオ  
- [Dockerfile / docker-compose.yml](./docker-compose.yml): コンテナ配備

不明点があれば Issue か Discussion でお気軽にご連絡ください。ハッピーコーディング！

