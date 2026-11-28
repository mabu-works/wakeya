using System;
using System.Collections.Generic;
using System.Linq;

namespace Wakeya
{
    // 🧪 GroupLogic の簡易テストランナー（依存ライブラリなし、全件パスで終了コード0）
    internal static class LogicTests
    {
        private static int checks;
        private static int failures;

        private static void Check(bool condition, string label)
        {
            checks++;
            if (!condition)
            {
                failures++;
                Console.WriteLine("FAIL: " + label);
            }
        }

        private static void Eq(object expected, object actual, string label)
        {
            Check(Equals(expected, actual), label + " (expected: " + expected + ", actual: " + actual + ")");
        }

        private static List<string> Names(int n)
        {
            var list = new List<string>();
            for (int i = 1; i <= n; i++) list.Add("P" + i);
            return list;
        }

        private static void Main()
        {
            // 📝 parse: 空行無視・トリム・重複保持・CRLF
            var parsed = GroupLogic.ParseParticipants(" 田中 \r\n\n佐藤\n田中\n");
            Eq(3, parsed.Count, "parse count keeps duplicates");
            Eq("田中", parsed[0], "parse trims");
            Eq("田中", parsed[2], "parse duplicate kept in order");
            Eq(0, GroupLogic.ParseParticipants("").Count, "parse empty");
            Eq(0, GroupLogic.ParseParticipants(null!).Count, "parse null");

            // 👥 groups モード: 全員ちょうど1回・人数差最大1・大きいグループが先
            var rng = new Random(42);
            for (int n = 2; n <= 60; n++)
            {
                for (int g = 1; g <= n; g++)
                {
                    var groups = GroupLogic.SplitIntoGroups(Names(n), g, rng);
                    Eq(g, groups.Count, "group count n=" + n + " g=" + g);
                    var flat = groups.SelectMany(x => x).ToList();
                    Eq(n, flat.Count, "all assigned n=" + n + " g=" + g);
                    Eq(n, flat.Distinct().Count(), "exactly once n=" + n + " g=" + g);
                    int min = groups.Min(x => x.Count);
                    int max = groups.Max(x => x.Count);
                    Check(max - min <= 1, "balanced n=" + n + " g=" + g);
                    for (int i = 1; i < groups.Count; i++)
                    {
                        Check(groups[i - 1].Count >= groups[i].Count, "larger first n=" + n + " g=" + g);
                    }
                }
            }

            // 👥 重複名も行単位で全員割り当たる
            var dup = new List<string> { "田中", "田中", "田中", "佐藤" };
            var dupGroups = GroupLogic.SplitIntoGroups(dup, 2, new Random(1));
            Eq(3, dupGroups.SelectMany(x => x).Count(x => x == "田中"), "duplicate names all assigned");

            // ⚙️ resolve: エラー文言
            Eq("参加者を1人以上入れてください。", GroupLogic.ResolveGroupCount(0, "groups", 2, 3).error, "error 0 people");
            Eq("グループ分けには参加者が2人以上必要です。", GroupLogic.ResolveGroupCount(1, "groups", 1, 3).error, "error 1 person");
            Eq("グループ数は1以上で指定してください。", GroupLogic.ResolveGroupCount(5, "groups", 0, 3).error, "error groupCount 0");
            Eq("参加者（5人）よりグループ数が多いです。空のグループができてしまいます。", GroupLogic.ResolveGroupCount(5, "groups", 6, 3).error, "error too many groups");
            Eq("1グループの人数は1人以上で指定してください。", GroupLogic.ResolveGroupCount(5, "size", 2, 0).error, "error size 0");
            Eq("1グループの人数が参加者（5人）を超えています。", GroupLogic.ResolveGroupCount(5, "size", 2, 6).error, "error size too big");

            // ⚙️ resolve: 正常系と size モードのグループ数
            Eq(3, GroupLogic.ResolveGroupCount(9, "groups", 3, 3).groupCount, "groups mode passthrough");
            Eq(3, GroupLogic.ResolveGroupCount(10, "size", 2, 4).groupCount, "size mode ceil(10/4)=3");
            Eq(1, GroupLogic.ResolveGroupCount(5, "size", 2, 5).groupCount, "size mode exact fit");

            // 👥 size モード経由でも人数差最大1（10人を4人指定 → 4,3,3）
            var bySize = GroupLogic.ResolveGroupCount(10, "size", 2, 4);
            var sizeGroups = GroupLogic.SplitIntoGroups(Names(10), bySize.groupCount, new Random(7));
            Eq("4,3,3", string.Join(",", sizeGroups.Select(x => x.Count)), "size mode distribution 4,3,3");

            // 📊 結果テキストの形式
            var text = GroupLogic.BuildResultText(new List<List<string>>
            {
                new List<string> { "田中", "佐藤" },
                new List<string> { "鈴木" },
            });
            var expected = string.Join(Environment.NewLine,
                "わけや グループ分け結果", "グループ1（2人）：田中、佐藤", "グループ2（1人）：鈴木");
            Eq(expected, text, "result text format");

            Console.WriteLine("Wakeya logic tests: " + (checks - failures) + "/" + checks + " passed");
            if (failures > 0) Environment.Exit(1);
        }
    }
}
