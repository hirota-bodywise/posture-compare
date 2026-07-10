import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
import {
  initScene3D,
  updateScene3D,
  resetScene3DView,
} from "./scene3d.js";

// ---- MediaPipe Pose ランドマークのインデックス ----
const LM = {
  NOSE: 0,
  EAR_L: 7, EAR_R: 8,
  SHOULDER_L: 11, SHOULDER_R: 12,
  HIP_L: 23, HIP_R: 24,
  KNEE_L: 25, KNEE_R: 26,
  ANKLE_L: 27, ANKLE_R: 28,
};

const MAX_CANVAS_WIDTH = 720;

// ---- 4つの撮影方向 ----
const VIEWS = [
  { id: "front", label: "正面", type: "frontal", criterion: "正中線+耳ライン" },
  { id: "left", label: "左半身", type: "side", criterion: "耳-外踝ライン" },
  { id: "back", label: "背面", type: "frontal", criterion: "正中線+耳ライン" },
  { id: "right", label: "右半身", type: "side", criterion: "耳-外踝ライン" },
];

// ---- ビュー種別ごとの指標定義 ----
const METRIC_DEFS = {
  frontal: [
    {
      key: "headTilt",
      name: "頭部の傾き(耳ライン)",
      unit: "°",
      threshold: 1.5,
      improveText: "左右の耳を結ぶ線が水平に近づき、頭の傾きが整っています。",
      worsenText: "頭がやや左右に傾く方向に変化しています。",
      neutralText: "頭の傾きに大きな変化はありません。",
    },
    {
      key: "headOffset",
      name: "頭部の正中線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "頭の位置が正中線に近づき、左右バランスが整っています。",
      worsenText: "頭の位置がやや正中線から外れる方向に変化しています。",
      neutralText: "頭の左右位置に大きな変化はありません。",
    },
    {
      key: "shoulderOffset",
      name: "肩中心の正中線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "肩の中心が正中線に近づき、上半身の左右バランスが整っています。",
      worsenText: "肩の中心がやや正中線から外れる方向に変化しています。",
      neutralText: "肩の左右位置に大きな変化はありません。",
    },
    {
      key: "hipOffset",
      name: "骨盤中心の正中線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "骨盤の中心が正中線に近づき、土台のバランスが整っています。",
      worsenText: "骨盤の中心がやや正中線から外れる方向に変化しています。",
      neutralText: "骨盤の左右位置に大きな変化はありません。",
    },
  ],
  side: [
    {
      key: "plumbLean",
      name: "耳-外踝ライン前傾角",
      unit: "°",
      threshold: 1.5,
      improveText: "耳-外踝の基準線が鉛直に近づき、まっすぐ立てるようになっています。",
      worsenText: "からだ全体がやや前後に傾く方向に変化しています。",
      neutralText: "からだ全体の傾きに大きな変化はありません。",
    },
    {
      key: "shoulderDev",
      name: "肩の基準線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "肩が耳-外踝ラインに近づき、巻き肩・猫背傾向が改善しています。",
      worsenText: "肩がやや基準線から前後にずれる方向に変化しています。",
      neutralText: "肩の前後位置に大きな変化はありません。",
    },
    {
      key: "hipDev",
      name: "骨盤の基準線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "骨盤が耳-外踝ラインに近づき、重心バランスが整っています。",
      worsenText: "骨盤がやや基準線から前後にずれる方向に変化しています。",
      neutralText: "骨盤の前後位置に大きな変化はありません。",
    },
    {
      key: "kneeDev",
      name: "膝の基準線偏位",
      unit: "%",
      threshold: 1.0,
      improveText: "膝が耳-外踝ラインに近づき、下肢のラインが整っています。",
      worsenText: "膝がやや基準線から前後にずれる方向に変化しています。",
      neutralText: "膝の前後位置に大きな変化はありません。",
    },
  ],
};

// ---- お客様向け総括レポート ----
// 方針: .cursor/skills/posture-compare/assessment.md
// 改善指標に応じたブロックが①②…として挿入される
const NARRATIVE_BLOCKS = [
  {
    match: (imp) => imp.view.type === "side" && imp.def.key === "plumbLean",
    heading: "首のあたりに、空間が戻ってきています",
    body: [
      "横から見ると、いちばんわかりやすい変化かもしれません。",
      "施術前は頭が少し前に出て、首の後ろが詰まっている印象がありました。",
      "いまは首の付け根から頭までに余裕が戻り、頭が身体の上に自然と乗るようになっています。",
      "「首を伸ばした」のではなく、首の空間が戻った状態です。",
    ],
  },
  {
    match: (imp) => imp.view.type === "side" && imp.def.key === "shoulderDev",
    heading: "胸郭に余裕ができ、呼吸のスペースが広がっています",
    body: [
      "胸を無理に反らせたわけではありません。",
      "肩が耳-外踝の基準線に近づき、胸郭の前後に少し余裕ができました。",
      "空気が入る容積が増えるほど、身体は自然と軽く立てるようになります。",
    ],
  },
  {
    match: (imp) => imp.view.type === "side" && imp.def.key === "hipDev",
    heading: "腰だけで支える使い方から、離れてきています",
    body: [
      "施術前は、腰まわりで身体を支えている印象がありました。",
      "いまは頭から足までのつながりが戻り、一点だけが頑張るのではなく、全身で体重を受けられる使い方に近づいています。",
    ],
  },
  {
    match: (imp) => imp.view.type === "side" && imp.def.key === "kneeDev",
    heading: "膝を経由して、頭から足までのつながりが戻っています",
    body: [
      "側面から見ると、膝が耳-外踝の基準線に近づき、下肢のラインが整ってきています。",
      "膝だけが頑張るのではなく、頭から足まで一本の流れで支えられる使い方に近づいています。",
    ],
  },
  {
    match: (imp) =>
      imp.view.type === "frontal" &&
      (imp.def.key === "headTilt" || imp.def.key === "headOffset"),
    heading: "頭が身体の中心に戻ってきています",
    body: [
      "正面から見ると、頭の傾きや左右のずれが小さくなり、身体の中心の真上に頭が乗るようになっています。",
      "首か肩のどちらか一方だけが頑張る必要がなくなってきている状態です。",
    ],
  },
  {
    match: (imp) => imp.view.type === "frontal" && imp.def.key === "shoulderOffset",
    heading: "肩の左右バランスが整ってきています",
    body: [
      "左右の肩の中心が正中線に近づいています。",
      "どちらかの肩だけで身体を引き上げる使い方が減り、上半身の力みが抜けやすくなっています。",
    ],
  },
  {
    match: (imp) => imp.view.type === "frontal" && imp.def.key === "hipOffset",
    heading: "足の接地が自然になっています",
    body: [
      "前から見ると、左右の重心が揃い、身体全体の中心が取りやすくなっています。",
      "無理に揃えたのではなく、上の使い方が変わった結果として、下も自然に整ってきています。",
    ],
  },
];

const NARRATIVE_INTRO = [
  "今日感じた身体の変化は、あなた自身が気づき、向き合った結果です。",
  "「まっすぐ立とう」と頑張ったわけではありません。身体の中に空間が戻ったことで、自然と見た目も変わり始めています。",
];

const NARRATIVE_INTRO_NEUTRAL = [
  "今日の写真では、大きな見た目の変化よりも、いまの良い状態が保たれていることが伝わってきます。",
  "姿勢は毎回大きく変わるものではありません。身体の中の空間が保たれていること、それ自体が大切なサインです。",
];

const NARRATIVE_BRIDGE = [
  "身体の中で感じた変化は、写真にもちゃんと現れています。感覚の方がリアルですが、見た目にも出ているから、今日の気づきはより確かなものになっているはずです。",
  "この写真は、今日という一日のフットプリントです。過去の無意識の癖が残した形もありますが、気づいた今から、その癖に縋る必要はありません。",
];

const NARRATIVE_BRIDGE_NEUTRAL = [
  "今日の写真は、大きな変化がなくても、いまの身体の状態を客観的に残すフットプリントになります。",
  "身体で感じていることがいちばんリアルです。写真は、その感覚を思い出すための材料のひとつです。",
];

const NARRATIVE_CLOSING = `
<h4>気づいた今から</h4>
<p>長いあいだ、無意識の癖が身体に残していたこともあるかもしれません。でも、そのことに気づいた<strong>今この瞬間</strong>から、話は変わります。すでに、これまで以上に身体と向き合えている状態です。</p>
<p>じわじわ変化してきた身体も、これから良くなっていけます。変わるのはあなた自身。今日のセッションは、そのきっかけのひとつにすぎません。</p>
<h4>大切なのは、自分の感覚を信じること</h4>
<p>不安になって誰かの正解に縋るのではなく、「これだったらいい感じになりそう」と感じたことを、自分の指標にしてください。姿勢は<strong>結果</strong>であって、目的ではありません。</p>
<p>身体の中には、呼吸する空間、内臓が動く空間、関節が滑る空間、力が伝わる空間があります。その空間が戻ると、身体は自然とバランスを取り始めます。</p>
<h4>これからの過ごし方</h4>
<p>「良い姿勢を保とう」とする必要はありません。いつものヨガやピラティスを続けるのも、もちろんバッチリです。</p>
<p>誰かの「ねばならない」思想にはまらず、<strong>自分の身体感覚を大切にして</strong> 生きましょう。続けるとはルーティンをこなすことではなく、感覚の変化の発見を続けること。身体的にも思考的にも、自由にいられます。</p>
<p>今日の感覚を思い出したくなったら、BODYWISE のオンラインでも、いつでも一緒に思い出せます。</p>
`;

const state = {
  landmarker: null,
  scene3dReady: false,
  // viewId -> { before: {image, landmarks, worldLandmarks}, after: {...} }
  views: Object.fromEntries(VIEWS.map((v) => [v.id, { before: null, after: null }])),
};

const els = {
  viewsContainer: document.getElementById("views-container"),
  modelStatus: document.getElementById("model-status"),
  analyzeBtn: document.getElementById("analyze-btn"),
  btnLabel: document.querySelector("#analyze-btn .btn-label"),
  btnSpinner: document.querySelector("#analyze-btn .btn-spinner"),
  resultSection: document.getElementById("result-section"),
  summaryBox: document.getElementById("summary-box"),
  viewResults: document.getElementById("view-results"),
  narrativeBox: document.getElementById("narrative-box"),
  copyNarrativeBtn: document.getElementById("copy-narrative-btn"),
  scene3dWrap: document.getElementById("scene3d-wrap"),
  scene3dContainer: document.getElementById("scene3d-container"),
  scene3dBefore: document.getElementById("scene3d-before"),
  scene3dAfter: document.getElementById("scene3d-after"),
  scene3dReset: document.getElementById("scene3d-reset"),
};

// ---------------------------------------------------------------
// アップロードUIの生成
// ---------------------------------------------------------------
function buildUploadUI() {
  for (const view of VIEWS) {
    const block = document.createElement("div");
    block.className = "view-block";
    block.innerHTML = `
      <div class="view-header">
        <span class="view-name">${view.label}</span>
        <span class="view-criterion">評価基準: ${view.criterion}</span>
      </div>
      <div class="upload-grid">
        ${["before", "after"]
          .map((phase) => {
            const id = `${view.id}-${phase}`;
            const tag = phase === "before" ? "施術前" : "施術後";
            const tagClass = phase === "before" ? "tag-before" : "tag-after";
            return `
              <div class="upload-slot">
                <input type="file" id="file-${id}" accept="image/*" hidden />
                <label for="file-${id}" class="upload-label compact">
                  <div class="upload-tag ${tagClass}">${tag}</div>
                  <div class="upload-placeholder" id="placeholder-${id}">
                    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 16V4m0 0l-4 4m4-4l4 4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke-linecap="round"/></svg>
                    <span>写真を選択</span>
                  </div>
                  <canvas id="canvas-${id}" class="photo-canvas" hidden></canvas>
                </label>
                <div class="slot-status" id="status-${id}"></div>
              </div>`;
          })
          .join("")}
      </div>`;
    els.viewsContainer.appendChild(block);
    setupUpload(view.id, "before");
    setupUpload(view.id, "after");
  }
}

// ---------------------------------------------------------------
// 初期化: ポーズ検出モデルの読み込み
// ---------------------------------------------------------------
async function initModel() {
  try {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    state.landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
        delegate: "GPU",
      },
      runningMode: "IMAGE",
      numPoses: 1,
    });
    els.modelStatus.textContent = "AIモデルの準備ができました";
    els.modelStatus.classList.add("ready");
    updateAnalyzeButton();
  } catch (err) {
    console.error(err);
    els.modelStatus.textContent =
      "AIモデルの読み込みに失敗しました。ネット接続を確認してページを再読み込みしてください。";
    els.modelStatus.classList.add("error");
  }
}

// ---------------------------------------------------------------
// 写真アップロード処理
// ---------------------------------------------------------------
function setupUpload(viewId, phase) {
  const id = `${viewId}-${phase}`;
  const input = document.getElementById(`file-${id}`);
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    const status = document.getElementById(`status-${id}`);
    status.textContent = "読み込み中…";
    status.className = "slot-status";
    try {
      const image = await loadImage(file);
      state.views[viewId][phase] = { image, landmarks: null };
      drawPhoto(viewId, phase);
      status.textContent = "写真を読み込みました";
      status.classList.add("ok");
      els.resultSection.hidden = true;
    } catch (err) {
      console.error(err);
      status.textContent = "画像の読み込みに失敗しました";
      status.classList.add("error");
      state.views[viewId][phase] = null;
    }
    updateAnalyzeButton();
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function drawPhoto(viewId, phase, landmarks = null) {
  const { image } = state.views[viewId][phase];
  const canvas = document.getElementById(`canvas-${viewId}-${phase}`);
  const placeholder = document.getElementById(`placeholder-${viewId}-${phase}`);
  const scale = Math.min(1, MAX_CANVAS_WIDTH / image.naturalWidth);
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  canvas.hidden = false;
  placeholder.style.display = "none";
  if (landmarks) {
    const viewType = VIEWS.find((v) => v.id === viewId).type;
    if (viewType === "frontal") drawFrontalOverlay(ctx, canvas, landmarks);
    else drawSideOverlay(ctx, canvas, landmarks);
  }
}

function completeViews() {
  return VIEWS.filter((v) => state.views[v.id].before && state.views[v.id].after);
}

function updateAnalyzeButton() {
  els.analyzeBtn.disabled = !(state.landmarker && completeViews().length > 0);
}

// ---------------------------------------------------------------
// 分析の実行
// ---------------------------------------------------------------
async function analyze() {
  setBusy(true);
  try {
    await new Promise((r) => setTimeout(r, 30));

    const targets = completeViews();
    const results = [];
    for (const view of targets) {
      const metrics = {};
      for (const phase of ["before", "after"]) {
        const entry = state.views[view.id][phase];
        const result = state.landmarker.detect(entry.image);
        if (!result.landmarks || result.landmarks.length === 0) {
          throw new Error(
            `「${view.label}・${phase === "before" ? "施術前" : "施術後"}」の写真から人物を検出できませんでした。全身が写った写真をお使いください。`
          );
        }
        entry.landmarks = result.landmarks[0];
        entry.worldLandmarks = result.worldLandmarks?.[0] ?? null;
        drawPhoto(view.id, phase, entry.landmarks);
        metrics[phase] =
          view.type === "frontal"
            ? computeFrontalMetrics(entry.landmarks)
            : computeSideMetrics(entry.landmarks);
      }
      results.push({ view, before: metrics.before, after: metrics.after });
    }

    renderReport(results);
    renderScene3D();
    els.resultSection.hidden = false;
    els.resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    alert(err.message || "分析中にエラーが発生しました。");
    console.error(err);
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  els.analyzeBtn.disabled = busy;
  els.btnSpinner.hidden = !busy;
  els.btnLabel.textContent = busy ? "分析中…" : "からだの変化を分析する";
  if (!busy) updateAnalyzeButton();
}

// ---------------------------------------------------------------
// 指標計算 — 正面・背面(正中線 + 左右の耳を結ぶ線)
// ---------------------------------------------------------------
function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function computeFrontalMetrics(lms) {
  const earL = lms[LM.EAR_L], earR = lms[LM.EAR_R];
  const earMid = midpoint(earL, earR);
  const shoulderMid = midpoint(lms[LM.SHOULDER_L], lms[LM.SHOULDER_R]);
  const hipMid = midpoint(lms[LM.HIP_L], lms[LM.HIP_R]);
  const ankleMid = midpoint(lms[LM.ANKLE_L], lms[LM.ANKLE_R]);
  const bodyHeight = Math.abs(ankleMid.y - earMid.y);

  // 耳ラインの水平からの傾き(°)。0°が水平
  const headTilt =
    (Math.atan2(earR.y - earL.y, earR.x - earL.x) * 180) / Math.PI;
  const normTilt = ((headTilt % 180) + 180) % 180;
  const tiltFromHorizontal = normTilt > 90 ? normTilt - 180 : normTilt;

  // 正中線(くるぶし中点を通る鉛直線)からの左右偏位(身長比%)
  const offset = (p) => ((p.x - ankleMid.x) / bodyHeight) * 100;

  return {
    headTilt: tiltFromHorizontal,
    headOffset: offset(earMid),
    shoulderOffset: offset(shoulderMid),
    hipOffset: offset(hipMid),
  };
}

// ---------------------------------------------------------------
// 指標計算 — 左右側面(耳から外踝への線)
// ---------------------------------------------------------------
function pickSide(lms) {
  const leftVis =
    (lms[LM.EAR_L].visibility ?? 0) +
    (lms[LM.SHOULDER_L].visibility ?? 0) +
    (lms[LM.HIP_L].visibility ?? 0);
  const rightVis =
    (lms[LM.EAR_R].visibility ?? 0) +
    (lms[LM.SHOULDER_R].visibility ?? 0) +
    (lms[LM.HIP_R].visibility ?? 0);
  return leftVis >= rightVis
    ? { ear: lms[LM.EAR_L], shoulder: lms[LM.SHOULDER_L], hip: lms[LM.HIP_L], knee: lms[LM.KNEE_L], ankle: lms[LM.ANKLE_L] }
    : { ear: lms[LM.EAR_R], shoulder: lms[LM.SHOULDER_R], hip: lms[LM.HIP_R], knee: lms[LM.KNEE_R], ankle: lms[LM.ANKLE_R] };
}

// 顔の向き: 鼻が耳より右にあれば右向き(+1)、左なら左向き(-1)
function facingSign(lms, side) {
  return lms[LM.NOSE].x >= side.ear.x ? 1 : -1;
}

function computeSideMetrics(lms) {
  const s = pickSide(lms);
  const sign = facingSign(lms, s);
  const bodyHeight = Math.abs(s.ankle.y - s.ear.y);

  // 耳-外踝ラインの鉛直からの傾き(°)。プラス = 前傾
  const plumbLean =
    (Math.atan2((s.ear.x - s.ankle.x) * sign, s.ankle.y - s.ear.y) * 180) /
    Math.PI;

  // 耳-外踝ライン上の、指定した高さでのx座標
  const lineXAt = (y) =>
    s.ear.x + ((s.ankle.x - s.ear.x) * (y - s.ear.y)) / (s.ankle.y - s.ear.y);

  // 基準線からの前後偏位(身長比%)。プラス = 基準線より前
  const dev = (p) => (((p.x - lineXAt(p.y)) * sign) / bodyHeight) * 100;

  return {
    plumbLean,
    shoulderDev: dev(s.shoulder),
    hipDev: dev(s.hip),
    kneeDev: dev(s.knee),
  };
}

// ---------------------------------------------------------------
// オーバーレイ描画
// ---------------------------------------------------------------
function toPx(p, canvas) {
  return { x: p.x * canvas.width, y: p.y * canvas.height };
}

function drawDashedVertical(ctx, canvas, x) {
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, canvas.height);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawJoint(ctx, p, color = "#2f6df6") {
  ctx.beginPath();
  ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawSegment(ctx, a, b, color, width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

// 正面・背面: 正中線 + 耳/肩/腰の水平ライン
function drawFrontalOverlay(ctx, canvas, lms) {
  ctx.save();
  const earL = toPx(lms[LM.EAR_L], canvas);
  const earR = toPx(lms[LM.EAR_R], canvas);
  const shL = toPx(lms[LM.SHOULDER_L], canvas);
  const shR = toPx(lms[LM.SHOULDER_R], canvas);
  const hipL = toPx(lms[LM.HIP_L], canvas);
  const hipR = toPx(lms[LM.HIP_R], canvas);
  const ankL = toPx(lms[LM.ANKLE_L], canvas);
  const ankR = toPx(lms[LM.ANKLE_R], canvas);

  // 正中線(くるぶし中点を通る鉛直線)
  drawDashedVertical(ctx, canvas, (ankL.x + ankR.x) / 2);

  // 耳ライン(評価基準なので強調)
  drawSegment(ctx, earL, earR, "#e05a6d", 4);
  // 肩・腰ライン(補助)
  drawSegment(ctx, shL, shR, "#2f6df6");
  drawSegment(ctx, hipL, hipR, "#2f6df6");

  for (const p of [earL, earR]) drawJoint(ctx, p, "#e05a6d");
  for (const p of [shL, shR, hipL, hipR, ankL, ankR]) drawJoint(ctx, p);
  ctx.restore();
}

// 側面: 耳-外踝の基準線 + 骨格チェーン
function drawSideOverlay(ctx, canvas, lms) {
  ctx.save();
  const s = pickSide(lms);
  const ear = toPx(s.ear, canvas);
  const shoulder = toPx(s.shoulder, canvas);
  const hip = toPx(s.hip, canvas);
  const knee = toPx(s.knee, canvas);
  const ankle = toPx(s.ankle, canvas);

  // 鉛直参照線(外踝を通る)
  drawDashedVertical(ctx, canvas, ankle.x);

  // 耳-外踝の基準線(評価基準なので強調)
  drawSegment(ctx, ear, ankle, "#e05a6d", 4);

  // 骨格チェーン(補助)
  ctx.strokeStyle = "#2f6df6";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(ear.x, ear.y);
  for (const p of [shoulder, hip, knee, ankle]) ctx.lineTo(p.x, p.y);
  ctx.stroke();

  drawJoint(ctx, ear, "#e05a6d");
  drawJoint(ctx, ankle, "#e05a6d");
  for (const p of [shoulder, hip, knee]) drawJoint(ctx, p);
  ctx.restore();
}

// ---------------------------------------------------------------
// レポート生成
// ---------------------------------------------------------------
// すべての指標は「0に近いほど良い」(傾き・偏位)
function judge(def, before, after) {
  const diff = Math.abs(before) - Math.abs(after); // プラス = 改善
  if (Math.abs(diff) < def.threshold) return "neutral";
  return diff > 0 ? "improve" : "worsen";
}

function renderReport(results) {
  els.viewResults.innerHTML = "";
  const allImprovements = [];
  const allWorsenings = [];

  for (const { view, before, after } of results) {
    const defs = METRIC_DEFS[view.type];
    const section = document.createElement("div");
    section.className = "view-result";
    section.innerHTML = `
      <div class="view-result-header">
        <span class="view-name">${view.label}</span>
        <span class="view-criterion">評価基準: ${view.criterion}</span>
      </div>`;
    const grid = document.createElement("div");
    grid.className = "metrics-grid";

    for (const def of defs) {
      const b = before[def.key];
      const a = after[def.key];
      const verdict = judge(def, b, a);
      if (verdict === "improve") allImprovements.push({ view, def });
      if (verdict === "worsen") allWorsenings.push({ view, def });

      const deltaLabel =
        verdict === "improve" ? "改善" : verdict === "worsen" ? "要観察" : "変化なし";
      const icon = verdict === "improve" ? "▲" : verdict === "worsen" ? "▽" : "―";
      const comment =
        verdict === "improve"
          ? def.improveText
          : verdict === "worsen"
            ? def.worsenText
            : def.neutralText;

      const card = document.createElement("div");
      card.className = "metric-card";
      card.innerHTML = `
        <div class="metric-name">${def.name}</div>
        <div class="metric-values">
          <span class="val-before">${b.toFixed(1)}${def.unit}</span>
          <span class="arrow">→</span>
          <span class="val-after">${a.toFixed(1)}${def.unit}</span>
        </div>
        <span class="metric-delta ${verdict}">${icon} ${deltaLabel}</span>
        <div class="metric-comment">${comment}</div>`;
      grid.appendChild(card);
    }
    section.appendChild(grid);
    els.viewResults.appendChild(section);
  }

  // 総合サマリー
  const viewCount = results.length;
  const viewLabels = results.map((r) => r.view.label).join("・");
  let summary = `<h3>施術後の変化まとめ(${viewLabels}の${viewCount}方向を分析)</h3>`;

  if (allImprovements.length > 0) {
    summary += `<ul>${allImprovements
      .map(
        ({ view, def }) =>
          `<li><strong>${view.label}</strong>: ${def.name}が改善 — ${def.improveText}</li>`
      )
      .join("")}</ul>`;
    if (allWorsenings.length > 0) {
      summary += `<p style="margin-top:8px">一方で ${allWorsenings
        .map(({ view, def }) => `${view.label}の${def.name}`)
        .join("、")} は数値がやや変化しているため、経過観察をおすすめします。</p>`;
    }
  } else if (allWorsenings.length > 0) {
    summary += `<p>今回の比較では明確な改善は検出されませんでした。${allWorsenings
      .map(({ view, def }) => `${view.label}の${def.name}`)
      .join("、")} の数値が変化しています。撮影条件(立ち位置・カメラ位置)が前後で同じかもあわせてご確認ください。</p>`;
  } else {
    summary += `<p>各指標に大きな変化は見られませんでした。姿勢が安定して維持されている状態です。</p>`;
  }
  els.summaryBox.innerHTML = summary;

  renderNarrative(allImprovements);
}

// ---------------------------------------------------------------
// 立体ビュー（Three.js）
// ---------------------------------------------------------------
function ensureScene3D() {
  if (state.scene3dReady) return;
  initScene3D(els.scene3dContainer);
  state.scene3dReady = true;
}

function renderScene3D() {
  const hasAny = VIEWS.some((v) => state.views[v.id].before || state.views[v.id].after);
  if (!hasAny) {
    els.scene3dWrap.hidden = true;
    return;
  }
  ensureScene3D();
  els.scene3dWrap.hidden = false;
  setScene3DToggle("after");
  updateScene3D(state.views, "after");
}

function setScene3DToggle(phase) {
  els.scene3dBefore.classList.toggle("active", phase === "before");
  els.scene3dAfter.classList.toggle("active", phase === "after");
  updateScene3D(state.views, phase);
}

// ---------------------------------------------------------------
// お客様向け総括レポート(今日の身体の変化)
// ---------------------------------------------------------------
function circledNumber(i) {
  return String.fromCharCode(0x2460 + i); // ① ② ③ …
}

function buildNarrativeSections(improvements) {
  // 同じ文章ブロックは左右側面などで重複しないよう1回だけ使う
  const sections = [];
  for (const block of NARRATIVE_BLOCKS) {
    if (improvements.some((imp) => block.match(imp))) sections.push(block);
  }
  return sections;
}

function renderNarrative(improvements) {
  const sections = buildNarrativeSections(improvements);
  const hasChanges = sections.length > 0;
  const intro = hasChanges ? NARRATIVE_INTRO : NARRATIVE_INTRO_NEUTRAL;
  const bridge = hasChanges ? NARRATIVE_BRIDGE : NARRATIVE_BRIDGE_NEUTRAL;

  let html = `<h3>今日の身体の変化</h3>`;
  html += intro.map((p) => `<p>${p}</p>`).join("");

  sections.forEach((block, i) => {
    html += `<h4>${circledNumber(i)} ${block.heading}</h4>`;
    html += block.body.map((p) => `<p>${p}</p>`).join("");
  });

  html += bridge.map((p) => `<p>${p}</p>`).join("");
  html += NARRATIVE_CLOSING;
  els.narrativeBox.innerHTML = html;
}

async function copyNarrative() {
  // HTMLからコピー用のプレーンテキストを組み立てる
  const lines = [];
  for (const node of els.narrativeBox.children) {
    if (node.tagName === "H3") {
      lines.push(node.textContent, "");
    } else if (node.tagName === "H4") {
      lines.push("", "■ " + node.textContent, "");
    } else if (node.tagName === "UL") {
      for (const li of node.children) lines.push("・" + li.textContent);
      lines.push("");
    } else {
      lines.push(node.textContent, "");
    }
  }
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  try {
    await navigator.clipboard.writeText(text);
    els.copyNarrativeBtn.textContent = "コピーしました";
    setTimeout(() => (els.copyNarrativeBtn.textContent = "文章をコピー"), 2000);
  } catch {
    alert("コピーに失敗しました。文章を選択して手動でコピーしてください。");
  }
}

// ---------------------------------------------------------------
// 起動
// ---------------------------------------------------------------
buildUploadUI();
els.analyzeBtn.addEventListener("click", analyze);
els.copyNarrativeBtn.addEventListener("click", copyNarrative);
els.scene3dBefore.addEventListener("click", () => setScene3DToggle("before"));
els.scene3dAfter.addEventListener("click", () => setScene3DToggle("after"));
els.scene3dReset.addEventListener("click", resetScene3DView);
initModel();
