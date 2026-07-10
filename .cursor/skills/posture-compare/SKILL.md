---
name: posture-compare
description: >-
  Develop and extend the posture-compare web app: 4-view before/after posture
  analysis with MediaPipe Pose, frontal/side metrics, BODYWISE narrative copy,
  and 3D skeleton view. Use when working on posture-compare, posture metrics,
  姿勢分析, 施術前後, MediaPipe Pose, or BODYWISE report text.
---

# posture-compare

施術前後の4方向全身写真を比較し、姿勢変化を数値・コメント・立体ビューで示す静的Webアプリ。

## プロダクトの位置づけ

- **目的**: 姿勢の見た目の変化を可視化する（BODYWISE セッション後の説明・フットプリント）
- **禁止**: 医療診断・治療効果の断定・恐怖煽り。免責文を維持する
- **哲学**: 体感が正本、写真・数値は補助。詳細は [assessment.md](assessment.md) を必ず読む

### BODYWISE 方針（要約）

- 筋膜を軸に内側の空間を変容 → 輪郭（重力関係）が変わる → 写真に現れる
- 変わるのは本人。施術・写真分析はきっかけ
- 改善の正本は体感。数値の「改善/変化なし」は会話の補助
- お客様向け文章: 気づき・肯定・波に乗せる。歪み指摘・不安煽りはしない

## 技術構成

| ファイル | 役割 |
|---------|------|
| `index.html` | UI、PWAメタ、Three.js importmap |
| `style.css` | スタイル |
| `app.js` | MediaPipe検出、指標計算、2Dオーバーレイ、レポート、ナラティブ |
| `scene3d.js` | Three.js 立体骨格ビュー |
| `manifest.json` / `icons/` | PWA |

- ビルド不要。HTML/CSS/JS の静的サイト
- MediaPipe Tasks Vision **0.10.14**（CDN、ES Modules）
- 写真はブラウザ内処理のみ。サーバー送信しない
- `file://` では動かない。必ずローカルサーバーで確認

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```

## 4方向と評価基準

`VIEWS` と `METRIC_DEFS` が唯一の定義源。変更時は両方と README を揃える。

| 方向 | type | 評価基準 |
|------|------|---------|
| 正面 | `frontal` | 正中線 + 耳ライン |
| 背面 | `frontal` | 正中線 + 耳ライン |
| 左半身 | `side` | 耳-外踝ライン |
| 右半身 | `side` | 耳-外踝ライン |

ペアが揃った方向だけ分析可能（8枚全部なくても可）。

### 正面・背面 (`computeFrontalMetrics`)

- **正中線**: 両くるぶし中点を通る鉛直線
- **headTilt**: 左右の耳を結ぶ線の水平からの傾き(°)
- **headOffset / shoulderOffset / hipOffset**: 各中点の正中線からの左右ずれ(身長比%)

### 左右側面 (`computeSideMetrics`)

- **基準線**: 耳から外踝(外くるぶし)への線
- **plumbLean**: 基準線の鉛直からの傾き(°)。プラス=前傾
- **shoulderDev / hipDev / kneeDev**: 肩・腰・膝の基準線からの前後ずれ(身長比%)
- 側面は `pickSide` で視認性の高い側を自動選択。`facingSign` で前後の符号を統一

### 判定 (`judge`)

- すべての指標は **0に近いほど整っている**
- `diff = |before| - |after|`。プラスなら改善
- `|diff| < threshold` なら「変化なし」。閾値: 角度 1.5°、偏位 1.0%
- 表示ラベル: 改善 / 要観察 / 変化なし

## お客様向け文章

`METRIC_DEFS` の improve/worsen/neutral コメントと、`NARRATIVE_BLOCKS` の総括レポートは別物。トーン・締めくくりの根拠は [assessment.md](assessment.md)。

- **指標コメント**: 短く客観的。不安を煽らない
- **総括レポート** (`renderNarrative`): BODYWISE トーン
  - 空間が戻った結果として語る。姿勢は目的にしない
  - 気づいた今・すでに向き合えている・古い癖に戻らなくていい
  - 改善指標に応じて `NARRATIVE_BLOCKS` を①②…と挿入（同ブロックは1回のみ）
  - 締め: 感覚を信じる / ヨガピラティス継続OK / オンラインは思い出す場所
  - 新規ブロック追加時は `match` 関数で指標と対応付ける

## 変更時のチェックリスト

指標・UI・文章を変えたら:

- [ ] `METRIC_DEFS` の key / name / threshold / 3種テキスト
- [ ] 計算関数 (`computeFrontalMetrics` / `computeSideMetrics`)
- [ ] オーバーレイ (`drawFrontalOverlay` / `drawSideOverlay`)
- [ ] 必要なら `NARRATIVE_BLOCKS` の `match`
- [ ] `index.html` の説明 (`detail-notes`)
- [ ] `README.md` の評価基準セクション
- [ ] ローカルサーバー + ブラウザで分析フロー確認

## 実装の原則

- **スコープ最小**: ビルドツール・フレームワーク導入はユーザーが明示要求しない限りしない
- **既存パターン踏襲**: `VIEWS` / `METRIC_DEFS` / `judge` の構造を崩さない
- **日本語UI**: ラベル・エラー・レポートはすべて日本語。お客様向けは丁寧で押し付けがましくない
- **撮影前提を守る**: 同じ立ち位置・カメラ位置・ズーム、全身が写ること

## よくある依頼への対応

| 依頼 | 触る場所 |
|------|---------|
| 指標追加・閾値調整 | `METRIC_DEFS` + 計算関数 + オーバーレイ |
| 判定ロジック変更 | `judge` |
| お客様向け文章 | `NARRATIVE_*` / `METRIC_DEFS` のテキスト（[assessment.md](assessment.md) 準拠） |
| BODYWISE 方針・伝え方 | [assessment.md](assessment.md) |
| UI改善 | `index.html` / `style.css` |
| 立体ビュー | `scene3d.js`（worldLandmarks 使用） |
| デプロイ | GitHub Pages（main / root）。`npm install` 不要 |
