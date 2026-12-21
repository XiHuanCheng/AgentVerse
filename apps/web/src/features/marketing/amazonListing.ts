import type { AmazonListing, AmazonSite } from "./amazonTypes";
import { localizedCopy } from "./data";

export function amazonMoney(site: AmazonSite, amount: number): string {
  if (!Number.isFinite(amount)) return "—";
  const jp = site === "JP";
  const digits = jp ? 0 : 2;
  const value = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  return (amount < 0 ? "−" : "") + (jp ? "¥" : "$") + value;
}

// Editorial notes for the local demo catalog. Market samples explain the pick in
// the UI, but never supply facts, images or promotional claims to the listing.
type Notes = [design: string, placement: string, fit: string, description: string, closeUp: string, scene: string];
const notes: Record<string, { en: Notes; ja: Notes }> = {
  entry: {
    en: [
      "Nested arches frame the center of the mat.",
      "Place it where people pause to wipe their shoes.",
      "Check the door swing and floor clearance before choosing a size.",
      "Keep a spot for wiping shoes right at the entrance. The curved lines frame the textured coir surface.",
      "the coir fibers and arch pattern", "wiping shoes on the mat at the entrance",
    ],
    ja: [
      "丸みのあるアーチ柄が玄関のアクセントになります。",
      "靴を脱ぐ前に靴底をぬぐえる位置に敷いてください。",
      "扉の開く範囲と床とのすき間をお確かめください。",
      "玄関でひと足止めて、靴底の砂を落とすためのマットです。ヤシ繊維の表面にアーチ柄が映えます。",
      "ヤシ繊維とアーチ柄", "玄関で靴底をぬぐう様子",
    ],
  },
  bath: {
    en: [
      "Raised stripes give the surface a ribbed texture.",
      "Set it beside the bath or shower where you step out.",
      "Measure the floor between the tub and the nearest fixture.",
      "Give wet feet a place to land after a shower. The ribbed top absorbs water while the non-slip base helps keep the mat in place.",
      "the ribbed surface and underside", "stepping from the shower onto the mat",
    ],
    ja: [
      "リブ状の表面に沿ってストライプが並びます。",
      "浴室から出てすぐ足を置ける場所に敷けます。",
      "浴室の扉と洗面台の間の床を採寸してください。",
      "お風呂上がりの濡れた足を受け止めるバスマットです。表面は吸水するリブ仕様で、裏面には滑り止めが付いています。",
      "表面のリブと裏面", "浴室からマットに足を置く様子",
    ],
  },
  runner: {
    en: [
      "The checked pattern runs the length of the mat.",
      "Lay it along a kitchen counter or sink.",
      "Check that cabinet doors can open over the mat.",
      "Cover the stretch of floor where you move between washing and preparing food. The long shape follows the counter.",
      "the checks and edge profile", "moving along the counter from sink to prep area",
    ],
    ja: [
      "長いマット全体に格子柄が広がります。",
      "キッチンの流し台や調理台に沿って敷けます。",
      "敷いた状態で収納扉が開くかご確認ください。",
      "洗い物から下ごしらえまで、キッチンで立つ場所を横に長くカバーします。格子柄が足元のアクセントになります。",
      "格子柄と縁の厚み", "流し台から調理台へ移動する様子",
    ],
  },
  rug: {
    en: [
      "A cream color sets off the raised pattern.",
      "Use it to define a seating area in the living room.",
      "Measure from the sofa to the opposite edge of the seating area.",
      "The light color and sculpted texture bring the seating area together. Position the rug under the front of a sofa or in front of a favorite chair.",
      "the sculpted pile in side light", "walking from the rug to the sofa",
    ],
    ja: [
      "クリーム色の生地に凹凸のある柄が浮かびます。",
      "リビングのソファの足元に敷いて使えます。",
      "ソファの前から敷きたい範囲の端まで採寸してください。",
      "明るいクリーム色と立体的な毛並みが、くつろぎの空間をやさしくまとめます。ソファの手前やお気に入りの椅子の前にどうぞ。",
      "横から光を当てた毛並み", "ラグの上を歩いてソファに座る様子",
    ],
  },
  jute: {
    en: [
      "Braided fibers form a circular pattern.",
      "Center the rug under a coffee table or beside a chair.",
      "Compare the diameter with the space around your furniture.",
      "The round outline breaks up straight lines in a living room. Leave part of the woven surface visible around a low table.",
      "the braid and curved edge", "centering a low table on the rug",
    ],
    ja: [
      "ジュートの編み目が円形に広がります。",
      "ローテーブルの下や椅子のそばに敷けます。",
      "家具の周りに取れる幅とラグの直径を比べてください。",
      "直線の多いリビングに丸い形を取り入れられます。ローテーブルの周りに編み目が見えるように敷くと素材感を楽しめます。",
      "編み目と丸い縁", "ラグの中央にローテーブルを置く様子",
    ],
  },
  oak: {
    en: [
      "Vertical fluting gives the base its texture.",
      "Set it beside a sofa or reading chair.",
      "Compare the tabletop diameter with the gap beside your seat.",
      "Bring a book or a cup within reach of your seat. The round top contrasts with the straight grooves on the base.",
      "the tabletop edge and fluting", "putting a book down beside the sofa",
    ],
    ja: [
      "脚部には縦方向の溝が並びます。",
      "ソファや読書用の椅子の横に置けます。",
      "天板の直径と座席の横の空き幅を比べてください。",
      "読みかけの本やカップを手元に置けるサイドテーブルです。丸い天板と脚部の縦のラインが引き立て合います。",
      "天板の縁と脚部の溝", "ソファの横に本を置く様子",
    ],
  },
  night: {
    en: [
      "Slender legs leave open space under the drawer.",
      "Use the top for a bedside lamp or a book.",
      "Leave room in front to open the drawer.",
      "Keep small items in the drawer and tonight’s reading on top. The walnut color pairs with the slim profile of the legs.",
      "the drawer front and slim legs", "putting a book on top and opening the drawer",
    ],
    ja: [
      "細い脚が引き出しの下に空間をつくります。",
      "天板には読書灯や本を置けます。",
      "引き出しを開けるためのスペースを手前に確保してください。",
      "小物は引き出しに、読みかけの本は天板に。ウォールナット色と細い脚がベッドサイドをすっきり見せます。",
      "引き出しの前面と細い脚", "本を置いて引き出しを開ける様子",
    ],
  },
  sofa: {
    en: [
      "The back curves around the seat.",
      "Arrange it as the center of a living room seating area.",
      "Check the delivery route as well as the available floor space.",
      "The rounded back and looped fabric give the sofa a soft outline. Leave space around the curves so the silhouette is visible from the side.",
      "the looped fabric and curved back", "the sofa from the front and then from the side",
    ],
    ja: [
      "背もたれが座面に沿ってカーブしています。",
      "リビングの中心に置いてくつろげます。",
      "設置場所に加え、搬入経路の幅もご確認ください。",
      "丸みのある背もたれとループ状の生地がやわらかな印象をつくります。横から曲線が見えるように配置できます。",
      "ループ状の生地と背もたれの曲線", "正面から側面へと回り込んだ姿",
    ],
  },
  chair: {
    en: [
      "Moss green adds color to a seating area.",
      "Place it near a window to make a reading corner.",
      "Measure the space across the arms and allow room to sit down.",
      "Create a spot to sit with a book. The low seat and curved arms give this chair a compact outline.",
      "the arms and low seat", "sitting down with a book in a reading corner",
    ],
    ja: [
      "モスグリーンの色合いが部屋のアクセントになります。",
      "窓辺に置いて読書スペースをつくれます。",
      "肘掛けを含む幅と腰掛けるための空間をご確認ください。",
      "本を片手にひと息つける場所をつくる椅子です。低めの座面と丸みのある肘掛けが特徴です。",
      "肘掛けと低めの座面", "窓辺で本を手に腰掛ける様子",
    ],
  },
  pillow: {
    en: [
      "A caramel tone highlights the striped surface.",
      "Pair it with a sofa or reading chair.",
      "Compare this size with the seat width or your current cushions.",
      "Layer the warm tone against a light sofa. The ridges catch the light as you turn the cushion.",
      "the ribbed fabric in side light", "turning the cushion on a light sofa",
    ],
    ja: [
      "キャラメル色がストライプの凹凸を引き立てます。",
      "ソファや読書用の椅子に合わせられます。",
      "座面の幅やお手持ちのクッションとサイズを比べてください。",
      "淡い色のソファに温かみのある色を添えます。クッションの向きを変えると畝に当たる光の表情が変わります。",
      "横から光を当てた生地の畝", "ソファの上でクッションの向きを変える様子",
    ],
  },
  vase: {
    en: [
      "The ceramic body has a soft clay color.",
      "Display it on a shelf or table with a single stem.",
      "Allow enough space above the vase for your arrangement.",
      "Use a single branch to echo the fine lines of the vase. The matte surface brings out the narrow grooves.",
      "the fine vertical ridges", "arranging a single stem on a table",
    ],
    ja: [
      "陶器の本体はやわらかな土色です。",
      "棚やテーブルで一枝を飾るのに使えます。",
      "枝を飾れるように花瓶の上に空間を確保してください。",
      "細かな縦のラインに沿わせて一枝を飾れます。マットな表面が細い溝を引き立てます。",
      "細い縦のライン", "テーブルで一枝を生ける様子",
    ],
  },
  throw: {
    en: [
      "Fringe finishes the edges of the throw.",
      "Drape it across a sofa arm or the foot of a bed.",
      "Measure the area you want to cover before choosing a size.",
      "Keep the throw within reach for an evening on the sofa. Fold it with the fringe facing out to show the knit and edge detail.",
      "the knit and fringe", "unfolding the throw across a sofa",
    ],
    ja: [
      "縁にはフリンジが付いています。",
      "ソファの肘掛けやベッドの足元に掛けられます。",
      "覆いたい範囲を採寸してからサイズをお選びください。",
      "ソファで過ごす夜に手元に置いておけるブランケットです。フリンジを外側にしてたたむと編み目と縁がよく見えます。",
      "編み目とフリンジ", "ソファにブランケットを広げる様子",
    ],
  },
};

export function makeAmazonListing(productId: string, spec: string, site: AmazonSite): AmazonListing | undefined {
  const jp = site === "JP";
  const language = jp ? "ja" : "en";
  const name = localizedCopy(productId, language, "title");
  const feature = localizedCopy(productId, language, "points").replace("fibres", "fibers");
  if (!name || !feature || !spec.trim() || !notes[productId]) return;
  const [design, placement, fit, description, closeUp, scene] = notes[productId][language];
  return {
    title: jp ? `${name}　${spec}` : `${name}, ${spec}`,
    bullets: [feature + (jp ? "。" : "."), design, placement,
      jp ? `選択したサイズは ${spec} です。` : `This size measures ${spec}.`, fit],
    description,
    images: jp
      ? `白い背景に商品全体（${spec}）を収める。補足画像で${closeUp}を大きく写す。`
      : `Show the whole product (${spec}) against white. Add a close-up of ${closeUp} in the second image.`,
    video: jp
      ? `${scene}を撮影し、最後に${name}の全体とサイズ（${spec}）を見せる。`
      : `Show ${scene}. End with a full view of the ${name.toLowerCase()} and its size (${spec}).`,
  };
}
