# MIDI Player - Getting Started

最新のフルスタック構成（Next.js + FastAPI）で MIDI 正規化・可視化を行うためのセットアップ手順です。開発と検証に必要なコマンドをすべてこのページに集約しました。

---

## 1. 前提条件

| 種別 | バージョン | 備考 |
| --- | --- | --- |
| Node.js | 20.x 以上 | `node -v` で確認 |
| npm | 9.x 以上 | Node に同梱 |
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
npm install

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
npm run dev

# ターミナル2: バックエンド（お好みの場所で OK）
uv run uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
# もしくは
(cd backend && uv run uvicorn main:app --reload --host 0.0.0.0 --port 8000)
```

> ❗ **ModuleNotFoundError への注意**  
> - ルートからは `uv run uvicorn backend.main:app ...`  
> - `backend/` 内からは `uv run uvicorn main:app ...`  
> どちらも同じ仮想環境（`./.venv`）を参照するようになっています。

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
| <http://localhost:3000> | Next.js UI |
| <http://localhost:8000> | FastAPI エンドポイント |
| <http://localhost:8000/docs> | OpenAPI (Swagger UI) |
| <http://localhost:8000/healthz> | ヘルスチェック |

### API スモークテスト

```bash
curl -s http://localhost:8000/healthz | jq
```

ジョブAPIの例:

```bash
# 正規化ジョブ投入
curl -X POST http://localhost:8000/normalize/async \
  -H "Content-Type: application/json" \
  -d '{"midi_data": {...}, "options": {}}'

# ステータス確認
curl http://localhost:8000/jobs/<JOB_ID>
```

---

## 5. 日常ワークフロー

### 5.1 npm タスク

| コマンド | 説明 |
| --- | --- |
| `npm run dev` | Next.js 開発サーバー |
| `npm run lint` | ESLint |
| `npm run type-check` | TypeScript 型チェック |
| `npm run test` | Vitest（ユニット） |
| `npm run test:e2e` | Playwright E2E |
| `npm run test:e2e:ui` | Playwright UI モード |
| `npm run build && npm start` | 本番ビルド/起動 |

### 5.2 Python 側

```bash
uv run pytest
```

### 5.3 CI

`.github/workflows/ci.yml` で Node 20 / Python 3.13 のテストを自動実行します。  
PR 作成前に `npm run lint && npm run type-check && uv run pytest` をローカルで行うと安全です。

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
| `ModuleNotFoundError: No module named 'backend'` | ルートなら `uv run uvicorn backend.main:app ...`、`backend/` なら `uv run uvicorn main:app ...` を使う |
| ポート 3000/8000 が使用中 | `lsof -ti:3000 -ti:8000 | xargs kill -9` |
| uv が見つからない | 「前提条件」を再確認し uv を再インストール |
| MIDI 解析失敗 | ファイル破損 / 非対応形式 / 50MB超過を確認 |

---

## 8. 次のステップ

- [README.md](./README.md): プロジェクト概要と機能一覧  
- [backend/](./backend/): FastAPI サービス詳細  
- [tests/e2e](./tests/e2e): Playwright シナリオ  
- [Dockerfile / docker-compose.yml](./docker-compose.yml): コンテナ配備

不明点があれば Issue か Discussion でお気軽にご連絡ください。ハッピーコーディング！

