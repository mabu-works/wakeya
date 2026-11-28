using System;
using System.Collections.Generic;

namespace Wakeya
{
    // 🧩 グループ分けの純粋ロジック（Web版 app.js と同じ仕様。画面に依存しない）
    internal static class GroupLogic
    {
        // 📌 サンプル名（Web版 SAMPLE_NAMES と同じ12件の一般的な姓）
        internal static readonly string[] SampleNames =
        {
            "田中", "佐藤", "鈴木", "高橋", "伊藤", "渡辺", "山本", "中村", "小林", "加藤", "吉田", "山田"
        };

        // 📝 テキストを参加者リストに変換する。空行は無視し、前後の空白は取り除く。
        // 同名でも別々の人として扱うため、重複は保持し入力順も保つ（名簿の同姓同名対応）
        internal static List<string> ParseParticipants(string text)
        {
            var result = new List<string>();
            foreach (var line in (text ?? "").Split(new[] { "\r\n", "\n" }, StringSplitOptions.None))
            {
                var name = line.Trim();
                if (name.Length == 0) continue;
                result.Add(name);
            }
            return result;
        }

        // 🔀 Fisher-Yates シャッフル。元のリストは変更しない
        internal static List<string> Shuffled(IReadOnlyList<string> list, Random random)
        {
            var arr = new string[list.Count];
            for (int k = 0; k < list.Count; k++) arr[k] = list[k];
            for (int i = arr.Length - 1; i > 0; i--)
            {
                int j = random.Next(i + 1);
                (arr[i], arr[j]) = (arr[j], arr[i]);
            }
            return new List<string>(arr);
        }

        // 👥 シャッフルした参加者を先頭から順に配り、人数差が最大1になるよう均等に分ける
        internal static List<List<string>> SplitIntoGroups(IReadOnlyList<string> participants, int groupCount, Random random)
        {
            var shuffled = Shuffled(participants, random);
            int baseSize = shuffled.Count / groupCount;
            int remainder = shuffled.Count % groupCount;
            var groups = new List<List<string>>();
            int idx = 0;
            for (int g = 0; g < groupCount; g++)
            {
                int size = baseSize + (g < remainder ? 1 : 0);
                groups.Add(shuffled.GetRange(idx, size));
                idx += size;
            }
            return groups;
        }

        // ⚙️ 設定を検証する。問題なければ groupCount、問題があれば error を返す
        // mode が "size" のときはグループ数を ceil(人数 ÷ 1グループの人数) で求める
        internal static (int groupCount, string error) ResolveGroupCount(
            int participantCount, string mode, int groupCountValue, int groupSizeValue)
        {
            if (participantCount == 0) return (0, "参加者を1人以上入れてください。");
            if (participantCount < 2) return (0, "グループ分けには参加者が2人以上必要です。");
            if (mode == "groups")
            {
                if (groupCountValue < 1) return (0, "グループ数は1以上で指定してください。");
                if (groupCountValue > participantCount)
                {
                    return (0, "参加者（" + participantCount + "人）よりグループ数が多いです。空のグループができてしまいます。");
                }
                return (groupCountValue, "");
            }
            if (groupSizeValue < 1) return (0, "1グループの人数は1人以上で指定してください。");
            if (groupSizeValue > participantCount)
            {
                return (0, "1グループの人数が参加者（" + participantCount + "人）を超えています。");
            }
            return ((int)Math.Ceiling(participantCount / (double)groupSizeValue), "");
        }

        // 📊 結果をコピー用のテキストにする
        internal static string BuildResultText(IReadOnlyList<IReadOnlyList<string>> groups)
        {
            var lines = new List<string> { "わけや グループ分け結果" };
            for (int i = 0; i < groups.Count; i++)
            {
                lines.Add("グループ" + (i + 1) + "（" + groups[i].Count + "人）：" + string.Join("、", groups[i]));
            }
            return string.Join(Environment.NewLine, lines);
        }
    }
}
