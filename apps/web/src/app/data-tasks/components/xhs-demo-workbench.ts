import type { XhsRunDto, XhsSampleDto, XhsWorkbenchDto } from "../../../lib/config-api";
import { blankXhsRun } from "./xhs-workflow";

function demoDate(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function createDemoXhsWorkbench(): XhsWorkbenchDto {
  const productId = "demo-commuter-bottle";
  const samples: XhsSampleDto[] = [
    "通勤包里容易漏水？我试了三种杯盖",
    "赶地铁时，单手开水杯好用吗",
    "办公桌上的杯子如何避免误碰",
    "背电脑还要带水，杯身多大合适",
    "夏天带冰水出门，杯壁会积水吗",
    "上班路上怎么选方便清洗的杯子",
  ].map((title, index) => ({
    id: `demo-sample-${index + 1}`, productId, title, url: "", author: `演练作者 ${index + 1}`,
    publishedOn: demoDate(index + 1), notes: "本条笔记是工作台内置演练记录。",
    status: index === 0 ? "candidate" : "selected", rejectionReason: "", followers: 800 + index * 310,
    likes: 1_400 + index * 245, collections: 530 + index * 130, comments: 48 + index * 10,
    intentSignal: "示例评论询问杯盖能否拆洗、是否适合单手操作。", contentType: "场景体验",
    coverText: "通勤时怎么选水杯", sourceText: "示例笔记先写通勤路上的不便，再记录开合、装包和清洗三种动作，最后说明不同习惯需要关注的细节。",
  }));
  const runs: XhsRunDto[] = samples.slice(2).map((sample, index) => {
    const run = blankXhsRun(sample.id);
    run.breakdown = {
      topic: "早高峰通勤时，读者在意开盖和收纳是否顺手。",
      title: "从一个真实动作切入，给出可检验的问题。",
      cover: "用具体场景词和产品细节让读者快速判断相关性。",
      body: "先交代场景，再展示操作过程，最后总结适用条件。",
      comments: "拆洗、单手操作和杯盖尺寸是值得追问的细节。",
      transfer: "先交代场景，再展示真实操作\n一个正文段落只验证一个细节",
    };
    if (index >= 1) {
      run.draft = { axis: "scene", direction: "上班通勤中记录实际使用动作", title: `通勤杯实用记录 ${index}`,
        coverText: "上班带杯，三个实际动作", body: "从包里取出水杯、打开和拆洗是三种不同的使用动作。先按真实场景记录需要关注的细节，再补自己的实拍与结果。", editReason: "把功能列表改成读者日常会遇到的三个动作。" };
    }
    if (index >= 2) {
      run.publication = { state: "published", checks: { experience: true, claims: true, originality: true },
        url: `https://www.xiaohongshu.com/explore/datalab-demo-${index}`, publishedOn: demoDate(2), reviewNotes: "演练用检查记录。" };
    }
    if (index >= 3) {
      run.metrics = { exposure: 48_000, views: 5_420, likes: 400, collections: 325, comments: 68, leads: 16, capturedOn: demoDate(0) };
    }
    return run;
  });
  return { revision: 0, state: {
    activeProductId: productId,
    products: [{ id: productId, name: "云行通勤杯（演练）", category: "便携水杯", audience: "早晚通勤的上班族", price: "¥69–99",
      sellingPoints: "单手开合｜走路时容易操作\n杯盖易拆｜日常清洗方便", scenes: "地铁通勤、办公桌补水", evidence: "真实开合动作、杯盖拆洗步骤。" }],
    samples,
    runs,
    settings: { thresholds: { viewsGood: 5000, viewsFair: 1000, ctrGood: 10, ctrFair: 6 },
      rules: { samples: [], decode: [], rewrite: [], publish: [], backfill: [], diagnose: [] } },
  } };
}
