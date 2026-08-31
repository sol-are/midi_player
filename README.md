# MIDI Player Web アプリ

**微妙に非標準** な MIDI を、最新標準・推奨慣行に沿う **正規化SMF** へ変換し、Web上で可視化・編集・再書き出しを可能にするアプリケーションです。

## 特徴

- 📁 **ドラッグ＆ドロップ対応**: 複数ファイル、大容量ファイルの読み込み
- 🎹 **ピアノロール表示**: ノート・CC・テンポ・拍子の可視化
- 🔄 **トラック並び替え**: ドラッグ＆ドロップで直感的に順序変更（✨NEW）
- ✨ **自動正規化**: SMF Type 1準拠、10の正規化ルール適用
- 📊 **検証レポート**: 修復内容・警告・推奨事項の詳細表示
- 💾 **エクスポート**: SMF Type 1バイナリ出力
- 🎨 **モダンUI**: ダーク/ライトモード、アクセシビリティ対応
- 🔒 **ローカル処理**: プライバシー重視、オフライン動作可能

## 技術スタック

### フロントエンド
- **Next.js 16** (App Router + React 19)
- **TypeScript**
- **shadcn/ui** + Radix UI + Tailwind CSS
- **Zustand** (状態管理)
- **@dnd-kit** (ドラッグ＆ドロップ) ✨NEW
- **Tone.js** (Web Audio再生)
- **react-dropzone** (ファイルアップロード)

### バックエンド
- **FastAPI** + Uvicorn
- **Pydantic v2** (スキーマ検証)
- **Mido** (MIDIパース/エクスポート)
- **uv** (依存管理)

## セットアップ

### 必要環境
- Node.js 26+
- pnpm 11+（`npm install -g pnpm` または `corepack enable pnpm`）
- Python 3.13 (uv 経由で自動取得)
- uv (Python依存管理)

### インストール

```bash
# フロントエンド
pnpm install

# バックエンド（ルートの pyproject.toml / uv.lock が唯一の依存定義）
uv sync
```

### 開発サーバー起動

```bash
# フロントエンド（ターミナル1）
pnpm dev

# バックエンド（ターミナル2・リポジトリルートで実行）
uv run uvicorn backend.main:app --reload --port 8100
```

- フロントエンド: http://localhost:3100
- バックエンドAPI: http://localhost:8100
- API ドキュメント: http://localhost:8100/docs

## 正規化ルール

1. **Header**: Format 1に統一
2. **Track 0**: テンポ・拍子・キー・マーカーのみ（演奏イベント排除）
3. **イベント順序**: Meta→SysEx→Channel の安定ソート
4. **End of Track**: 全トラック末尾に必須
5. **Note On(vel=0)**: Note Off に正規化
6. **Running Status**: 無効化（全イベント明示）
7. **t=0 補完**: テンポ/拍子が欠落時に安全値補完
8. **Bank Select順序**: CC0/32→Program Change の順序保証
9. **MetaText**: 7-bit ASCII 準拠
10. **冗長イベント削減**: 重複ペダル・連続同値CCを整理

## API エンドポイント

| メソッド | エンドポイント | 機能 |
|---------|---------------|------|
| POST | /parse | MIDIバイナリ → 構造化JSON |
| POST | /normalize | JSON → 正規化処理 |
| POST | /export | 正規化済み → SMF Type 1 バイナリ |
| POST | /validate | 検証レポート生成 |
| GET | /healthz | ヘルスチェック |

## ディレクトリ構造

```
midi_player/
├── src/
│   ├── app/                 # Next.js App Router
│   ├── components/          # Reactコンポーネント
│   │   ├── layout/          # レイアウト
│   │   ├── piano-roll/      # ピアノロール
│   │   ├── track-list/      # トラックリスト
│   │   ├── uploader/        # ファイルアップロード
│   │   └── ui/              # UIコンポーネント（shadcn/ui）
│   ├── lib/                 # ユーティリティ・API
│   ├── types/               # TypeScript型定義
│   └── hooks/               # カスタムフック
├── backend/
│   ├── main.py              # FastAPI エントリポイント（backend.main:app）
│   ├── models.py            # Pydanticモデル
│   ├── app/                 # アプリファクトリ・設定・ミドルウェア
│   ├── domain/              # 正規化ルール・テキストユーティリティ
│   ├── services/            # parser / normalizer / validator / exporter / jobs
│   └── reports/             # 統計
├── public/                  # 静的ファイル
├── pyproject.toml           # バックエンド依存定義（uv.lock とセット）
└── package.json
```

## テスト

```bash
# フロントエンド（Vitest）
pnpm test

# E2E（Playwright）
pnpm test:e2e

# バックエンド（pytest・リポジトリルートで実行）
uv run pytest backend
```

## ビルド・デプロイ

```bash
# フロントエンド本番ビルド
pnpm build
pnpm start

# バックエンド本番実行（リポジトリルートで実行）
uv run uvicorn backend.main:app --host 0.0.0.0 --port 8100
```

## ロードマップ

- ✅ v0.1: 解析＋正規化＋Export＋基本可視化
- 🔄 v0.2: 検証レポート強化＋WebMIDI出力＋PWAオフライン検証
- 📋 v0.3: UMP対応PoC＋MIDI Clip File出力

## ライセンス

MIT License

## 貢献

Issue・PR歓迎です！

## 参考

- [Standard MIDI File Specification](https://www.midi.org/specifications)
- [Mido Documentation](https://mido.readthedocs.io/)
- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [Next.js Documentation](https://nextjs.org/docs)

