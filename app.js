"use strict";

// ==========================================
// 📌 定数
// ==========================================
const SHUFFLE_DURATION = 1200; // シャッフル演出の時間（ミリ秒）
const SHUFFLE_INTERVAL = 50; // 名前が切り替わる間隔（ミリ秒）
const SAMPLE_NAMES = [
  "田中",
  "佐藤",
  "鈴木",
  "高橋",
  "伊藤",
  "渡辺",
  "山本",
  "中村",
  "小林",
  "加藤",
  "吉田",
  "山田",
];
const STORAGE_KEY = "wakeya-data"; // 入力と主要設定の保存キー（テーマキー wakeya-theme とは別）
const THEME_KEY = "wakeya-theme";

// ==========================================
// 🧩 純粋ロジック（DOM に触れない部分）
// ==========================================
// 📝 テキストを参加者リストに変換する。空行は無視し、前後の空白は取り除く。
// 同名でも別々の人として扱うため、重複は保持し入力順も保つ（名簿の同姓同名対応）
function parseParticipants(text) {
  const result = [];
  String(text)
    .split(/\r?\n/)
    .forEach((line) => {
      const name = line.trim();
      if (name !== "") result.push(name);
    });
  return result;
}

// 🎲 Fisher-Yates シャッフル。元の配列は変更しない。乱数は差し替え可能（テスト用）
function shuffleList(list, random) {
  const rand = typeof random === "function" ? random : Math.random;
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// 🔢 シャッフルした参加者を先頭から順に配り、人数差が最大1になるよう均等に分ける
function splitIntoGroups(participants, groupCount, random) {
  const shuffled = shuffleList(participants, random);
  const base = Math.floor(shuffled.length / groupCount);
  const remainder = shuffled.length % groupCount;
  const groups = [];
  let idx = 0;
  for (let g = 0; g < groupCount; g++) {
    const size = base + (g < remainder ? 1 : 0);
    groups.push(shuffled.slice(idx, idx + size));
    idx += size;
  }
  return groups;
}

// ✅ 設定を検証する。問題なければ { groupCount }、問題があれば { error } を返す
// mode が "size" のときはグループ数を ceil(人数 ÷ 1グループの人数) で求める
function resolveGroupCount(
  participantCount,
  mode,
  groupCountValue,
  groupSizeValue,
) {
  if (participantCount === 0) {
    return { error: "参加者を1人以上入れてください。" };
  }
  if (participantCount < 2) {
    return { error: "グループ分けには参加者が2人以上必要です。" };
  }
  if (mode === "groups") {
    const n = Number.parseInt(groupCountValue, 10);
    if (!Number.isFinite(n) || n < 1) {
      return { error: "グループ数は1以上で指定してください。" };
    }
    if (n > participantCount) {
      return {
        error:
          "参加者（" +
          participantCount +
          "人）よりグループ数が多いです。空のグループができてしまいます。",
      };
    }
    return { groupCount: n };
  }
  const size = Number.parseInt(groupSizeValue, 10);
  if (!Number.isFinite(size) || size < 1) {
    return { error: "1グループの人数は1人以上で指定してください。" };
  }
  if (size > participantCount) {
    return {
      error:
        "1グループの人数が参加者（" + participantCount + "人）を超えています。",
    };
  }
  return { groupCount: Math.ceil(participantCount / size) };
}

// 🏆 結果をコピー・共有用のテキストにする
function buildResultText(groups) {
  const lines = ["わけや グループ分け結果"];
  groups.forEach((members, i) => {
    lines.push(
      "グループ" +
        (i + 1) +
        "（" +
        members.length +
        "人）：" +
        members.join("、"),
    );
  });
  return lines.join("\n");
}

// 💾 保存データの形を作る（入力欄の文字列をそのまま持つ）
function makeSavedState(
  participantsText,
  mode,
  groupCountValue,
  groupSizeValue,
) {
  return {
    participants: participantsText,
    mode: mode,
    groupCount: groupCountValue,
    groupSize: groupSizeValue,
  };
}

// 💾 保存データを検証して復元用の値に整える。使えない項目は null のままにする
// groupCount / groupSize は未指定・null・空文字のときだけ復元しない（数値は文字列化する）
function parseSavedState(raw) {
  if (!raw) return null;
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const state = {
    participants: null,
    mode: null,
    groupCount: null,
    groupSize: null,
  };
  if (typeof data.participants === "string") {
    state.participants = data.participants;
  }
  if (data.mode === "groups" || data.mode === "size") {
    state.mode = data.mode;
  }
  if (
    data.groupCount !== undefined &&
    data.groupCount !== null &&
    String(data.groupCount) !== ""
  ) {
    state.groupCount = String(data.groupCount);
  }
  if (
    data.groupSize !== undefined &&
    data.groupSize !== null &&
    String(data.groupSize) !== ""
  ) {
    state.groupSize = String(data.groupSize);
  }
  return state;
}

// ==========================================
// 🌐 ブラウザ側の配線（Node のテストでは読み込まない）
// ==========================================
if (typeof document !== "undefined") {
  // 📊 状態
  let splitting = false;
  let lastGroups = []; // 直近の結果（グループの配列）

  // 🧩 DOM 要素
  const $ = (id) => document.getElementById(id);
  const participantsArea = $("participantsArea");
  const participantCount = $("participantCount");
  const groupCountInput = $("groupCount");
  const groupSizeInput = $("groupSize");
  const groupsControl = $("groupsControl");
  const sizeControl = $("sizeControl");
  const shuffleDisplay = $("shuffleDisplay");
  const resultArea = $("resultArea");
  const splitBtn = $("splitBtn");
  const reshuffleBtn = $("reshuffleBtn");
  const copyResultBtn = $("copyResultBtn");
  const printBtn = $("printBtn");
  const splitMsg = $("splitMsg");
  const copyMsg = $("copyMsg");

  // 💾 入力と主要設定を保存する（localStorage）
  function saveData() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(
          makeSavedState(
            participantsArea.value,
            currentMode(),
            groupCountInput.value,
            groupSizeInput.value,
          ),
        ),
      );
    } catch (e) {
      /* 💾 保存できない環境でも入力・分け自体は使える */
    }
  }

  // 💾 保存した入力と設定を消す
  function clearSavedData() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      /* 🧹 削除できなくてもクリア自体は有効 */
    }
  }

  // 💾 保存した入力と設定を復元する
  function restoreData() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return;
    }
    const state = parseSavedState(raw);
    if (!state) return;
    if (state.participants !== null) {
      participantsArea.value = state.participants;
    }
    if (state.mode !== null) {
      document.querySelectorAll('input[name="splitMode"]').forEach((radio) => {
        radio.checked = radio.value === state.mode;
      });
    }
    if (state.groupCount !== null) {
      groupCountInput.value = state.groupCount;
    }
    if (state.groupSize !== null) {
      groupSizeInput.value = state.groupSize;
    }
  }

  // 👀 参加者数を表示する
  function updateCount() {
    participantCount.textContent = String(
      parseParticipants(participantsArea.value).length,
    );
  }

  participantsArea.addEventListener("input", updateCount);
  participantsArea.addEventListener("input", saveData);
  groupCountInput.addEventListener("input", saveData);
  groupCountInput.addEventListener("change", saveData);
  groupSizeInput.addEventListener("input", saveData);
  groupSizeInput.addEventListener("change", saveData);

  $("clearBtn").addEventListener("click", () => {
    participantsArea.value = "";
    clearSavedData();
    updateCount();
    participantsArea.focus();
  });

  $("sampleBtn").addEventListener("click", () => {
    participantsArea.value = SAMPLE_NAMES.join("\n");
    updateCount();
    saveData();
  });

  // 🎛️ 現在の分け方モードを返す
  function currentMode() {
    const checked = document.querySelector('input[name="splitMode"]:checked');
    return checked ? checked.value : "groups";
  }

  // 🎛️ 分け方モードに合わせて入力欄を切り替える
  function syncModeControls() {
    const mode = currentMode();
    groupsControl.hidden = mode !== "groups";
    sizeControl.hidden = mode !== "size";
  }

  document.querySelectorAll('input[name="splitMode"]').forEach((radio) => {
    radio.addEventListener("change", syncModeControls);
    radio.addEventListener("change", saveData);
  });

  // ✅ グループ分けを開始する（設定を検証してから）
  function split() {
    if (splitting) return;
    const participants = parseParticipants(participantsArea.value);
    const resolved = resolveGroupCount(
      participants.length,
      currentMode(),
      groupCountInput.value,
      groupSizeInput.value,
    );
    if (resolved.error) {
      splitMsg.textContent = resolved.error;
      return;
    }
    const groups = splitIntoGroups(participants, resolved.groupCount);
    animateAndFinish(participants, groups);
  }

  // 🔀 シャッフル演出をしてから結果を表示する
  function animateAndFinish(pool, groups) {
    splitting = true;
    updateButtons();
    splitMsg.textContent = "";
    copyMsg.textContent = "";
    resultArea.innerHTML = "";
    shuffleDisplay.classList.add("is-shuffling");

    const startTime = performance.now();
    const timer = setInterval(() => {
      const elapsed = performance.now() - startTime;
      if (elapsed >= SHUFFLE_DURATION) {
        clearInterval(timer);
        shuffleDisplay.classList.remove("is-shuffling");
        splitting = false;
        finishSplit(groups);
        return;
      }
      const name = pool[Math.floor(Math.random() * pool.length)];
      shuffleDisplay.textContent = name;
    }, SHUFFLE_INTERVAL);
  }

  // 🏆 グループ分け結果を表示する
  function finishSplit(groups) {
    lastGroups = groups.map((g) => g.slice());
    shuffleDisplay.textContent =
      "グループ分け完了（" + groups.length + "グループ）";

    const grid = document.createElement("div");
    grid.className = "group-grid";
    groups.forEach((members, i) => {
      const card = document.createElement("div");
      card.className = "group-card";
      const h = document.createElement("h3");
      h.textContent = "グループ" + (i + 1) + "（" + members.length + "人）";
      const ul = document.createElement("ul");
      members.forEach((name) => {
        const li = document.createElement("li");
        li.textContent = name;
        ul.appendChild(li);
      });
      card.appendChild(h);
      card.appendChild(ul);
      grid.appendChild(card);
    });
    resultArea.innerHTML = "";
    resultArea.appendChild(grid);
    updateButtons();
  }

  // 🔘 ボタンの有効・無効を切り替える
  function updateButtons() {
    splitBtn.disabled = splitting;
    reshuffleBtn.disabled = splitting || lastGroups.length === 0;
    copyResultBtn.disabled = splitting || lastGroups.length === 0;
    if (printBtn) printBtn.disabled = splitting || lastGroups.length === 0;
  }

  splitBtn.addEventListener("click", split);
  reshuffleBtn.addEventListener("click", split);

  // 🏆 結果をコピーする（失敗したらテキスト自体を表示して手でコピーできるようにする）
  copyResultBtn.addEventListener("click", async () => {
    if (lastGroups.length === 0) return;
    const text = buildResultText(lastGroups);
    try {
      await navigator.clipboard.writeText(text);
      copyMsg.textContent = "結果をコピーしました。";
    } catch (e) {
      copyMsg.textContent = text;
    }
  });

  // 🖨️ 結果を印刷する（印刷用CSSで入力UIを隠し、グループ表だけを出す）
  if (printBtn) {
    printBtn.addEventListener("click", () => {
      if (lastGroups.length === 0) return;
      if (
        typeof window !== "undefined" &&
        window &&
        typeof window.print === "function"
      ) {
        window.print();
      }
    });
  }

  // 🌙 テーマ切り替え（保存値がなければダークを既定にする手動トグル）
  // アイコンの出し分けは style.css の data-theme セレクタが行う
  (function initTheme() {
    var root = document.documentElement;
    if (!root || !root.getAttribute || !root.setAttribute) return;
    function apply(theme) {
      root.setAttribute("data-theme", theme);
    }
    var current = root.getAttribute("data-theme");
    if (current !== "light" && current !== "dark") {
      try {
        current = localStorage.getItem(THEME_KEY);
      } catch (e) {
        current = null;
      }
    }
    apply(current === "light" ? "light" : "dark");
    var btn = document.getElementById("themeToggle");
    if (btn && btn.addEventListener) {
      btn.addEventListener("click", function () {
        var next =
          root.getAttribute("data-theme") === "light" ? "dark" : "light";
        apply(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch (e) {
          /* 💾 保存できなくても切り替え自体は有効 */
        }
      });
    }
  })();

  // 🚀 初期化
  restoreData();
  updateCount();
  syncModeControls();
  updateButtons();
}

// 🧪 Node のテストから純粋ロジックを読み込むための公開口（ブラウザでは無効）
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SAMPLE_NAMES,
    STORAGE_KEY,
    THEME_KEY,
    parseParticipants,
    shuffleList,
    splitIntoGroups,
    resolveGroupCount,
    buildResultText,
    makeSavedState,
    parseSavedState,
  };
}
