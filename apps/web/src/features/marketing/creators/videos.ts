import type { Creator } from "./campaign";
import type { Item } from "./library";

// A brand reel is paired with a creator's past format. Views belong to the
// historical post, never the sample reel or the not-yet-published campaign.
const catalog = {
  wagon: [
    ["From Trunk to Campsite", "露营搬运", "Camping", "从后备箱切到营地，展示装备如何一次装车。", "Cut from the trunk to camp and show the loaded wagon."],
    ["Saturday on the Sidelines", "比赛日球具", "Game day", "开场摆出整套球具，收尾让观众看到场边布置。", "Lay out the gear and reveal the sideline setup."],
    ["A Picnic for Six", "湖畔野餐", "Picnic", "用餐篮和鲜花做装车前后对比。", "Compare packing and unpacking a lakeside picnic."],
    ["From Nursery to Garden", "庭院园艺", "Gardening", "近拍盆栽装车，再切换到花园卸货。", "Show the potted plants going from nursery to garden."],
    ["Our Beach Day Checklist", "家庭出游", "Beach day", "用沙滩装备清单开场，跟拍推车抵达海边。", "Open on a packing list and reveal the wagon on the boardwalk."],
    ["Three Weekend Loadouts", "多场景对比", "Comparison", "用三次同机位切换对比露营、球赛和野餐装载。", "Match-cut three different weekend loads."],
    ["What Fits in a Wagon?", "容量实测", "Packing demo", "先拍零散行李，再用装好的花盆和球具说明空间。", "Move from loose gear to a packed cart for scale."],
    ["Pack a Day Outside", "周末清单", "Weekend checklist", "从出门清单到目的地，最后给出商品入口。", "Follow a packing list to the destination and end with a product link."],
  ],
  throw: [
    ["A Reading Nook Reset", "阅读角改造", "Reading nook", "对比单椅铺毯前后，用近景展示流苏。", "Restyle an armchair and show the fringe."],
    ["The Finishing Layer", "卧室布置", "Bedroom styling", "俯拍床尾铺毯的过程，用纹理收尾。", "Show a bed refresh from overhead."],
    ["Morning Coffee at the Cabin", "户外晨间", "Cabin morning", "从清晨远景切到披毯喝咖啡。", "Cut from mountain scenery to coffee with a throw."],
    ["After Sunset at the Lake", "日落野餐", "Sunset picnic", "展示从餐篮取出盖毯到披肩的动作。", "Take the blanket from the basket and wrap up."],
    ["Movie Night at Home", "家庭电影夜", "Movie night", "从爆米花切到沙发和毯子，交代使用情境。", "Use a popcorn close-up to introduce a cozy movie night."],
    ["One Throw, Three Corners", "搭配对比", "Comparison", "对比同一条毯子在阅读角、卧室和露台的搭配。", "Compare three ways to style the same throw."],
    ["The Fringe Up Close", "材质细节", "Texture demo", "让镜头从手部动作切到针织纹路和流苏。", "Cut from hands arranging the throw to the knit texture."],
    ["Cozy Weekend Ideas", "周末灵感", "Weekend edit", "用晨间露台、野餐和电影夜串起一天。", "Tell a day with coffee, a picnic and a movie."],
  ],
} as const;

const scenes = {
  wagon: [
    "alex ben chloe ruby liam leo tyler", "jamie marcus mia sam sean", "maya nina ava diego iris nora victor",
    "noah grace owen lily hana theo ana ethan layla", "zoe ella ivan ryan",
  ],
  throw: [
    "grace lily nina iris layla ethan", "hana theo ana owen ryan", "alex leo ben chloe liam tyler sean noah",
    "maya ava ella ivan diego nora victor", "zoe jamie mia marcus ruby sam",
  ],
};
const formats = ["Gear check", "What I pack", "A day in my life", "Behind the scenes", "My weekend routine", "Three ways to do it", "The setup", "My quick checklist"];
const covers = [0, 1, 2, 3, 4, 1, 3, 2];
const related = [[2, 4], [4, 0], [0, 3], [2, 0], [1, 2]];

export function matches(row: Creator, item: Item) {
  const scene = scenes[item].findIndex(ids => ids.split(" ").includes(row.id));
  const seed = Array.from(row.id).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return catalog[item].map(([title, zh, en, why, whyEn], index) => {
    const affinity = index === scene ? 95 : related[scene]?.includes(index) ? 78 : index >= 5 ? 82 : 64;
    const score = Math.min(99, Math.round(affinity * .72 + row.fit * .24 + (seed + index * 3) % 7));
    const views = 100 * Math.round(row.followers * (.22 + ((seed + index * 23) % 28) / 100) / 100);
    return {
      title, zh, en, why, whyEn, score, views, cover: covers[index],
      previous: index === scene ? row.video : row.topicEn + " · " + formats[index],
      src: "/marketing/creators/" + item + "-" + index + ".mp4",
    };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
}
