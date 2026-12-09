"use strict";

// 🧪 わけやの純粋ロジックのテスト（node:test、依存なし）
const test = require("node:test");
const assert = require("node:assert/strict");
const {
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
} = require("../app.js");

// 🎲 決定的な乱数（mulberry32）— テストの再現用
function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function names(n) {
  const list = [];
  for (let i = 1; i <= n; i++) list.push("P" + i);
  return list;
}

function countBy(list) {
  const map = new Map();
  list.forEach((x) => map.set(x, (map.get(x) || 0) + 1));
  return map;
}

// ==========================================
// 📝 parseParticipants
// ==========================================
test("parseParticipants: 空行を無視し前後の空白を取り除く", () => {
  assert.deepEqual(parseParticipants(" 田中 \n\n佐藤\n  \n鈴木"), [
    "田中",
    "佐藤",
    "鈴木",
  ]);
});

test("parseParticipants: CRLF と末尾改行に対応する", () => {
  assert.deepEqual(parseParticipants("田中\r\n佐藤\r\n"), ["田中", "佐藤"]);
});

test("parseParticipants: 同名は別々の人として重複を保持し入力順を保つ", () => {
  assert.deepEqual(parseParticipants("田中\n佐藤\n田中"), [
    "田中",
    "佐藤",
    "田中",
  ]);
});

test("parseParticipants: 空文字列は空リスト", () => {
  assert.deepEqual(parseParticipants(""), []);
  assert.deepEqual(parseParticipants("\n\n"), []);
});

// ==========================================
// 🔀 shuffleList
// ==========================================
test("shuffleList: 元の配列を変更せず、全要素をちょうど1回ずつ含む", () => {
  const input = names(20);
  const before = input.slice();
  const out = shuffleList(input, seededRandom(7));
  assert.deepEqual(input, before);
  assert.deepEqual(countBy(out), countBy(before));
});

test("shuffleList: 同じシードでは同じ結果になる", () => {
  const input = names(12);
  assert.deepEqual(
    shuffleList(input, seededRandom(99)),
    shuffleList(input, seededRandom(99)),
  );
});

test("shuffleList: rand が常に0なら Fisher-Yates の決定的な並びになる", () => {
  // j は常に0: 後ろから順に先頭と入れ替える
  assert.deepEqual(
    shuffleList(["a", "b", "c", "d"], () => 0),
    ["b", "c", "d", "a"],
  );
});

// ==========================================
// 👥 splitIntoGroups（グループ数モード）
// ==========================================
test("splitIntoGroups: 全員がちょうど1回ずつ割り当てられる（重複名含む）", () => {
  const rng = seededRandom(1234);
  for (let n = 2; n <= 60; n++) {
    for (let g = 1; g <= n; g++) {
      const groups = splitIntoGroups(names(n), g, rng);
      assert.equal(groups.length, g);
      const flat = groups.flat();
      assert.equal(flat.length, n);
      assert.deepEqual(countBy(flat), countBy(names(n)));
    }
  }
  const dup = ["田中", "田中", "田中", "佐藤"];
  const flat = splitIntoGroups(dup, 2, seededRandom(3)).flat();
  assert.equal(flat.filter((x) => x === "田中").length, 3);
});

test("splitIntoGroups: 人数差は最大1で、大きいグループが先に来る", () => {
  const rng = seededRandom(5);
  for (let n = 2; n <= 80; n++) {
    for (let g = 1; g <= n; g++) {
      const sizes = splitIntoGroups(names(n), g, rng).map((x) => x.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `n=${n} g=${g}`);
      for (let i = 1; i < sizes.length; i++) {
        assert.ok(sizes[i - 1] >= sizes[i], `n=${n} g=${g} larger first`);
      }
    }
  }
});

test("splitIntoGroups: 具体例 10人を3グループ → 4,3,3 / 7人を2グループ → 4,3", () => {
  assert.deepEqual(
    splitIntoGroups(names(10), 3, seededRandom(1)).map((x) => x.length),
    [4, 3, 3],
  );
  assert.deepEqual(
    splitIntoGroups(names(7), 2, seededRandom(1)).map((x) => x.length),
    [4, 3],
  );
});

// ==========================================
// ⚙️ resolveGroupCount
// ==========================================
test("resolveGroupCount: 参加者不足のエラー", () => {
  assert.deepEqual(resolveGroupCount(0, "groups", "2", "3"), {
    error: "参加者を1人以上入れてください。",
  });
  assert.deepEqual(resolveGroupCount(1, "groups", "1", "3"), {
    error: "グループ分けには参加者が2人以上必要です。",
  });
  assert.deepEqual(resolveGroupCount(1, "size", "2", "1"), {
    error: "グループ分けには参加者が2人以上必要です。",
  });
});

test("resolveGroupCount: グループ数モードの検証", () => {
  assert.deepEqual(resolveGroupCount(5, "groups", "3", "3"), { groupCount: 3 });
  assert.deepEqual(resolveGroupCount(5, "groups", "5", "3"), { groupCount: 5 });
  assert.deepEqual(resolveGroupCount(5, "groups", "0", "3"), {
    error: "グループ数は1以上で指定してください。",
  });
  assert.deepEqual(resolveGroupCount(5, "groups", "", "3"), {
    error: "グループ数は1以上で指定してください。",
  });
  assert.deepEqual(resolveGroupCount(5, "groups", "abc", "3"), {
    error: "グループ数は1以上で指定してください。",
  });
  assert.deepEqual(resolveGroupCount(5, "groups", "6", "3"), {
    error:
      "参加者（5人）よりグループ数が多いです。空のグループができてしまいます。",
  });
});

test("resolveGroupCount: 人数モードの検証と ceil 計算", () => {
  assert.deepEqual(resolveGroupCount(10, "size", "2", "4"), { groupCount: 3 });
  assert.deepEqual(resolveGroupCount(9, "size", "2", "3"), { groupCount: 3 });
  assert.deepEqual(resolveGroupCount(5, "size", "2", "5"), { groupCount: 1 });
  assert.deepEqual(resolveGroupCount(5, "size", "2", "0"), {
    error: "1グループの人数は1人以上で指定してください。",
  });
  assert.deepEqual(resolveGroupCount(5, "size", "2", ""), {
    error: "1グループの人数は1人以上で指定してください。",
  });
  assert.deepEqual(resolveGroupCount(5, "size", "2", "6"), {
    error: "1グループの人数が参加者（5人）を超えています。",
  });
});

test("resolveGroupCount + splitIntoGroups: 人数モードでも人数差は最大1（最後だけ極端に少なくならない）", () => {
  const rng = seededRandom(11);
  for (let n = 2; n <= 60; n++) {
    for (let size = 1; size <= n; size++) {
      const resolved = resolveGroupCount(n, "size", "2", String(size));
      const sizes = splitIntoGroups(names(n), resolved.groupCount, rng).map(
        (x) => x.length,
      );
      assert.ok(
        Math.max(...sizes) - Math.min(...sizes) <= 1,
        `n=${n} size=${size}`,
      );
      assert.ok(
        Math.max(...sizes) <= size,
        `n=${n} size=${size} no group exceeds size`,
      );
    }
  }
});

// ==========================================
// 📊 buildResultText
// ==========================================
test("buildResultText: 見出しとグループ行の形式", () => {
  const text = buildResultText([["田中", "佐藤"], ["鈴木"]]);
  assert.equal(
    text,
    "わけや グループ分け結果\nグループ1（2人）：田中、佐藤\nグループ2（1人）：鈴木",
  );
});

// ==========================================
// 💾 保存データの形と復元
// ==========================================
test("makeSavedState: 保存キーは wakeya-data で、形は {participants, mode, groupCount, groupSize}", () => {
  assert.equal(STORAGE_KEY, "wakeya-data");
  assert.equal(THEME_KEY, "wakeya-theme");
  const state = makeSavedState("田中\n佐藤", "size", "2", "3");
  assert.deepEqual(Object.keys(state), [
    "participants",
    "mode",
    "groupCount",
    "groupSize",
  ]);
  assert.deepEqual(state, {
    participants: "田中\n佐藤",
    mode: "size",
    groupCount: "2",
    groupSize: "3",
  });
});

test("保存→復元のラウンドトリップで値がそのまま戻る", () => {
  const saved = JSON.stringify(
    makeSavedState("田中\n佐藤", "groups", "4", "5"),
  );
  assert.deepEqual(parseSavedState(saved), {
    participants: "田中\n佐藤",
    mode: "groups",
    groupCount: "4",
    groupSize: "5",
  });
});

test("parseSavedState: 壊れたデータは null を返し、不正な項目は復元しない", () => {
  assert.equal(parseSavedState(null), null);
  assert.equal(parseSavedState(""), null);
  assert.equal(parseSavedState("{not json"), null);
  assert.equal(parseSavedState("42"), null);
  assert.equal(parseSavedState('"text"'), null);
  assert.deepEqual(parseSavedState("{}"), {
    participants: null,
    mode: null,
    groupCount: null,
    groupSize: null,
  });
  assert.deepEqual(
    parseSavedState(
      JSON.stringify({
        participants: 123,
        mode: "weird",
        groupCount: "",
        groupSize: null,
      }),
    ),
    { participants: null, mode: null, groupCount: null, groupSize: null },
  );
});

test("parseSavedState: 数値の groupCount / groupSize は文字列化して復元する", () => {
  assert.deepEqual(
    parseSavedState(
      JSON.stringify({
        participants: "田中",
        mode: "size",
        groupCount: 3,
        groupSize: 4,
      }),
    ),
    { participants: "田中", mode: "size", groupCount: "3", groupSize: "4" },
  );
});

// ==========================================
// 📌 サンプル
// ==========================================
test("SAMPLE_NAMES: 従来の一般的な姓12件のまま", () => {
  assert.deepEqual(SAMPLE_NAMES, [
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
  ]);
});
