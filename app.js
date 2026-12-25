"use strict";
/* =========================================================
   つきしるべ — 月と星座の案内アプリ（VS Code用コード版）
   フレームワークなし。天文計算は簡易式（Meeus の低精度式を
   基にした近似）で、方位・高度はおおよそ1°以内の目安です。
   ========================================================= */

/* ---------- 天文計算（純粋関数・Nodeでも検算可能） ---------- */
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const SYNODIC = 29.53058867; // 朔望月（日）
const OBLIQUITY = 23.4397 * RAD; // 黄道傾斜角

function norm360(deg) { return ((deg % 360) + 360) % 360; }
function norm180(deg) { return ((deg + 540) % 360) - 180; }
function toJulian(date) { return date.getTime() / 86400000 + 2440587.5; }
function daysSinceJ2000(date) { return toJulian(date) - 2451545.0; }

/* 太陽の赤経・赤緯・黄経（低精度式） */
function sunCoords(date) {
  const d = daysSinceJ2000(date);
  const M = norm360(357.5291 + 0.98560028 * d) * RAD; // 平均近点角
  const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
  const lambda = M + C + (102.9372 + 180) * RAD; // 黄経
  return {
    ra: Math.atan2(Math.sin(lambda) * Math.cos(OBLIQUITY), Math.cos(lambda)),
    dec: Math.asin(Math.sin(lambda) * Math.sin(OBLIQUITY)),
    eclipticLon: norm360(lambda * DEG),
    distanceKm: 149598000
  };
}

/* 月の赤経・赤緯・黄経・距離（低精度式） */
function moonCoords(date) {
  const d = daysSinceJ2000(date);
  const L = norm360(218.316 + 13.176396 * d) * RAD;  // 平均黄経
  const M = norm360(134.963 + 13.064993 * d) * RAD;  // 平均近点角
  const F = norm360(93.272 + 13.229350 * d) * RAD;   // 緯度引数
  const D = norm360(297.850 + 12.190749 * d) * RAD;   // 平均離角
  const Ms = norm360(357.529 + 0.98560028 * d) * RAD; // 太陽の平均近点角
  // 黄経（主要項＋大きな補正項。満月時刻が1時間程度の誤差に収まる）
  const lon = L + (6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) +
    0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * M) -
    0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F)) * RAD;
  const lat = 5.128 * RAD * Math.sin(F);              // 黄緯
  // 地球中心からの距離（主要項＋補正項。スーパー／マイクロ判定の目安に使う）
  const distanceKm = 385000.56 - 20905.355 * Math.cos(M) -
    3699.111 * Math.cos(2 * D - M) - 2955.968 * Math.cos(2 * D) -
    569.925 * Math.cos(2 * M) + 246.158 * Math.cos(2 * D - 2 * M) -
    152.138 * Math.cos(2 * D + M) - 170.733 * Math.cos(D) +
    204.586 * Math.cos(M - 2 * D);
  return {
    ra: Math.atan2(
      Math.sin(lon) * Math.cos(OBLIQUITY) - Math.tan(lat) * Math.sin(OBLIQUITY),
      Math.cos(lon)
    ),
    dec: Math.asin(
      Math.sin(lat) * Math.cos(OBLIQUITY) +
      Math.cos(lat) * Math.sin(OBLIQUITY) * Math.sin(lon)
    ),
    eclipticLon: norm360(lon * DEG),
    distanceKm: distanceKm
  };
}

/* グリニッジ平均恒星時（度） */
function gmstDeg(date) {
  const d = daysSinceJ2000(date);
  return norm360(280.46061837 + 360.98564736629 * d);
}

/* 赤経(rad)・赤緯(rad) → 方位角(度, 真北=0)・高度(度) */
function equatorialToHorizontal(raRad, decRad, date, latDeg, lonDeg) {
  const lst = norm360(gmstDeg(date) + lonDeg) * RAD; // 地方恒星時
  const H = lst - raRad; // 時角
  const phi = latDeg * RAD;
  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(decRad) + Math.cos(phi) * Math.cos(decRad) * Math.cos(H)
  );
  let azimuth = Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(decRad) * Math.cos(phi)
  ) * DEG + 180; // 南基準→北基準へ
  return { azimuth: norm360(azimuth), altitude: altitude * DEG };
}

/* 月の位相: 黄経差（離角）・月齢・輝面比 */
function moonPhase(date) {
  const sun = sunCoords(date);
  const moon = moonCoords(date);
  const elongation = norm360(moon.eclipticLon - sun.eclipticLon); // 0=朔 90=上弦 180=望 270=下弦
  // 輝面比は太陽-月-地球の幾何から
  const phi = Math.acos(
    Math.sin(sun.dec) * Math.sin(moon.dec) +
    Math.cos(sun.dec) * Math.cos(moon.dec) * Math.cos(sun.ra - moon.ra)
  );
  const inc = Math.atan2(
    sun.distanceKm * Math.sin(phi),
    moon.distanceKm - sun.distanceKm * Math.cos(phi)
  );
  const illumination = (1 + Math.cos(inc)) / 2;
  return {
    elongation: elongation,
    age: elongation / 360 * SYNODIC,
    illumination: illumination,
    waxing: elongation < 180,
    distanceKm: moon.distanceKm
  };
}

function moonPosition(date, latDeg, lonDeg) {
  const moon = moonCoords(date);
  const horiz = equatorialToHorizontal(moon.ra, moon.dec, date, latDeg, lonDeg);
  const phase = moonPhase(date);
  return {
    azimuth: horiz.azimuth,
    altitude: horiz.altitude,
    age: phase.age,
    illumination: phase.illumination,
    elongation: phase.elongation,
    waxing: phase.waxing,
    distanceKm: moon.distanceKm
  };
}

function starPosition(raHours, decDeg, date, latDeg, lonDeg) {
  return equatorialToHorizontal(raHours * 15 * RAD, decDeg * RAD, date, latDeg, lonDeg);
}

/* 高度がしきい値を横切る時刻を二分法で精密化 */
function refineCrossing(altFn, t0, t1, threshold) {
  let a = t0, b = t1;
  const fa = altFn(new Date(a)) - threshold;
  for (let i = 0; i < 40; i++) {
    const mid = (a + b) / 2;
    const fm = altFn(new Date(mid)) - threshold;
    if ((fa < 0 && fm < 0) || (fa >= 0 && fm >= 0)) a = mid; else b = mid;
  }
  return new Date((a + b) / 2);
}

/* 指定日の月の出・入り（その日の0時〜24時、端末のタイムゾーン） */
function moonRiseSet(date, latDeg, lonDeg) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0);
  const threshold = 0.125; // 月の中心高度の目安（視半径・大気差・視差の相殺）
  const altFn = (d) => moonPosition(d, latDeg, lonDeg).altitude;
  let rise = null, set = null;
  let prevT = start.getTime();
  let prevAlt = altFn(start) - threshold;
  for (let min = 10; min <= 24 * 60; min += 10) {
    const t = start.getTime() + min * 60000;
    const alt = altFn(new Date(t)) - threshold;
    if (prevAlt < 0 && alt >= 0 && !rise) rise = refineCrossing(altFn, prevT, t, threshold);
    if (prevAlt >= 0 && alt < 0 && !set) set = refineCrossing(altFn, prevT, t, threshold);
    prevT = t; prevAlt = alt;
  }
  return { rise: rise, set: set };
}

/* 次に高度0°を上向きに横切る時刻（地平線下の目標用、24時間先まで） */
function nextRise(altFn, fromDate) {
  const threshold = 0;
  let prevT = fromDate.getTime();
  let prevAlt = altFn(fromDate) - threshold;
  for (let min = 10; min <= 24 * 60; min += 10) {
    const t = fromDate.getTime() + min * 60000;
    const alt = altFn(new Date(t)) - threshold;
    if (prevAlt < 0 && alt >= 0) return refineCrossing(altFn, prevT, t, threshold);
    prevT = t; prevAlt = alt;
  }
  return null;
}

/* 離角が目標値（0/90/180/270）を横切る次の時刻 */
function nextPhaseMoment(fromDate, targetElongation) {
  const stepMs = 6 * 3600000;
  const diff = (d) => norm180(moonPhase(d).elongation - targetElongation);
  let prevT = fromDate.getTime();
  let prevDiff = diff(fromDate);
  for (let i = 1; i <= 40 * 4; i++) { // 40日先まで
    const t = fromDate.getTime() + i * stepMs;
    const curDiff = diff(new Date(t));
    if (prevDiff < 0 && curDiff >= 0 && curDiff - prevDiff < 90) {
      let a = prevT, b = t;
      for (let j = 0; j < 40; j++) {
        const mid = (a + b) / 2;
        if (diff(new Date(mid)) < 0) a = mid; else b = mid;
      }
      return new Date((a + b) / 2);
    }
    prevT = t; prevDiff = curDiff;
  }
  return null;
}

/* 指定月（year, month0）の中の朔・上弦・望・下弦 */
function quartersInMonth(year, month0) {
  const defs = [
    { key: "new", name: "朔（新月）", short: "朔", elongation: 0 },
    { key: "first", name: "上弦", short: "上弦", elongation: 90 },
    { key: "full", name: "望（満月）", short: "望", elongation: 180 },
    { key: "last", name: "下弦", short: "下弦", elongation: 270 }
  ];
  const monthStart = new Date(year, month0, 1, 0, 0, 0);
  const monthEnd = new Date(year, month0 + 1, 1, 0, 0, 0);
  const results = [];
  defs.forEach((def) => {
    let cursor = new Date(monthStart.getTime() - 2 * 86400000);
    for (let guard = 0; guard < 3; guard++) {
      const moment = nextPhaseMoment(cursor, def.elongation);
      if (!moment || moment >= monthEnd) break;
      if (moment >= monthStart) {
        results.push({ key: def.key, name: def.name, short: def.short, date: moment });
      }
      cursor = new Date(moment.getTime() + 86400000);
    }
  });
  return results.sort((a, b) => a.date - b.date);
}

const DIRECTIONS16 = ["北","北北東","北東","東北東","東","東南東","南東","南南東",
  "南","南南西","南西","西南西","西","西北西","北西","北北西"];
function directionName(azimuth) {
  return DIRECTIONS16[Math.round(norm360(azimuth) / 22.5) % 16];
}

function moonPhaseName(age, illumination) {
  if (illumination > 0.985) return "満月";
  if (illumination < 0.02) return "新月";
  if (age < 1.5) return "新月ごろ";
  if (age < 6) return "三日月";
  if (age < 8.5) return "上弦の月";
  if (age < 13.5) return "満ちていく月";
  if (age < 16.5) return "満月ごろ";
  if (age < 21) return "欠けていく月";
  if (age < 23.5) return "下弦の月";
  return "明け方の細い月";
}

/* ---------- 星座データ（15種・代表星の赤経/赤緯） ---------- */
/* ra: 赤経（時）, dec: 赤緯（度）, stars: 星図の相対座標 [x(0-100), y(0-70), 大きさ] */
const CONSTELLATIONS = [
  { id:"orion", name:"オリオン座", latin:"Orion", season:"冬（12〜2月）",
    ra:5.919, dec:7.407, repStar:"ベテルギウス",
    mainStars:"ベテルギウス（赤い1等星）、リゲル（青白い1等星）、三つ星（アルニタク・アルニラム・ミンタカ）",
    find:"冬の南の空で、横に並ぶ三つ星を探してください。その上下に赤いベテルギウスと青白いリゲルがあり、砂時計のような形に見えます。",
    myth:"ギリシャ神話の狩人オリオン。海の神ポセイドンの息子で、力自慢が過ぎて女神アルテミスや大地の女神ガイアの怒りを買い、サソリに刺されて命を落としたと伝えられます。そのため、さそり座が東から昇るとオリオン座は西へ沈む、という空の配置になっています。",
    stars:[[32,14,4],[68,17,3],[43,36,3],[50,38,3],[57,40,3],[40,62,2.5],[64,60,4]],
    lines:[[0,2],[1,4],[2,3],[3,4],[2,5],[4,6],[0,1]] },
  { id:"cassiopeia", name:"カシオペヤ座", latin:"Cassiopeia", season:"秋〜冬（一年中見える）",
    ra:0.675, dec:56.537, repStar:"シェダル",
    mainStars:"シェダル、カフ、ツィー、ルクバー、セギン（W字の5星）",
    find:"北の空でW字（季節によってはM字）に並ぶ5つの星を探してください。北極星をはさんで北斗七星の反対側にあります。",
    myth:"エチオピアの王妃カシオペヤ。娘アンドロメダの美しさを自慢しすぎて海の神ポセイドンの怒りを買い、椅子に座ったまま天を回り続ける罰を受けたとされます。Wの形はその椅子の背もたれとも言われます。",
    stars:[[8,22,3],[30,46,3.5],[50,26,3],[70,50,3],[92,24,2.5]],
    lines:[[0,1],[1,2],[2,3],[3,4]] },
  { id:"ursa-major", name:"おおぐま座", latin:"Ursa Major", season:"春（3〜5月）",
    ra:11.062, dec:61.751, repStar:"ドゥーベ",
    mainStars:"ドゥーベ、メラク、フェクダ、メグレズ、アリオト、ミザール、アルカイド（北斗七星）",
    find:"北の空でひしゃくの形の北斗七星を探してください。ひしゃくの先の2星（ドゥーベとメラク）を結んで5倍のばすと北極星に届きます。",
    myth:"大神ゼウスに愛された妖精カリストが、女神ヘラの嫉妬で熊に変えられた姿とされます。息子アルカス（うしかい座のモデルとも）も後に空へ上げられ、親子で北の空を回り続けています。",
    stars:[[18,20,3.5],[20,42,3],[40,44,2.5],[42,26,2],[58,24,3],[74,18,3],[90,10,3]],
    lines:[[0,1],[1,2],[2,3],[3,0],[3,4],[4,5],[5,6]] },
  { id:"ursa-minor", name:"こぐま座", latin:"Ursa Minor", season:"一年中（北の空）",
    ra:2.530, dec:89.264, repStar:"ポラリス（北極星）",
    mainStars:"ポラリス（北極星）、コカブ、フェルカド",
    find:"北斗七星の先の2星を5倍のばした先にある、ほぼ真北で動かない星が北極星です。そこから小さなひしゃくの形に星が連なります。",
    myth:"カリストの息子アルカスとも、ゼウスを育てた妖精とも言われます。北極星は地球の自転軸のほぼ真上にあり、昔の船乗りや旅人が方角を知るための大切な目印でした。",
    stars:[[14,12,3.5],[30,24,2],[46,32,2],[60,34,2],[72,46,2.5],[88,44,3],[86,60,2.5]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,4]] },
  { id:"cygnus", name:"はくちょう座", latin:"Cygnus", season:"夏〜秋（7〜10月）",
    ra:20.690, dec:45.280, repStar:"デネブ",
    mainStars:"デネブ（1等星）、サドル、アルビレオ（くちばしの二重星）",
    find:"夏の大三角のひとつデネブから、天の川に沿って十字の形を探してください。長い首の先のアルビレオは望遠鏡で金色と青色に分かれる美しい二重星です。",
    myth:"大神ゼウスが白鳥に姿を変えた姿とされます。十字の形から「北十字」とも呼ばれ、天の川を渡る白鳥の姿に見立てられてきました。",
    stars:[[50,8,4],[50,28,3],[50,46,2.5],[50,64,3],[22,34,2.5],[78,32,2.5]],
    lines:[[0,1],[1,2],[2,3],[4,1],[1,5]] },
  { id:"lyra", name:"こと座", latin:"Lyra", season:"夏（6〜9月）",
    ra:18.616, dec:38.784, repStar:"ベガ（織姫星）",
    mainStars:"ベガ（0等星・織姫星）、シェリアク、スラファト",
    find:"夏の夜、頭の真上近くで青白く輝くベガを探してください。その下に小さな平行四辺形が続くのがこと座です。",
    myth:"音楽家オルフェウスの竪琴が星座になったとされます。日本ではベガは織姫星で、天の川をはさんで彦星（わし座のアルタイル）と年に一度会う七夕の物語で知られています。",
    stars:[[38,14,4.5],[56,30,2.5],[72,38,2.5],[62,56,2.5],[46,48,2.5]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,1]] },
  { id:"aquila", name:"わし座", latin:"Aquila", season:"夏（7〜9月）",
    ra:19.846, dec:8.868, repStar:"アルタイル（彦星）",
    mainStars:"アルタイル（1等星・彦星）、タラゼド、アルシャイン",
    find:"天の川の南側で、両脇に小さな星を従えた明るいアルタイルを探してください。ベガ、デネブと結ぶと夏の大三角になります。",
    myth:"大神ゼウスの使いの鷲で、少年ガニメデを天へ運んだとされます。日本ではアルタイルは彦星で、七夕の夜に織姫と会う物語の主役です。",
    stars:[[50,22,4],[36,14,2.5],[64,16,2.5],[50,42,2],[38,58,2],[64,56,2]],
    lines:[[1,0],[0,2],[0,3],[3,4],[3,5]] },
  { id:"scorpius", name:"さそり座", latin:"Scorpius", season:"夏（6〜8月）",
    ra:16.490, dec:-26.432, repStar:"アンタレス",
    mainStars:"アンタレス（赤い1等星）、シャウラ、サルガス",
    find:"夏の南の低い空で、赤く光るアンタレスを探してください。そこからS字に星が連なり、最後に毒針のように跳ね上がる尾が見えます。",
    myth:"狩人オリオンを刺し殺したサソリが星座になったとされます。アンタレスは「火星（アーレス）に対抗するもの」という意味で、赤い色が火星と競うほど目立つことから名付けられました。",
    stars:[[16,16,2.5],[24,26,2.5],[34,34,4],[46,44,2.5],[58,52,2.5],[70,54,2.5],[80,46,2.5],[86,34,3],[78,24,2.5]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8]] },
  { id:"taurus", name:"おうし座", latin:"Taurus", season:"冬（12〜2月）",
    ra:4.599, dec:16.509, repStar:"アルデバラン",
    mainStars:"アルデバラン（橙色の1等星）、ヒアデス星団、プレアデス星団（すばる）",
    find:"オリオン座の三つ星を右上へ延ばすと、橙色のアルデバランに着きます。V字の星の並びが牛の顔で、さらに右上には小さな星の集まり「すばる」があります。",
    myth:"大神ゼウスが白い牡牛に変身して王女エウロパを背に乗せ、海を渡った姿とされます。アルデバランは牡牛の燃えるような目にあたります。",
    stars:[[16,18,2.5],[30,34,2.5],[46,44,4],[60,36,2.5],[74,24,2.5],[84,10,2],[8,52,2],[90,44,2]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,5],[1,6],[3,7]] },
  { id:"gemini", name:"ふたご座", latin:"Gemini", season:"冬〜春（1〜3月）",
    ra:7.755, dec:28.026, repStar:"ポルックス",
    mainStars:"ポルックス（1等星）、カストル（2等星）",
    find:"オリオン座の左上、並んで光る2つの星が双子の頭です。そこから2列の星の並びが足元へ伸びていきます。",
    myth:"双子の兄弟カストルとポルックス。兄カストルが命を落としたとき、弟ポルックスは自分の不死の命を分け合うことを願い、2人は交互に天と冥界で暮らすことになったと伝えられます。",
    stars:[[36,14,3],[58,12,4],[34,32,2],[56,30,2.5],[30,50,2],[52,48,2],[26,64,2],[48,62,2]],
    lines:[[0,2],[2,4],[4,6],[1,3],[3,5],[5,7],[0,1]] },
  { id:"leo", name:"しし座", latin:"Leo", season:"春（3〜5月）",
    ra:10.139, dec:11.967, repStar:"レグルス",
    mainStars:"レグルス（1等星）、デネボラ、アルギエバ",
    find:"春の南の空で、はてなマークを裏返したような星の並び（獅子の頭とたてがみ）を探してください。その下の明るい星がレグルス、右側の三角形が獅子の腰から尾です。",
    myth:"英雄ヘラクレスが最初に退治した、どんな武器も通さないネメアの獅子が星座になったとされます。レグルスは「小さな王」という意味の名です。",
    stars:[[24,52,3.5],[30,36,2.5],[38,24,2.5],[50,16,2.5],[62,22,2.5],[70,38,2],[84,30,2.5],[78,52,2.5]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,5]] },
  { id:"virgo", name:"おとめ座", latin:"Virgo", season:"春（4〜6月）",
    ra:13.420, dec:-11.161, repStar:"スピカ",
    mainStars:"スピカ（1等星）、ポリマ、ヴィンデミアトリクス",
    find:"北斗七星の柄のカーブを延ばしてうしかい座のアルクトゥルスへ、さらに延ばすと青白いスピカに着きます。「春の大曲線」と呼ばれる探し方です。",
    myth:"正義の女神アストライア、または豊穣の女神デメテルとされます。スピカは「麦の穂」という意味で、女神が手に持つ麦の穂にあたります。",
    stars:[[20,16,2.5],[36,28,2],[50,40,2.5],[64,30,2],[78,18,2],[58,58,4]],
    lines:[[0,1],[1,2],[2,3],[3,4],[2,5]] },
  { id:"bootes", name:"うしかい座", latin:"Bootes", season:"春〜夏（4〜7月）",
    ra:14.261, dec:19.182, repStar:"アルクトゥルス",
    mainStars:"アルクトゥルス（橙色の0等星）、ムフリド、イザール",
    find:"北斗七星の柄のカーブをそのまま延ばすと、橙色に輝くアルクトゥルスに着きます。そこから凧のような形に星が広がります。",
    myth:"牛飼いの姿で、北斗七星（おおぐま座）を見張りながら北の空を回るとされます。アルクトゥルスは「熊の番人」という意味の名です。",
    stars:[[50,62,4.5],[34,44,2.5],[38,24,2.5],[54,12,2.5],[68,26,2.5],[64,46,2]],
    lines:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0]] },
  { id:"pegasus", name:"ペガスス座", latin:"Pegasus", season:"秋（9〜11月）",
    ra:23.079, dec:15.205, repStar:"マルカブ",
    mainStars:"マルカブ、シェアト、アルゲニブ、アルフェラッツ（秋の四辺形）",
    find:"秋の夜空で大きな四角形「秋の四辺形」を探してください。それが翼のある馬ペガススの胴体です。四角形の左上の角はアンドロメダ座と共有しています。",
    myth:"英雄ペルセウスが退治した怪物メドゥーサの血から生まれた翼のある馬。後に英雄ベレロフォンを乗せて活躍し、天へ上げられて星座になったとされます。",
    stars:[[26,18,3],[74,16,3],[76,54,3],[28,56,3.5],[14,66,2],[44,66,2]],
    lines:[[0,1],[1,2],[2,3],[3,0],[3,4],[3,5]] },
  { id:"andromeda", name:"アンドロメダ座", latin:"Andromeda", season:"秋〜冬（10〜12月）",
    ra:0.139, dec:29.091, repStar:"アルフェラッツ",
    mainStars:"アルフェラッツ、ミラク、アルマク、アンドロメダ銀河（M31）",
    find:"秋の四辺形の左上の角（アルフェラッツ）から、星が2列に連なって伸びていくのがアンドロメダ座です。ミラクの上には、肉眼でもぼんやり見えるアンドロメダ銀河があります。",
    myth:"母カシオペヤの自慢のせいで海の怪物の生贄にされそうになった王女アンドロメダ。英雄ペルセウスに救われ、後にその妻となりました。アンドロメダ銀河は約250万光年先にある、私たちの銀河のお隣です。",
    stars:[[12,52,3.5],[34,42,2.5],[56,32,3],[78,22,2.5],[40,56,2],[62,48,2]],
    lines:[[0,1],[1,2],[2,3],[1,4],[2,5]] }
];

/* ---------- 流星群データ（8種・極大日は毎年の目安） ---------- */
/* peakMonth/peakDay: 極大の目安日, radiantRaDeg/radiantDecDeg: 放射点の赤経・赤緯（度）
   zhr: 理想条件での1時間あたりの出現数の目安（実際はこれより少ない） */
const METEOR_SHOWERS = [
  { id:"quadrantids", name:"しぶんぎ座流星群", peakMonth:1, peakDay:4,
    period:"12月28日〜1月12日", radiantRaDeg:230, radiantDecDeg:49, zhr:80,
    parent:"小惑星2003 EH1", velocityKms:41, bestTime:"極大日の未明〜明け方",
    desc:"ペルセウス座・ふたご座と並ぶ三大流星群のひとつ。ただし極大の山がとても鋭く、数時間のうちに数が大きく変わるため、極大の夜を外すとぐっと少なくなります。放射点はうしかい座の北のあたり（昔の「しぶんぎ座」の場所）で、未明に北東の空から高く昇ってきます。冬の明け方は寒さが厳しいので、防寒をしっかりして臨みましょう。",
    tips:"極大日の未明が勝負です。放射点が昇る明け方ほど数が増えます。放射点ばかり見つめず、空全体を広く見渡すと長い流星も見つけやすくなります。" },
  { id:"lyrids", name:"こと座流星群", peakMonth:4, peakDay:23,
    period:"4月14日〜4月30日", radiantRaDeg:271, radiantDecDeg:34, zhr:18,
    parent:"サッチャー彗星", velocityKms:49, bestTime:"極大日の深夜〜明け方",
    desc:"こと座のベガの近くに放射点がある、春の流星群です。数は多くありませんが、明るい流星や、しばらく光の跡が残る「痕（こん）」が見られることがあります。深夜を過ぎると放射点が高く昇り、見やすくなります。",
    tips:"ベガが東の空から高く昇る深夜以降がおすすめです。春でも夜は冷えるので、上着を用意して寝転がって空全体を見渡しましょう。" },
  { id:"eta-aquariids", name:"みずがめ座η流星群", peakMonth:5, peakDay:6,
    period:"4月19日〜5月28日", radiantRaDeg:338, radiantDecDeg:-1, zhr:50,
    parent:"ハレー彗星", velocityKms:66, bestTime:"極大日の明け方、東の空",
    desc:"ハレー彗星が残した塵の粒が源の流星群で、秋のオリオン座流星群と兄弟の関係にあります。放射点が明け方の東の低い空にあるため、日本では薄明が始まる前の短い時間が観察のチャンスです。速度が速く、長い尾を引く流星が見られます。",
    tips:"明け方の東の空が開けた場所を選び、薄明が始まる前に観察を始めましょう。放射点が低いぶん、東の地平線近くを横切る長い流星に注目です。" },
  { id:"perseids", name:"ペルセウス座流星群", peakMonth:8, peakDay:13,
    period:"7月17日〜8月24日", radiantRaDeg:48, radiantDecDeg:58, zhr:100,
    parent:"スイフト・タットル彗星", velocityKms:59, bestTime:"極大日の深夜〜明け方（夕方から流れ始めます）",
    desc:"三大流星群のひとつで、夏休みの時期と重なるため最も親しまれている流星群です。明るく速い流星が多く、痕を残すものも見られます。放射点はペルセウス座のあたりで、夜が更けるほど北東から高く昇り、明け方に最も数が増えます。",
    tips:"夕方から流れ始めますが、本番は深夜〜明け方です。街明かりを避けて寝転がり、空全体を眺めましょう。虫よけと飲み物も忘れずに。" },
  { id:"orionids", name:"オリオン座流星群", peakMonth:10, peakDay:22,
    period:"10月2日〜11月7日", radiantRaDeg:95, radiantDecDeg:16, zhr:20,
    parent:"ハレー彗星", velocityKms:66, bestTime:"極大日の深夜〜明け方",
    desc:"みずがめ座η流星群と同じくハレー彗星が母天体の流星群です。放射点はオリオン座のこん棒のあたり。速度が速く、明るい流星や痕が見られることがあります。秋の澄んだ空で、冬の星座たちと一緒に楽しめます。",
    tips:"オリオン座が高く昇る深夜以降がおすすめです。放射点の周りだけでなく、空の広い範囲を見渡すと長い流星を捉えやすくなります。" },
  { id:"leonids", name:"しし座流星群", peakMonth:11, peakDay:18,
    period:"11月6日〜11月30日", radiantRaDeg:152, radiantDecDeg:22, zhr:15,
    parent:"テンペル・タットル彗星", velocityKms:71, bestTime:"極大日の深夜〜明け方",
    desc:"しし座の頭のあたりに放射点がある流星群で、速度は流星群の中でも最速クラスです。普段は控えめな数ですが、母天体の回帰に合わせて大出現（流星雨）を見せた歴史があり、2001年には日本でも大出現が観測されました。",
    tips:"しし座が東から昇る深夜以降に観察しましょう。速く鋭い光の筋が特徴です。寒さ対策をして、目を暗さに慣らしてから眺めるのがコツです。" },
  { id:"geminids", name:"ふたご座流星群", peakMonth:12, peakDay:14,
    period:"12月4日〜12月20日", radiantRaDeg:112, radiantDecDeg:33, zhr:150,
    parent:"小惑星ファエトン", velocityKms:35, bestTime:"極大日の夕方から一晩中",
    desc:"三大流星群のひとつで、年間でも最も安定して多くの流星が見られる流星群です。母天体は彗星ではなく小惑星ファエトンという珍しいタイプ。放射点のふたご座は夕方から昇っているため、宵のうちから観察でき、速度がゆっくりで明るい流星が多いのも魅力です。",
    tips:"夕方から見られるので、早い時間でも楽しめます。真冬の夜は冷え込むので、防寒具と温かい飲み物を用意して、寝転がって空全体を見渡しましょう。" },
  { id:"ursids", name:"こぐま座流星群", peakMonth:12, peakDay:22,
    period:"12月17日〜12月26日", radiantRaDeg:217, radiantDecDeg:76, zhr:10,
    parent:"タットル彗星", velocityKms:33, bestTime:"極大日の夕方〜深夜、北の空",
    desc:"こぐま座のコカブの近く、北の空に放射点がある小さな流星群です。放射点は北極星に近いため一晩中沈まず、夕方から北の空を眺めれば観察できます。数は少なめですが、冬至のころの静かな夜空でゆっくり流れる流星を楽しめます。",
    tips:"北の空が開けた場所で、北極星のまわりを中心に広く見渡しましょう。数が少ないので、15分以上じっくり眺めるのがコツです。" }
];

/* 二十四節気のうち季節の節目（目安日。年により1日ほど前後します） */
const SEASON_EVENTS = [
  { id:"spring-equinox", name:"春分", month:3, day:20, icon:"❀",
    desc:"昼と夜の長さがほぼ等しくなる日です。太陽は真東から昇って真西に沈みます。これから日が長くなり、春の星座（しし座・おとめ座など）が宵の空の主役になります。" },
  { id:"summer-solstice", name:"夏至", month:6, day:21, icon:"☀",
    desc:"一年で昼が最も長い日です。日本では梅雨の時期と重なることが多く、星空が見られる夜は貴重です。宵には夏の大三角が東の空から昇ってきます。" },
  { id:"autumn-equinox", name:"秋分", month:9, day:23, icon:"🍂",
    desc:"昼と夜の長さがほぼ等しくなる日です。空気が澄んで星が見やすくなり、秋の四辺形（ペガスス座）やアンドロメダ銀河が宵の空に昇ってきます。" },
  { id:"winter-solstice", name:"冬至", month:12, day:22, icon:"❄",
    desc:"一年で昼が最も短く、夜が最も長い日です。星空を楽しめる時間が長く、オリオン座をはじめ冬の明るい星座たちが宵から見られます。" }
];

/* 日付の0時（端末のタイムゾーン） */
function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
/* 毎年同じ月日の、次回発生日（今日がその日なら今日） */
function nextAnnualDate(month, day, fromDate) {
  const from = fromDate || new Date();
  let candidate = new Date(from.getFullYear(), month - 1, day);
  if (candidate < startOfDay(from)) {
    candidate = new Date(from.getFullYear() + 1, month - 1, day);
  }
  return candidate;
}
/* 日付までの日数（カレンダー日数。今日なら0、明日なら1） */
function daysUntilDate(targetDate, fromDate) {
  const from = fromDate || new Date();
  return Math.round((startOfDay(targetDate) - startOfDay(from)) / 86400000);
}
/* 極大夜の月の条件: その日の22時ごろの輝面比で判定 */
function moonConditionFor(date) {
  const night = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 22, 0, 0);
  const illumination = moonPhase(night).illumination;
  let label, cls;
  if (illumination <= 0.35) { label = "好条件"; cls = "is-good"; }
  else if (illumination <= 0.7) { label = "普通"; cls = "is-low"; }
  else { label = "月明かり注意"; cls = "is-moonlight"; }
  return { illumination: illumination, label: label, cls: cls };
}
/* 流星群の次回極大（日付・あと何日・月の条件） */
function nextShowerPeak(shower, fromDate) {
  const from = fromDate || new Date();
  const date = nextAnnualDate(shower.peakMonth, shower.peakDay, from);
  return {
    date: date,
    days: daysUntilDate(date, from),
    moon: moonConditionFor(date)
  };
}
/* 流星群・満月新月・季節の節目・日食月食情報を日付順に混ぜた一覧 */
function upcomingEvents(fromDate) {
  const from = fromDate || new Date();
  const events = [];

  METEOR_SHOWERS.forEach((shower) => {
    const peak = nextShowerPeak(shower, from);
    events.push({
      key: "shower-" + shower.id, type: "shower", icon: "☄",
      name: shower.name, date: peak.date, days: peak.days,
      shower: shower, moon: peak.moon
    });
  });

  const full = nextPhaseMoment(from, 180);
  if (full) {
    const info = fullMoonInfo(full);
    events.push({
      key: "full-moon", type: "moon", icon: "🌕",
      name: "満月「" + info.name + "」",
      date: full, days: daysUntilDate(full, from),
      desc: info.origin + " 月が太陽と反対側に来て、丸く輝く夜です。月明かりで星は見えにくくなりますが、月の模様や、月明かりに照らされた風景を楽しむのにぴったりです。カメラ画面の矢印で月の方角を探してみましょう。詳しくは下の「特別な月」をご覧ください。"
    });
  }
  const newMoon = nextPhaseMoment(from, 0);
  if (newMoon) {
    events.push({
      key: "new-moon", type: "moon", icon: "🌑", name: "新月",
      date: newMoon, days: daysUntilDate(newMoon, from),
      desc: "月が太陽と同じ方向にあり、月明かりのない夜です。暗い星や天の川、流星群の観察に最も向いた時期で、新月の前後数日が星空観察のチャンスです。"
    });
  }

  SEASON_EVENTS.forEach((season) => {
    const date = nextAnnualDate(season.month, season.day, from);
    events.push({
      key: "season-" + season.id, type: "season", icon: season.icon,
      name: season.name, date: date, days: daysUntilDate(date, from),
      desc: season.desc + "（日付は目安で、年により1日ほど前後します）"
    });
  });

  events.push({
    key: "eclipse-info", type: "eclipse", icon: "◐",
    name: "日食・月食のお知らせ",
    date: new Date(2028, 6, 7), days: daysUntilDate(new Date(2028, 6, 7), from),
    desc: "2027年は日本で欠けて見える日食・月食はありません。次に日本で見られるのは2028年7月7日の部分月食で、その次は2030年6月1日に金環日食が日本で見られます。なお、日食の観察では太陽を直接見たり、普通のサングラスで見たりしてはいけません。専用の日食グラスを使うか、ピンホールなどで投影して観察してください。"
  });

  return events.sort((a, b) => a.date - b.date);
}


/* ---------- 特別な月（満月の呼び名と特別判定） ---------- */
/* 満月の呼び名は北米の先住民などに由来する伝統的な名前で、月の色が
   変わるわけではありません（ピンクムーンも月がピンクになるのではありません）。
   名前は満月が属する月（日本時間）で決め、日付は天文計算で求めます。 */
const FULL_MOON_NAMES = [
  { name: "ウルフムーン", english: "Wolf Moon",
    origin: "冬の寒さの中、狼の遠吠えがよく聞こえた季節の満月です。",
    highlight: "空気が澄んで月がくっきり見える季節。昇ってきたばかりの大きな月を眺めるのがおすすめです。" },
  { name: "スノームーン", english: "Snow Moon",
    origin: "雪が多く降る季節の満月です。",
    highlight: "雪景色に月明かりが反射すると、夜でも明るく幻想的な風景になります。" },
  { name: "ワームムーン", english: "Worm Moon",
    origin: "暖かくなり、土の中の虫が動き出す頃の満月です。",
    highlight: "春の訪れを告げる月。宵の空では春の星座たちと一緒に楽しめます。" },
  { name: "ピンクムーン", english: "Pink Moon",
    origin: "ピンクの花シバザクラ（フロックス）が咲く頃の満月です。月自体がピンク色になるわけではありません。",
    highlight: "桜やシバザクラなど春の花と一緒に写真に収めるのにぴったりの季節です。" },
  { name: "フラワームーン", english: "Flower Moon",
    origin: "色とりどりの花が咲き誇る季節の満月です。",
    highlight: "新緑と花の季節。夕方、東の空から昇る月を探してみましょう。" },
  { name: "ストロベリームーン", english: "Strawberry Moon",
    origin: "イチゴの収穫期の満月です。月が赤くなるわけではありません。",
    highlight: "夏至に近い頃で、月は低めの空を通ります。地平線近くの大きな月が見どころです。" },
  { name: "バックムーン", english: "Buck Moon",
    origin: "雄鹿（バック）の角が生え替わり、大きく育つ頃の満月です。",
    highlight: "夏の夜空に浮かぶ月。雲の切れ間から見えたらラッキーです。" },
  { name: "スタージェンムーン", english: "Sturgeon Moon",
    origin: "チョウザメ（スタージェン）漁の季節の満月です。",
    highlight: "夏の終わりの月明かり。ペルセウス座流星群の頃と重なる年は、月を背にして流星を探しましょう。" },
  { name: "コーンムーン", english: "Corn Moon",
    origin: "トウモロコシの収穫期の満月です。",
    highlight: "秋の澄んだ空でよく見えます。秋分に最も近い年はハーベストムーンとも呼ばれます。" },
  { name: "ハンターズムーン", english: "Hunter's Moon",
    origin: "冬に備えた狩りの季節の満月です。",
    highlight: "日没後まもなく月が昇り、明るい夜が続きます。秋の星座探しの相棒です。" },
  { name: "ビーバームーン", english: "Beaver Moon",
    origin: "ビーバーが冬ごもりの巣作りを始める頃の満月です。",
    highlight: "空気が澄み始める季節。月の模様（うさぎの餅つき）もはっきり見えます。" },
  { name: "コールドムーン", english: "Cold Moon",
    origin: "寒さが本格的になる季節の満月です。",
    highlight: "一年で最も高く昇る満月の頃。冬の明るい星座たちと一緒に楽しめます。" }
];

/* 日本時間の年月日・時刻を取り出す（端末のタイムゾーンによらない） */
function jstParts(date) {
  const jst = new Date(date.getTime() + 9 * 3600000);
  return {
    year: jst.getUTCFullYear(), month: jst.getUTCMonth() + 1,
    day: jst.getUTCDate(), hour: jst.getUTCHours(), minute: jst.getUTCMinutes()
  };
}

/* スーパー／マイクロ判定の距離の目安（km）。公式の定義はなく、
   資料によって境目は少しずれるため、アプリではこの目安で判定します。 */
const SUPERMOON_MAX_KM = 367000;
const MICROMOON_MIN_KM = 400000;

/* 満月1回分の情報: 呼び名・距離・特別判定バッジ */
function fullMoonInfo(date) {
  const jst = jstParts(date);
  const named = FULL_MOON_NAMES[jst.month - 1];
  const distanceKm = moonCoords(date).distanceKm;
  const badges = [];

  if (distanceKm <= SUPERMOON_MAX_KM) {
    badges.push({ key: "super", label: "スーパームーン",
      desc: "地球に近く、いつもより大きく明るく見える満月です（距離の目安で判定しています）。" });
  } else if (distanceKm >= MICROMOON_MIN_KM) {
    badges.push({ key: "micro", label: "マイクロムーン",
      desc: "地球から遠く、いつもより小さく見える満月です（距離の目安で判定しています）。" });
  }

  // ブルームーン: 同じ月（日本時間）の2回目の満月
  const prev = nextPhaseMoment(new Date(date.getTime() - 40 * 86400000), 180);
  if (prev && prev < new Date(date.getTime() - 86400000)) {
    const prevJst = jstParts(prev);
    if (prevJst.year === jst.year && prevJst.month === jst.month) {
      badges.push({ key: "blue", label: "ブルームーン",
        desc: "同じ月に2回ある満月の2回目です。月が青く見えるわけではありません。" });
    }
  }

  // ハーベストムーン: 秋分（9月23日ごろ）に最も近い満月
  const equinox = new Date(Date.UTC(jst.year, 8, 23, 0, 0, 0) - 9 * 3600000);
  const beforeEq = nextPhaseMoment(new Date(equinox.getTime() - 20 * 86400000), 180);
  const afterEq = beforeEq
    ? nextPhaseMoment(new Date(beforeEq.getTime() + 86400000), 180) : null;
  const candidates = [beforeEq, afterEq].filter(Boolean);
  if (candidates.length) {
    const closest = candidates.reduce((a, b) =>
      Math.abs(a - equinox) <= Math.abs(b - equinox) ? a : b);
    if (Math.abs(closest - date) < 86400000) {
      badges.push({ key: "harvest", label: "ハーベストムーン",
        desc: "秋分に最も近い満月で、収穫期の月明かりとして親しまれてきました。" });
    }
  }

  return {
    date: date, name: named.name, english: named.english,
    origin: named.origin, highlight: named.highlight,
    month: jst.month, distanceKm: distanceKm, badges: badges
  };
}

/* これから count 回の満月（日付順） */
function upcomingFullMoons(fromDate, count) {
  const from = fromDate || new Date();
  const list = [];
  let cursor = from;
  for (let i = 0; i < (count || 12); i++) {
    const full = nextPhaseMoment(cursor, 180);
    if (!full) break;
    list.push(fullMoonInfo(full));
    cursor = new Date(full.getTime() + 86400000);
  }
  return list;
}

/* いちばん近い満月（過ぎたばかりの満月も含む） */
function nearestFullMoon(fromDate) {
  const from = fromDate || new Date();
  const next = nextPhaseMoment(from, 180);
  const prev = nextPhaseMoment(new Date(from.getTime() - 40 * 86400000), 180);
  let date = next;
  if (prev && prev < from && (!next || (from - prev) < (next - from))) date = prev;
  return date ? fullMoonInfo(date) : null;
}

/* カメラ案内の方向判定（方位差・高度差 → 案内文と端の矢印） */
function guideDirection(dAz, dAlt, separation, below) {
  const sep = (typeof separation === "number" && isFinite(separation))
    ? separation : Math.hypot(dAz, dAlt);
  if (below) {
    return { key: "below", text: "いまは地平線の下です", speech: "",
      left: false, right: false, up: false, down: false,
      locked: false, below: true, near: false, separation: sep };
  }
  if (sep < 6) {
    return { key: "locked", text: "見つけた！そのまま！", speech: "見つけた！そのまま。",
      left: false, right: false, up: false, down: false,
      locked: true, below: false, near: false, separation: sep };
  }
  let horiz = Math.abs(dAz) >= 4 && Math.abs(dAz) >= Math.abs(dAlt) * 0.35;
  let vert = Math.abs(dAlt) >= 4 && Math.abs(dAlt) >= Math.abs(dAz) * 0.35;
  if (!horiz && !vert) {
    if (Math.abs(dAz) >= Math.abs(dAlt)) horiz = true; else vert = true;
  }
  const left = horiz && dAz < 0, right = horiz && dAz > 0;
  const up = vert && dAlt > 0, down = vert && dAlt < 0;
  const word = (right ? "右" : left ? "左" : "") + (up ? "上" : down ? "下" : "");
  const near = sep <= 18;
  const deg = Math.max(1, Math.round(sep));
  return {
    key: word + (near ? "-near" : ""),
    text: (near ? "もう少し…もっと" : "もっと") + word + "へ　あと約" + deg + "°",
    speech: (near ? "もう少し、" : "") + "もっと" + word + "へ。あと約" + deg + "度。",
    left, right, up, down,
    locked: false, below: false, near, separation: sep
  };
}

/* ---------- UI操作の判定（純粋関数・検算可能） ---------- */
/* こよみタブ名の検証（localStorageの古い値・壊れた値を弾く） */
const CALENDAR_TABS = ["calendar", "special", "events"];
function validCalendarTab(value) {
  return CALENDAR_TABS.indexOf(value) !== -1 ? value : "calendar";
}
/* 左右スワイプ判定: 左へ払う=次の目標(+1)、右へ払う=前の目標(-1)。
   横移動がしきい値未満、または縦移動が優位なときは切替なし（縦スクロール優先）。 */
function swipeDirection(dx, dy, threshold) {
  const min = (typeof threshold === "number" && threshold > 0) ? threshold : 48;
  if (typeof dx !== "number" || typeof dy !== "number" ||
      !isFinite(dx) || !isFinite(dy)) return 0;
  if (Math.abs(dx) < min) return 0;
  if (Math.abs(dx) < Math.abs(dy) * 1.4) return 0;
  return dx < 0 ? 1 : -1;
}
/* グループ内の目標を前／次へ送る（端では反対側へ回り込む） */
function cycleTargetId(ids, currentId, step) {
  const list = Array.isArray(ids) ? ids : [];
  if (!list.length) return { id: null, index: -1, count: 0, wrapped: false };
  const current = list.indexOf(currentId);
  const from = current === -1 ? 0 : current;
  const delta = step < 0 ? -1 : 1;
  const raw = from + delta;
  const index = ((raw % list.length) + list.length) % list.length;
  return {
    id: list[index], index: index, count: list.length,
    wrapped: list.length > 1 && (raw < 0 || raw >= list.length)
  };
}

/* Nodeでの検算用エクスポート（ブラウザでは無視される） */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    sunCoords, moonCoords, moonPhase, moonPosition, starPosition,
    moonRiseSet, nextPhaseMoment, quartersInMonth, directionName,
    moonPhaseName, CONSTELLATIONS, METEOR_SHOWERS, SEASON_EVENTS,
    nextAnnualDate, daysUntilDate, moonConditionFor, nextShowerPeak, upcomingEvents,
    guideDirection, FULL_MOON_NAMES, jstParts, fullMoonInfo,
    upcomingFullMoons, nearestFullMoon,
    CALENDAR_TABS, validCalendarTab, swipeDirection, cycleTargetId
  };
}

/* ---------- ここからブラウザUI ---------- */
if (typeof document !== "undefined") {

const $ = (id) => document.getElementById(id);
const TOKYO = { lat: 35.68, lon: 139.77 };
const CALENDAR_TAB_KEY = "tsukishirubeCalendarTabV1";
function loadCalendarTab() {
  try { return validCalendarTab(localStorage.getItem(CALENDAR_TAB_KEY)); }
  catch (err) { return "calendar"; }
}

const state = {
  lat: TOKYO.lat, lon: TOKYO.lon, isCurrentLocation: false,
  targetId: "moon",
  mode: "demo",            // "demo" | "live"
  cameraOn: false, compassOn: false,
  heading: 180, pitch: 20, // スマホが向いている方位・高度
  calendarCursor: (() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth() }; })(),
  editingRecordId: null,
  detailId: null,
  eventDetailKey: null,
  eventsCache: [],
  riseCache: {},
  targetGroup: "moon",
  constellationFilter: "all",
  constellationQuery: "",
  constellationListScrollY: 0,
  eventFilter: "all",
  calendarTab: loadCalendarTab(),
  activeScreen: "tonight",
  voiceOn: false, lastGuide: null, lastSpokenKey: "", lastSpokenAt: 0,
  specialMoonsCache: [], specialMoonDetailTime: null
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function pad2(n) { return String(n).padStart(2, "0"); }
function fmtTime(d) { return d ? pad2(d.getHours()) + ":" + pad2(d.getMinutes()) : "—"; }
function fmtDate(d) { return (d.getMonth() + 1) + "月" + d.getDate() + "日"; }
function fmtDateTime(d) { return fmtDate(d) + " " + fmtTime(d); }
function fmtDateYear(d) {
  const now = new Date();
  return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + "年" : "") + fmtDate(d);
}
function fmtJstDateTime(d) {
  const p = jstParts(d);
  const nowYear = jstParts(new Date()).year;
  return (p.year !== nowYear ? p.year + "年" : "") + p.month + "月" + p.day + "日 " +
    pad2(p.hour) + ":" + pad2(p.minute) + "ごろ";
}
function jstDaysUntil(targetDate, fromDate) {
  const a = jstParts(targetDate), b = jstParts(fromDate || new Date());
  return Math.round((Date.UTC(a.year, a.month - 1, a.day) -
    Date.UTC(b.year, b.month - 1, b.day)) / 86400000);
}
function moonBadgesHtml(info) {
  return info.badges.map((b) =>
    '<span class="moon-badge is-' + b.key + '">' + escapeHtml(b.label) + "</span>"
  ).join("");
}
function daysLabel(days) {
  if (days <= 0) return "今日";
  if (days === 1) return "明日";
  return "あと" + days + "日";
}
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
let toastTimer = null;
function showToast(message) {
  const toast = $("appToast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

/* 月の形をCanvasに描く（elongation: 0=新月 90=上弦 180=満月 270=下弦） */
function drawMoon(canvas, elongation) {
  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  const cx = size / 2, cy = size / 2, r = size / 2 - 4;
  ctx.clearRect(0, 0, size, size);

  // 暗い部分
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#1b2c4e";
  ctx.fill();
  ctx.strokeStyle = "rgba(232,196,118,.35)";
  ctx.lineWidth = Math.max(1, size / 110);
  ctx.stroke();

  const phase = norm360(elongation);
  if (phase < 2 || phase > 358) return; // 新月
  const waxing = phase < 180;
  const rx = Math.abs(Math.cos(phase * RAD)) * r; // 明暗境界線の楕円の横半径

  const grad = ctx.createRadialGradient(cx - r * .35, cy - r * .35, r * .1, cx, cy, r * 1.15);
  grad.addColorStop(0, "#fff6da");
  grad.addColorStop(.55, "#f2d894");
  grad.addColorStop(1, "#d9ae55");

  ctx.beginPath();
  if (waxing) {
    // 右半分が光る: 右の半円 + 明暗境界の楕円
    ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, false);
    if (phase < 90) ctx.ellipse(cx, cy, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
    else ctx.ellipse(cx, cy, rx, r, 0, Math.PI / 2, Math.PI * 1.5, false);
  } else {
    // 左半分が光る
    ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, true);
    if (phase < 270) ctx.ellipse(cx, cy, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
    else ctx.ellipse(cx, cy, rx, r, 0, Math.PI / 2, Math.PI * 1.5, false);
  }
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // クレーター風の陰影（大きな表示のときだけ）
  if (size >= 120) {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "rgba(160,125,60,.20)";
    [[-.32,-.18,.17],[.22,.3,.13],[.4,-.34,.1],[-.08,.48,.09],[.05,-.05,.07]].forEach(([x,y,rr]) => {
      ctx.beginPath();
      ctx.arc(cx + x * r, cy + y * r, rr * r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

/* ---------- 画面切替 ---------- */
function showScreen(name) {
  state.activeScreen = name;
  if (name !== "camera" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  document.querySelectorAll(".screen").forEach((el) => {
    el.classList.toggle("is-active", el.id === "screen-" + name);
  });
  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.screen === name);
  });
  window.scrollTo(0, 0);
  if (name === "camera") updateGuide();
  if (name === "constellations") renderConstellations();
  if (name === "calendar") {
    setCalendarTab(state.calendarTab, { keepDetail: true });
    renderEvents(); renderSpecialMoons(); renderCalendar();
  }
}
document.querySelectorAll(".nav-item").forEach((el) => {
  el.addEventListener("click", () => showScreen(el.dataset.screen));
});

/* ---------- こよみの切り替え（暦カレンダー／特別な月／イベント） ---------- */
function setCalendarTab(tab, options) {
  const opts = options || {};
  const next = validCalendarTab(tab);
  state.calendarTab = next;
  document.querySelectorAll(".calendar-tab").forEach((el) => {
    const active = el.dataset.calendarTab === next;
    el.classList.toggle("is-active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    el.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll(".calendar-panel").forEach((el) => {
    el.hidden = el.dataset.calendarPanel !== next;
  });
  if (!opts.keepDetail) {
    // タブを押したら、そのタブの一覧から見られるように詳細を閉じる
    if (next === "special") {
      state.specialMoonDetailTime = null;
      if ($("specialMoonDetail")) $("specialMoonDetail").hidden = true;
      if ($("specialMoonList")) $("specialMoonList").hidden = false;
    }
    if (next === "events") {
      state.eventDetailKey = null;
      if ($("eventDetail")) $("eventDetail").hidden = true;
      if ($("eventList")) $("eventList").hidden = false;
    }
  }
  if (opts.remember !== false) {
    try { localStorage.setItem(CALENDAR_TAB_KEY, next); } catch (err) { /* 保存不可でも切替は続行 */ }
  }
  if (opts.scrollToTabs) {
    const tabs = $("calendarTabs");
    if (tabs && typeof tabs.getBoundingClientRect === "function" &&
        typeof window.scrollY === "number") {
      const top = tabs.getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo(0, Math.max(0, top));
    }
  }
}
document.querySelectorAll(".calendar-tab").forEach((el) => {
  el.addEventListener("click", () =>
    setCalendarTab(el.dataset.calendarTab, { scrollToTabs: true }));
  el.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const idx = CALENDAR_TABS.indexOf(state.calendarTab);
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const next = CALENDAR_TABS[
      ((idx + delta) % CALENDAR_TABS.length + CALENDAR_TABS.length) %
      CALENDAR_TABS.length];
    setCalendarTab(next, { scrollToTabs: true });
    const nextEl = $("calendarTab-" + next);
    if (nextEl && nextEl.focus) nextEl.focus();
  });
});

/* ---------- 位置情報 ---------- */
function setLocation(lat, lon, isCurrent, note) {
  state.lat = lat; state.lon = lon; state.isCurrentLocation = isCurrent;
  $("locationName").textContent = isCurrent ? "現在地" : "東京（初期表示）";
  $("locationDetail").textContent =
    "緯度 " + lat.toFixed(2) + " / 経度 " + lon.toFixed(2) + (note ? "・" + note : "");
  state.riseCache = {};
  renderTonight();
  renderConstellations();
  updateGuide();
}
function locate(manual) {
  if (!("geolocation" in navigator)) {
    setLocation(TOKYO.lat, TOKYO.lon, false, "この端末では位置情報を取得できません");
    return;
  }
  if (manual) $("locationDetail").textContent = "現在地を取得しています…";
  navigator.geolocation.getCurrentPosition(
    (pos) => { setLocation(pos.coords.latitude, pos.coords.longitude, true, "取得済み"); if (manual) showToast("現在地を取得しました。方角を計算し直しました。"); },
    () => { setLocation(TOKYO.lat, TOKYO.lon, false,
      manual ? "取得できませんでした（許可設定をご確認ください）" : "現在地を取得すると切り替わります");
      if (manual) showToast("現在地を取得できませんでした。東京で計算しています。"); },
    { timeout: 8000, maximumAge: 300000 }
  );
}
$("btnLocate").addEventListener("click", () => locate(true));

/* ---------- 今夜 ---------- */
/* 次の満月カード（満月の前後1日ほどは「今夜は○○ムーン」と目立たせる） */
function renderFullMoonCard(now) {
  const card = $("fullMoonCard");
  if (!card) return;
  const nearest = nearestFullMoon(now);
  if (!nearest) { card.hidden = true; return; }
  card.hidden = false;
  const diffMs = nearest.date - now;
  const isTonight = Math.abs(diffMs) <= 36 * 3600000;
  const nextInfo = diffMs >= 0 ? nearest
    : (upcomingFullMoons(now, 1)[0] || nearest);
  const info = isTonight ? nearest : nextInfo;
  card.classList.toggle("is-tonight", isTonight);
  card.dataset.fullMoonTime = String(info.date.getTime());
  $("fullMoonKicker").textContent = isTonight
    ? "🌕 今夜は満月です" : "🌕 次の満月";
  $("fullMoonName").textContent = isTonight
    ? "今夜は" + info.name : info.name;
  const days = jstDaysUntil(info.date, now);
  $("fullMoonMeta").textContent = fmtJstDateTime(info.date) + "（日本時間）・" +
    (days <= 0 ? "今日" : days === 1 ? "明日" : "あと" + days + "日") +
    "・地球から約" + Math.round(info.distanceKm).toLocaleString("ja-JP") + " km";
  $("fullMoonOrigin").textContent = info.origin;
  $("fullMoonBadges").innerHTML = moonBadgesHtml(info);
}
function renderTonight() {
  renderNextEvent();
  const now = new Date();
  const pos = moonPosition(now, state.lat, state.lon);
  const rs = moonRiseSet(now, state.lat, state.lon);
  const full = nextPhaseMoment(now, 180);

  $("tonightDate").textContent =
    now.getFullYear() + "年" + fmtDate(now) + " " + fmtTime(now) + " 現在";
  drawMoon($("moonCanvas"), pos.elongation);
  $("moonWhere").textContent = pos.altitude > 0
    ? "今、" + directionName(pos.azimuth) + "の空・高度" + Math.round(pos.altitude) + "°"
    : "今は地平線の下" + (rs.rise && rs.rise > now ? "・" + fmtTime(rs.rise) + "ごろ昇ります" : "");
  $("moonName").textContent = moonPhaseName(pos.age, pos.illumination);
  $("moonSummary").textContent = pos.altitude > 0
    ? directionName(pos.azimuth) + "の空、高度" + Math.round(pos.altitude) + "°に見えています"
    : "いまは地平線の下です" + (rs.rise && rs.rise > now
        ? "。" + fmtTime(rs.rise) + "ごろ" + directionName(moonPosition(rs.rise, state.lat, state.lon).azimuth) + "から昇ります"
        : "");
  $("statAge").textContent = pos.age.toFixed(1);
  $("statIllum").textContent = Math.round(pos.illumination * 100) + "%";
  $("statAz").textContent = directionName(pos.azimuth) + " " + Math.round(pos.azimuth) + "°";
  $("statAlt").textContent = Math.round(pos.altitude) + "°";
  $("infoMoonrise").textContent = rs.rise ? fmtTime(rs.rise) + "（" +
    directionName(moonPosition(rs.rise, state.lat, state.lon).azimuth) + "）" : "この日はありません";
  $("infoMoonset").textContent = rs.set ? fmtTime(rs.set) + "（" +
    directionName(moonPosition(rs.set, state.lat, state.lon).azimuth) + "）" : "この日はありません";
  if (full) {
    const days = Math.max(0, Math.round((full - now) / 86400000));
    const info = fullMoonInfo(full);
    $("infoFullMoon").textContent = info.name + " " + fmtJstDateTime(full) +
      "（あと約" + days + "日）";
  } else {
    $("infoFullMoon").textContent = "—";
  }
  renderFullMoonCard(now);
  $("infoDistance").textContent = "約" + Math.round(pos.distanceKm / 1000) * 1000 + " km";
  $("compassNeedle").style.transform =
    "translateY(-100%) rotate(" + pos.azimuth + "deg)";
  const compassMoon = $("compassMoon");
  if (compassMoon) {
    const r = 74;
    compassMoon.style.transform = "translate(" +
      (Math.sin(pos.azimuth * RAD) * r).toFixed(1) + "px," +
      (-Math.cos(pos.azimuth * RAD) * r).toFixed(1) + "px)";
    compassMoon.style.opacity = pos.altitude > 0 ? "1" : ".45";
  }
  $("compassText").textContent = pos.altitude > 0
    ? "金色の針の向き（" + directionName(pos.azimuth) + "）を向いて、" +
      Math.round(pos.altitude) + "°見上げてください。"
    : "針は月の方位（" + directionName(pos.azimuth) + "）を示しています。地平線の下にあるため、月の出を待つか、デモモードで練習できます。";
}
$("btnGoCamera").addEventListener("click", () => {
  setTarget("moon");
  showScreen("camera");
});
const fullMoonCardEl = $("fullMoonCard");
if (fullMoonCardEl) {
  fullMoonCardEl.addEventListener("click", () => {
    const time = Number(fullMoonCardEl.dataset.fullMoonTime);
    state.calendarTab = "special";
    showScreen("calendar");
    setCalendarTab("special", { keepDetail: true });
    if (time) openSpecialMoonDetail(time);
  });
}

/* ---------- カメラ／案内 ---------- */
function targetInfo(id) {
  if (id === "moon") return { id: "moon", name: "月", icon: "☾" };
  if (id.indexOf("shower-") === 0) {
    const s = METEOR_SHOWERS.find((x) => "shower-" + x.id === id);
    if (s) return { id: id, name: s.name, icon: "☄", shower: s };
  }
  const c = CONSTELLATIONS.find((x) => x.id === id);
  return { id: c.id, name: c.name, icon: "✦", constellation: c };
}
function effectiveDate() {
  if (state.mode !== "demo") return new Date();
  const now = new Date();
  const h = now.getHours();
  if (h >= 5 && h < 18) { // 昼間は今夜21時の空で練習
    const d = new Date(now); d.setHours(21, 0, 0, 0); return d;
  }
  return now;
}
function targetPosition(id, date) {
  if (id === "moon") {
    const p = moonPosition(date, state.lat, state.lon);
    return { azimuth: p.azimuth, altitude: p.altitude };
  }
  if (id.indexOf("shower-") === 0) {
    const s = METEOR_SHOWERS.find((x) => "shower-" + x.id === id);
    if (s) return starPosition(s.radiantRaDeg / 15, s.radiantDecDeg, date, state.lat, state.lon);
  }
  const c = CONSTELLATIONS.find((x) => x.id === id);
  return starPosition(c.ra, c.dec, date, state.lat, state.lon);
}
function riseInfoText(id, date) {
  const key = id + "|" + state.lat.toFixed(2) + "|" + Math.floor(date.getTime() / 600000);
  if (state.riseCache[key]) return state.riseCache[key];
  const altFn = (d) => targetPosition(id, d).altitude;
  const rise = nextRise(altFn, date);
  let text;
  if (rise) {
    const az = targetPosition(id, rise).azimuth;
    text = fmtTime(rise) + "ごろ" + directionName(az) + "（" + Math.round(az) + "°）から昇る目安です";
  } else {
    text = "24時間以内に昇る時刻はありません（周極星か、季節外れです）";
  }
  state.riseCache[key] = text;
  return text;
}

function groupOfTarget(id) {
  if (id === "moon") return "moon";
  if (id.indexOf("shower-") === 0) return "shower";
  return "constellation";
}
function groupTargetItems(group) {
  const g = group || state.targetGroup;
  if (g === "moon") return [{ id: "moon", name: "☾ 月" }];
  if (g === "shower") {
    return METEOR_SHOWERS.map((s) => ({ id: "shower-" + s.id, name: "☄ " + s.name }));
  }
  return CONSTELLATIONS.map((c) => ({ id: c.id, name: "✦ " + c.name }));
}
function buildChips() {
  document.querySelectorAll(".group-tab").forEach((tab) => {
    const active = tab.dataset.group === state.targetGroup;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  const row = $("targetChips");
  const items = groupTargetItems();
  row.innerHTML = items.map((it) =>
    '<button type="button" class="chip' + (it.id === state.targetId ? " is-active" : "") +
    '" data-target="' + it.id + '" aria-pressed="' +
    (it.id === state.targetId ? "true" : "false") + '">' +
    escapeHtml(it.name) + "</button>").join("");
  row.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => setTarget(chip.dataset.target));
  });
  updateSwipeHint();
}
/* 選択中チップを列の中央へ（ページ自体はスクロールさせない） */
function centerActiveChip(smooth) {
  const row = $("targetChips");
  if (!row || !row.querySelector) return;
  const chip = row.querySelector(".chip.is-active");
  if (!chip || typeof chip.offsetLeft !== "number" ||
      typeof row.clientWidth !== "number" || !row.scrollTo) return;
  const left = chip.offsetLeft - row.clientWidth / 2 + (chip.offsetWidth || 0) / 2;
  try {
    row.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
  } catch (err) { row.scrollLeft = Math.max(0, left); }
}
function setTarget(id) {
  state.targetId = id;
  state.targetGroup = groupOfTarget(id);
  buildChips();
  centerActiveChip(true);
  if (state.mode === "demo") resetDemoView();
  updateGuide();
}
/* スワイプの案内文（デモと実映像で切り分けを明示） */
function updateSwipeHint() {
  const hint = $("swipeHint");
  if (!hint) return;
  const count = groupTargetItems().length;
  if (count <= 1) {
    hint.textContent = "月は1つだけです。星座・流星群タブでスワイプ切替できます";
  } else if (state.mode === "demo" && !state.cameraOn && !state.compassOn) {
    hint.textContent = "ここを左右にスワイプで目標切替（星空ドラッグは向き変更）";
  } else {
    hint.textContent = "映像を左右にスワイプで目標切替";
  }
}
/* 切替時に目標名を大きく一瞬表示 */
let targetFlashTimer = null;
function flashTarget(info, subText) {
  const flash = $("targetFlash");
  if (!flash) return;
  $("targetFlashName").textContent = info.icon + " " + info.name;
  $("targetFlashSub").textContent = subText || "";
  flash.classList.remove("is-show");
  void flash.offsetWidth; // アニメーションを最初から再生する
  flash.classList.add("is-show");
  if (targetFlashTimer) clearTimeout(targetFlashTimer);
  targetFlashTimer = setTimeout(() => flash.classList.remove("is-show"), 1250);
}
/* グループ内で前／次の目標へ（端では回り込み、その旨を表示） */
function switchTarget(step) {
  const items = groupTargetItems();
  const ids = items.map((it) => it.id);
  const groupLabel = state.targetGroup === "moon" ? "月"
    : state.targetGroup === "shower" ? "流星群" : "星座";
  if (ids.length <= 1) {
    flashTarget(targetInfo(state.targetId),
      "このグループは1つだけです。上のタブで種類を切り替えてください");
    return;
  }
  const result = cycleTargetId(ids, state.targetId, step);
  setTarget(result.id);
  const wrapNote = result.wrapped
    ? (step > 0 ? "・最初に戻りました" : "・最後へ回りました") : "";
  flashTarget(targetInfo(result.id),
    groupLabel + " " + (result.index + 1) + " / " + result.count + wrapNote);
}
document.querySelectorAll(".group-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    state.targetGroup = tab.dataset.group;
    if (groupOfTarget(state.targetId) !== state.targetGroup) {
      const first = state.targetGroup === "moon" ? "moon"
        : state.targetGroup === "shower" ? "shower-" + METEOR_SHOWERS[0].id
        : CONSTELLATIONS[0].id;
      setTarget(first);
    } else {
      buildChips();
    }
  });
});
function resetDemoView() {
  const date = effectiveDate();
  const pos = targetPosition(state.targetId, date);
  if (pos.altitude > 0) {
    state.heading = norm360(pos.azimuth - 38);
    state.pitch = clamp(pos.altitude - 18, 0, 70);
  } else {
    state.heading = norm360(pos.azimuth - 30);
    state.pitch = 12;
  }
  syncSliders();
}
function syncSliders() {
  $("headingSlider").value = Math.round(norm360(state.heading));
  $("pitchSlider").value = Math.round(state.pitch);
  $("headingVal").textContent = Math.round(norm360(state.heading)) + "°（" +
    directionName(state.heading) + "）";
  $("pitchVal").textContent = Math.round(state.pitch) + "°";
}

/* 星空デモ背景（向きに合わせて星が流れる） */
const DEMO_STARS = Array.from({ length: 170 }, (_, i) => ({
  az: (i * 137.508) % 360,
  alt: ((i * 53.7) % 85) - 5,
  r: 0.8 + ((i * 29) % 10) / 6,
  tw: (i % 7) / 7
}));
function drawStarfield() {
  const canvas = $("starCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#0a1e40");
  grad.addColorStop(.7, "#07142b");
  grad.addColorStop(1, "#040d1f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const t = Date.now() / 900;
  DEMO_STARS.forEach((s) => {
    const dAz = norm180(s.az - state.heading);
    const dAlt = s.alt - state.pitch;
    if (Math.abs(dAz) > 55 || Math.abs(dAlt) > 60) return;
    const x = W / 2 + dAz * (W / 90);
    const y = H * .46 - dAlt * (H / 110);
    const alpha = .45 + .55 * Math.abs(Math.sin(t + s.tw * 6.28));
    ctx.beginPath();
    ctx.arc(x, y, s.r * 1.6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,248,225," + alpha.toFixed(2) + ")";
    ctx.fill();
  });
  // 地平線
  const horizonY = H * .46 + state.pitch * (H / 110);
  if (horizonY < H + 40) {
    ctx.fillStyle = "rgba(3,8,18,.92)";
    ctx.fillRect(0, Math.max(horizonY, 0), W, H);
    ctx.fillStyle = "rgba(232,196,118,.5)";
    ctx.fillRect(0, Math.max(horizonY, 0), W, 2);
  }
}


/* 音声案内（初期OFF。方向が変わったときだけ、間隔を空けて読み上げる） */
function speakGuide(guide) {
  if (!state.voiceOn || state.activeScreen !== "camera") return;
  if (!guide || guide.below || !guide.speech) return;
  if (!("speechSynthesis" in window)) return;
  const now = Date.now();
  if (guide.key === state.lastSpokenKey) return;
  if (now - state.lastSpokenAt < 4000 && !guide.locked) return;
  if (window.speechSynthesis.speaking && !guide.locked) return;
  state.lastSpokenKey = guide.key;
  state.lastSpokenAt = now;
  try {
    if (guide.locked) window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(guide.speech);
    u.lang = "ja-JP";
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  } catch (e) { /* 読み上げできなくても画面案内は続ける */ }
}
const btnVoice = $("btnVoice");
if (btnVoice) {
  btnVoice.addEventListener("click", () => {
    if (!("speechSynthesis" in window)) {
      $("cameraStatus").textContent = "この端末では音声案内を使えません。画面の矢印と案内文で探してください。";
      return;
    }
    state.voiceOn = !state.voiceOn;
    btnVoice.textContent = state.voiceOn ? "🔊 音声案内 ON" : "🔊 音声案内 OFF";
    btnVoice.setAttribute("aria-pressed", state.voiceOn ? "true" : "false");
    btnVoice.classList.toggle("is-on", state.voiceOn);
    if (state.voiceOn) {
      state.lastSpokenKey = "";
      state.lastSpokenAt = 0;
      speakGuide(state.lastGuide);
    } else {
      window.speechSynthesis.cancel();
    }
  });
}

function updateGuide() {
  const info = targetInfo(state.targetId);
  const date = effectiveDate();
  const pos = targetPosition(state.targetId, date);
  const dAz = norm180(pos.azimuth - state.heading);
  const dAlt = pos.altitude - state.pitch;
  const separation = Math.hypot(dAz * Math.cos(state.pitch * RAD), dAlt);
  const below = pos.altitude <= 0;
  const locked = !below && separation < 6;

  $("vfTargetName").textContent = info.icon + " " + info.name +
    (info.constellation ? "（代表星 " + info.constellation.repStar + "）" : "") +
    (info.shower ? "（放射点）" : "");
  $("vfHeadingBadge").textContent = "向き " + directionName(state.heading) + " " +
    Math.round(norm360(state.heading)) + "° / 高度" + Math.round(state.pitch) + "°";
  $("vfModeBadge").textContent =
    state.mode === "demo"
      ? (effectiveDate().getHours() === 21 && new Date().getHours() >= 5 && new Date().getHours() < 18
          ? "デモ（今夜21時の空）" : "デモモード")
      : state.cameraOn && state.compassOn ? "カメラ＋コンパス"
      : state.cameraOn ? "カメラ（スワイプで目標切替）"
      : state.compassOn ? "コンパス（星空表示）" : "手動モード";

  const arrow = $("guideArrow");
  const marker = $("targetMarker");
  const guide = guideDirection(dAz, dAlt, separation, below);
  state.lastGuide = guide;
  $("targetMarkerIcon").textContent = info.icon;
  const vf = $("viewfinder");
  const isDemoDrag = state.mode === "demo" && !state.cameraOn && !state.compassOn;
  vf.classList.toggle("is-demo", isDemoDrag);
  vf.classList.toggle("is-live", !isDemoDrag);
  updateSwipeHint();
  vf.classList.toggle("is-locked", locked);
  vf.classList.toggle("is-near", guide.near);
  vf.classList.toggle("is-below", below);
  $("lockPanel").hidden = !locked;
  $("vfGuide").textContent = guide.text;
  // 画面の端の方向矢印（進む方向だけ点灯。斜めは2方向）
  $("edgeLeft").classList.toggle("is-active", guide.left);
  $("edgeRight").classList.toggle("is-active", guide.right);
  $("edgeUp").classList.toggle("is-active", guide.up);
  $("edgeDown").classList.toggle("is-active", guide.down);

  if (below) {
    // 地平線下では方向案内を出さず、昇る時刻・方角を優先する
    $("vfSub").textContent = riseInfoText(state.targetId, date);
    arrow.style.opacity = "0";
    marker.style.display = "none";
  } else if (locked) {
    $("vfSub").textContent = directionName(pos.azimuth) + "・高度" + Math.round(pos.altitude) + "°";
    arrow.style.opacity = "0";
    marker.style.display = "grid";
    marker.style.left = "50%";
    marker.style.top = "46%";
  } else {
    $("vfSub").textContent = info.name + "は" + directionName(pos.azimuth) + "（" +
      Math.round(pos.azimuth) + "°）・高度" + Math.round(pos.altitude) + "°";
    arrow.style.opacity = "1";
    // ➤ は右向きなので -90° して上基準にする
    arrow.style.transform = "rotate(" + (Math.atan2(dAz, dAlt) * DEG - 90) + "deg)";
    if (Math.abs(dAz) <= 42 && Math.abs(dAlt) <= 42) {
      marker.style.display = "grid";
      marker.style.left = clamp(50 + dAz * 1.15, 7, 93) + "%";
      marker.style.top = clamp(46 - dAlt * 1.05, 9, 84) + "%";
    } else {
      marker.style.display = "none";
    }
  }
  speakGuide(guide);
  const proximityFill = $("proximityFill");
  if (proximityFill) {
    const pct = below ? 0 : clamp(100 - separation / 90 * 100, 2, 100);
    proximityFill.style.width = pct.toFixed(0) + "%";
    $("proximityLabel").textContent = below ? "地平線の下"
      : locked ? "ロックオン！" : "あと約" + Math.max(1, Math.round(separation)) + "°";
  }
  if (!state.cameraOn) drawStarfield();
}

/* デモ操作: スライダー＋ドラッグ */
$("headingSlider").addEventListener("input", (e) => {
  state.heading = Number(e.target.value); syncSliders(); updateGuide();
});
$("pitchSlider").addEventListener("input", (e) => {
  state.pitch = Number(e.target.value); syncSliders(); updateGuide();
});
/* ジェスチャの切り分け:
   - デモ中: 星空ドラッグ＝向き変更、目標バーのスワイプ帯＝目標切替
   - カメラ／コンパス作動中: 映像の左右スワイプ＝目標切替（縦はページスクロール）
   スライダーは別要素なので、どちらとも競合しない。 */
(function enableGestures() {
  const vf = $("viewfinder");
  const strip = $("swipeStrip");
  let gesture = null;
  let suppressClickUntil = 0;

  function isDemoDrag() {
    return state.mode === "demo" && !state.cameraOn && !state.compassOn;
  }
  function begin(e, kind) {
    if (gesture) return;
    if (e.target && e.target.closest &&
        e.target.closest(".lock-panel, input, textarea, select")) return;
    gesture = {
      kind: kind, pointerId: e.pointerId,
      x: e.clientX, y: e.clientY, at: Date.now(),
      heading: state.heading, pitch: state.pitch,
      fired: false, cancelled: false
    };
    const el = kind === "strip" ? strip : vf;
    if (el && el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* 取得できなくても追跡は続く */ }
    }
  }
  function move(e) {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (gesture.kind === "drag") {
      state.heading = norm360(gesture.heading - dx * .35);
      state.pitch = clamp(gesture.pitch + dy * .3, -10, 90);
      syncSliders(); updateGuide();
      return;
    }
    // スワイプ: 縦優位ならページスクロールに譲って取り消す
    if (!gesture.fired && Math.abs(dy) > 24 &&
        Math.abs(dy) > Math.abs(dx) * 1.2) {
      gesture.cancelled = true;
      return;
    }
    if (!gesture.fired && !gesture.cancelled) {
      const step = swipeDirection(dx, dy, 56);
      if (step !== 0) {
        gesture.fired = true;
        suppressClickUntil = Date.now() + 400;
        if (e.preventDefault) e.preventDefault();
        switchTarget(step);
      }
    }
  }
  function end(e) {
    if (!gesture || e.pointerId !== gesture.pointerId) return;
    const g = gesture;
    gesture = null;
    if (g.kind === "drag" || g.fired || g.cancelled) return;
    if (e.type === "pointercancel") return;
    // 短いフリックは指を離した時点で判定する
    const step = swipeDirection(e.clientX - g.x, e.clientY - g.y, 48);
    if (step !== 0) {
      suppressClickUntil = Date.now() + 400;
      switchTarget(step);
    }
  }

  if (vf) {
    vf.addEventListener("pointerdown", (e) =>
      begin(e, isDemoDrag() ? "drag" : "swipe"));
    vf.addEventListener("pointermove", move);
    vf.addEventListener("pointerup", end);
    vf.addEventListener("pointercancel", end);
  }
  if (strip) {
    strip.addEventListener("pointerdown", (e) => begin(e, "swipe"));
    strip.addEventListener("pointermove", move);
    strip.addEventListener("pointerup", end);
    strip.addEventListener("pointercancel", end);
    // スワイプ直後に前／次ボタンのclickが誤発火しないようにする
    strip.addEventListener("click", (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }
  const btnPrev = $("btnPrevTarget");
  const btnNext = $("btnNextTarget");
  if (btnPrev) btnPrev.addEventListener("click", () => switchTarget(-1));
  if (btnNext) btnNext.addEventListener("click", () => switchTarget(1));
  document.addEventListener("keydown", (e) => {
    if (state.activeScreen !== "camera") return;
    if (e.target && e.target.closest &&
        e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowLeft") switchTarget(-1);
    if (e.key === "ArrowRight") switchTarget(1);
  });
})();

/* カメラ開始／停止 */
let cameraStream = null;
async function startCamera() {
  const status = $("cameraStatus");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.textContent = "この環境ではカメラを使えません（HTTPSまたはlocalhostで開いてください）。デモモードで試せます。";
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, audio: false
    });
    $("cameraVideo").srcObject = cameraStream;
    state.cameraOn = true;
    state.mode = "live";
    $("viewfinder").classList.add("is-camera");
    $("btnCamera").textContent = "カメラ停止";
    $("btnCamera").classList.add("is-on");
    status.textContent = state.compassOn
      ? "カメラ＋コンパス作動中。矢印の向きへゆっくり回ってください。"
      : "カメラ作動中。次に「コンパス開始」を押すと、向きに合わせて矢印が動きます。押さない場合は下のスライダーで向きを合わせてください。映像を左右にスワイプすると目標が切り替わります。";
    updateGuide();
  } catch (err) {
    status.textContent = "カメラを開始できませんでした（許可が拒否されたか、HTTPS/localhost以外で開いています）。デモモードのまま試せます。";
  }
}
function stopCamera() {
  if (cameraStream) cameraStream.getTracks().forEach((t) => t.stop());
  cameraStream = null;
  state.cameraOn = false;
  $("cameraVideo").srcObject = null;
  $("viewfinder").classList.remove("is-camera");
}
$("btnCamera").addEventListener("click", () => {
  if (state.cameraOn) {
    stopCamera();
    if (!state.compassOn) state.mode = "demo";
    $("btnCamera").textContent = "カメラ開始";
    $("btnCamera").classList.remove("is-on");
    $("cameraStatus").textContent = "カメラを止めました。星空表示のまま、ドラッグやスライダーで試せます。";
    updateGuide();
  } else {
    startCamera();
  }
});

/* コンパス開始（iOSは許可ボタンが必要） */
let orientationListening = false;
function onOrientation(e) {
  if (!state.compassOn) return;
  let heading = null;
  if (typeof e.webkitCompassHeading === "number") {
    heading = e.webkitCompassHeading; // iOS: 真北基準
  } else if (typeof e.alpha === "number") {
    heading = 360 - e.alpha;
    const screenAngle = (screen.orientation && screen.orientation.angle) || 0;
    heading = norm360(heading + screenAngle);
  }
  if (heading !== null && !Number.isNaN(heading)) state.heading = norm360(heading);
  if (typeof e.beta === "number") {
    state.pitch = clamp(e.beta - 90, -20, 90);
  }
  syncSliders();
  updateGuide();
}
async function startCompass() {
  const status = $("cameraStatus");
  try {
    if (typeof DeviceOrientationEvent !== "undefined" &&
        typeof DeviceOrientationEvent.requestPermission === "function") {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== "granted") {
        status.textContent = "コンパスの許可が得られませんでした。デモモードのドラッグ／スライダーで試せます。";
        return;
      }
    }
    if (!orientationListening) {
      window.addEventListener("deviceorientation", onOrientation, true);
      orientationListening = true;
    }
    state.compassOn = true;
    state.mode = "live";
    $("btnCompass").textContent = "コンパス停止";
    $("btnCompass").classList.add("is-on");
    $("demoSliders").classList.add("is-disabled");
    status.textContent = "コンパス作動中。スマホを立てて持ち、矢印の向きへ回ってください。映像を左右にスワイプすると目標が切り替わります。反応が鈍いときは、スマホを8の字に動かすと校正されます。";
    updateGuide();
  } catch (err) {
    status.textContent = "コンパスを開始できませんでした。デモモードで試せます。";
  }
}
$("btnCompass").addEventListener("click", () => {
  if (state.compassOn) {
    state.compassOn = false;
    if (!state.cameraOn) state.mode = "demo";
    $("demoSliders").classList.remove("is-disabled");
    $("btnCompass").textContent = "コンパス開始";
    $("btnCompass").classList.remove("is-on");
    $("cameraStatus").textContent = "コンパスを止めました。ドラッグやスライダーで向きを変えられます。";
    updateGuide();
  } else {
    startCompass();
  }
});
$("btnDemo").addEventListener("click", () => {
  stopCamera();
  state.compassOn = false;
  state.mode = "demo";
  $("btnCamera").textContent = "カメラ開始";
  $("btnCamera").classList.remove("is-on");
  $("btnCompass").textContent = "コンパス開始";
  $("btnCompass").classList.remove("is-on");
  $("demoSliders").classList.remove("is-disabled");
  $("cameraStatus").textContent = "デモモードに戻しました。星空をドラッグするかスライダーで向きを変え、目標は上のバーを左右にスワイプして切り替えてください。";
  resetDemoView();
  updateGuide();
});

/* ロックオン → 記録へ */
$("btnSaveStamp").addEventListener("click", () => {
  const info = targetInfo(state.targetId);
  const pos = targetPosition(state.targetId, effectiveDate());
  addRecord({
    target: info.name,
    memo: $("lockMemo").value.trim(),
    meta: directionName(pos.azimuth) + "・高度" + Math.round(pos.altitude) + "°でロックオン" +
      (state.mode === "demo" ? "（デモ）" : "")
  });
  $("lockMemo").value = "";
  showToast("「" + info.name + "」を記録に残しました ✦");
  showScreen("records");
});

/* ---------- 星座 ---------- */
const CONSTELLATION_EASE = {
  orion: 3, cassiopeia: 3, "ursa-major": 3, "ursa-minor": 2, cygnus: 3,
  lyra: 3, aquila: 2, scorpius: 2, taurus: 2, gemini: 2, leo: 2,
  virgo: 1, bootes: 2, pegasus: 2, andromeda: 1
};
const REP_STAR_INDEX = {
  orion: 0, cassiopeia: 1, "ursa-major": 0, "ursa-minor": 0, cygnus: 0,
  lyra: 0, aquila: 0, scorpius: 2, taurus: 2, gemini: 1, leo: 0,
  virgo: 5, bootes: 0, pegasus: 3, andromeda: 0
};
function easeStars(id) {
  const n = CONSTELLATION_EASE[id] || 2;
  return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n);
}
function starChartSvg(c) {
  const lines = c.lines.map(([a, b]) =>
    '<line x1="' + c.stars[a][0] + '" y1="' + c.stars[a][1] +
    '" x2="' + c.stars[b][0] + '" y2="' + c.stars[b][1] +
    '" stroke="rgba(232,196,118,.55)" stroke-width="0.7"/>').join("");
  const stars = c.stars.map(([x, y, r]) =>
    '<circle cx="' + x + '" cy="' + y + '" r="' + (r * .62).toFixed(2) +
    '" fill="#fff3d6"/><circle cx="' + x + '" cy="' + y + '" r="' + (r * 1.25).toFixed(2) +
    '" fill="rgba(246,220,154,.18)"/>').join("");
  const repIdx = REP_STAR_INDEX[c.id] || 0;
  const rep = c.stars[repIdx];
  const labelX = clamp(rep[0] + 3, 2, 72);
  const labelY = clamp(rep[1] - 4, 6, 66);
  const label = '<text x="' + labelX + '" y="' + labelY +
    '" fill="#f6dc9a" font-size="5.2" font-weight="700">' +
    escapeHtml(c.repStar) + "</text>";
  return '<svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' +
    escapeHtml(c.name) + 'の星図">' + lines + stars + label + "</svg>";
}
function visibilityOf(altitude) {
  if (altitude >= 12) return { label: "今夜見える", cls: "is-good" };
  if (altitude > -8) return { label: "条件次第", cls: "is-low" };
  return { label: "今は見えない", cls: "" };
}
function renderConstellations() {
  const now = new Date();
  const query = state.constellationQuery.trim();
  const items = CONSTELLATIONS.map((c) => ({
    c: c, pos: starPosition(c.ra, c.dec, now, state.lat, state.lon)
  })).sort((a, b) => b.pos.altitude - a.pos.altitude)
    .filter(({ c, pos }) => {
      if (query && (c.name + c.latin + c.repStar + c.mainStars).indexOf(query) === -1) return false;
      if (state.constellationFilter === "visible") return pos.altitude >= 12;
      if (state.constellationFilter !== "all") return c.season.indexOf(state.constellationFilter) !== -1;
      return true;
    });

  $("constellationSub").textContent =
    fmtDate(now) + " " + fmtTime(now) + " 現在、高度の高い順です（代表星の位置）。" +
    items.length + "件を表示中。";
  const empty = $("constellationEmpty");
  if (empty) empty.hidden = items.length > 0;
  $("constellationList").innerHTML = items.map(({ c, pos }) => {
    const v = visibilityOf(pos.altitude);
    return '<button type="button" class="constellation-item" data-id="' + c.id +
      '" aria-label="' + escapeHtml(c.name) + 'の解説を開く">' +
      '<span class="constellation-thumb" aria-hidden="true">' + starChartSvg(c) + "</span>" +
      '<span class="constellation-main">' +
        '<span class="constellation-name">' + escapeHtml(c.name) + "</span>" +
        '<span class="constellation-meta">' + escapeHtml(c.season) + "・" +
          directionName(pos.azimuth) + "の空 高度" + Math.round(pos.altitude) + "°</span>" +
        '<span class="ease-stars" aria-label="探しやすさ' + (CONSTELLATION_EASE[c.id] || 2) + '">' +
          easeStars(c.id) + ' <span class="ease-label">探しやすさ</span></span>' +
      "</span>" +
      '<span class="constellation-side">' +
        '<span class="visibility ' + v.cls + '">' + v.label + "</span>" +
        '<span class="constellation-open" aria-hidden="true">' +
          '<span class="constellation-open-label">解説</span>' +
          '<span class="constellation-chevron">›</span>' +
        "</span>" +
      "</span>" +
    "</button>";
  }).join("");
  $("constellationList").querySelectorAll(".constellation-item").forEach((el) => {
    el.addEventListener("click", () => openConstellation(el.dataset.id));
  });
}
const constellationSearchInput = $("constellationSearch");
if (constellationSearchInput) {
  constellationSearchInput.addEventListener("input", (e) => {
    state.constellationQuery = e.target.value;
    renderConstellations();
  });
}
document.querySelectorAll("#constellationFilters .filter-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.constellationFilter = chip.dataset.filter;
    document.querySelectorAll("#constellationFilters .filter-chip").forEach((el) =>
      el.classList.toggle("is-active", el === chip));
    renderConstellations();
  });
});
const btnResetConstellationFilter = $("btnResetConstellationFilter");
if (btnResetConstellationFilter) {
  btnResetConstellationFilter.addEventListener("click", () => {
    state.constellationQuery = "";
    state.constellationFilter = "all";
    if (constellationSearchInput) constellationSearchInput.value = "";
    document.querySelectorAll("#constellationFilters .filter-chip").forEach((el) =>
      el.classList.toggle("is-active", el.dataset.filter === "all"));
    renderConstellations();
  });
}
function openConstellation(id) {
  const c = CONSTELLATIONS.find((x) => x.id === id);
  if (!c) return;
  // 一覧へ戻ったとき元の位置近くに戻れるよう、開く前のスクロール位置を覚える
  if ($("constellationDetail").hidden) {
    state.constellationListScrollY = window.scrollY || 0;
  }
  state.detailId = id;
  const now = new Date();
  const pos = starPosition(c.ra, c.dec, now, state.lat, state.lon);
  $("detailName").textContent = c.name;
  $("detailMeta").textContent = c.latin + "・代表星 " + c.repStar;
  $("detailChart").innerHTML = starChartSvg(c);
  $("detailPosition").textContent = pos.altitude > 0
    ? directionName(pos.azimuth) + "（" + Math.round(pos.azimuth) + "°）・高度" +
      Math.round(pos.altitude) + "°"
    : "地平線の下（" + riseInfoText(c.id, now) + "）";
  $("detailSeason").textContent = c.season;
  $("detailStars").textContent = c.mainStars;
  const steps = c.find.split("。").map((t) => t.trim()).filter(Boolean).slice(0, 3);
  $("detailFindSteps").innerHTML = steps.map((t) =>
    "<li>" + escapeHtml(t) + "。</li>").join("");
  $("detailMyth").textContent = c.myth;
  $("constellationList").hidden = true;
  const detail = $("constellationDetail");
  detail.hidden = false;
  // 検索・絞り込みの下にある詳細の先頭へ移動する
  if (typeof detail.scrollIntoView === "function") {
    detail.scrollIntoView({ block: "start" });
  } else {
    window.scrollTo(0, 0);
  }
  const btnBack = $("btnCloseDetail");
  if (btnBack && typeof btnBack.focus === "function") {
    try { btnBack.focus({ preventScroll: true }); } catch (e) { /* 古いブラウザでは無視 */ }
  }
}
function closeConstellationDetail() {
  const returnId = state.detailId;
  $("constellationDetail").hidden = true;
  $("constellationList").hidden = false;
  renderConstellations();
  // 開く前に見ていた一覧の位置近くへ戻す
  window.scrollTo(0, state.constellationListScrollY || 0);
  if (returnId) {
    const card = $("constellationList").querySelector(
      '.constellation-item[data-id="' + returnId + '"]');
    if (card && typeof card.focus === "function") {
      try { card.focus({ preventScroll: true }); } catch (e) { /* 古いブラウザでは無視 */ }
    }
  }
}
$("btnCloseDetail").addEventListener("click", closeConstellationDetail);
const btnCloseDetailBottom = $("btnCloseDetailBottom");
if (btnCloseDetailBottom) {
  btnCloseDetailBottom.addEventListener("click", closeConstellationDetail);
}
function goDetailCamera() {
  if (state.detailId) setTarget(state.detailId);
  showScreen("camera");
}
$("btnDetailCamera").addEventListener("click", goDetailCamera);
const btnDetailCameraTop = $("btnDetailCameraTop");
if (btnDetailCameraTop) btnDetailCameraTop.addEventListener("click", goDetailCamera);

/* ---------- 流星群・天文イベント ---------- */
function eventMetaText(ev) {
  if (ev.type === "shower") {
    return "極大 " + fmtDateYear(ev.date) + "・ZHR " + ev.shower.zhr +
      "・月の条件 " + ev.moon.label + "（輝面比" +
      Math.round(ev.moon.illumination * 100) + "%）";
  }
  if (ev.type === "moon") return fmtDateYear(ev.date) + " " + fmtTime(ev.date) + "ごろ";
  if (ev.type === "eclipse") return "次は2028年7月7日 部分月食";
  return fmtDateYear(ev.date) + "ごろ（目安）";
}
function renderNextEvent() {
  const events = upcomingEvents(new Date());
  state.eventsCache = events;
  const ev = events[0];
  if (!ev) return;
  $("nextEventIcon").textContent = ev.icon;
  $("nextEventName").textContent = ev.name;
  $("nextEventMeta").textContent = eventMetaText(ev);
  $("nextEventDays").textContent = daysLabel(ev.days);
  $("nextEventCard").dataset.eventKey = ev.key;
}
$("nextEventCard").addEventListener("click", () => {
  const key = $("nextEventCard").dataset.eventKey;
  state.calendarTab = "events";
  showScreen("calendar");
  setCalendarTab("events", { keepDetail: true });
  if (key) openEventDetail(key);
});
function renderEvents() {
  const allEvents = upcomingEvents(new Date());
  state.eventsCache = allEvents;
  const events = state.eventFilter === "all" ? allEvents
    : allEvents.filter((ev) => ev.type === state.eventFilter);
  const eventEmpty = $("eventEmpty");
  if (eventEmpty) eventEmpty.hidden = events.length > 0;
  $("eventList").innerHTML = events.map((ev) => {
    const badge = ev.type === "shower"
      ? '<span class="visibility ' + ev.moon.cls + '">' + ev.moon.label + "</span>"
      : '<span class="visibility">' +
        (ev.type === "moon" ? "月" : ev.type === "season" ? "季節" : "お知らせ") + "</span>";
    return '<button type="button" class="event-item" data-event-key="' + ev.key + '">' +
      '<span class="event-icon" aria-hidden="true">' + ev.icon + "</span>" +
      '<span class="event-main">' +
        '<span class="event-name">' + escapeHtml(ev.name) + "</span>" +
        '<span class="event-meta">' + escapeHtml(eventMetaText(ev)) + "</span>" +
      "</span>" +
      '<span class="event-side">' +
        '<span class="event-days">' + daysLabel(ev.days) + "</span>" + badge +
      "</span>" +
    "</button>";
  }).join("");
  $("eventList").querySelectorAll(".event-item").forEach((el) => {
    el.addEventListener("click", () => openEventDetail(el.dataset.eventKey));
  });
  // 詳細を開いたまま再描画された場合は、最新の計算で開き直す
  if (state.eventDetailKey && !$("eventDetail").hidden) {
    openEventDetail(state.eventDetailKey, true);
  }
}
function openEventDetail(key, keepScroll) {
  if (state.activeScreen === "calendar" && state.calendarTab !== "events") {
    setCalendarTab("events", { keepDetail: true });
  }
  if (!state.eventsCache.length) state.eventsCache = upcomingEvents(new Date());
  const ev = state.eventsCache.find((x) => x.key === key);
  if (!ev) return;
  state.eventDetailKey = key;
  $("eventDetailName").textContent = ev.icon + " " + ev.name;
  $("eventDetailMeta").textContent = eventMetaText(ev) + "・" + daysLabel(ev.days);

  let rows;
  if (ev.type === "shower") {
    const s = ev.shower;
    const pos = starPosition(s.radiantRaDeg / 15, s.radiantDecDeg,
      new Date(), state.lat, state.lon);
    rows = [
      ["次回の極大", fmtDateYear(ev.date) + "（" + daysLabel(ev.days) + "）"],
      ["活動期間", s.period],
      ["見頃", s.bestTime],
      ["ZHR（目安）", s.zhr + "（理想条件での1時間あたり。実際は少なくなります）"],
      ["月の条件", ev.moon.label + "（極大夜の輝面比" +
        Math.round(ev.moon.illumination * 100) + "%）"],
      ["母天体", s.parent],
      ["流星の速度", "秒速約" + s.velocityKms + "km"],
      ["放射点の今の位置", pos.altitude > 0
        ? directionName(pos.azimuth) + "（" + Math.round(pos.azimuth) +
          "°）・高度" + Math.round(pos.altitude) + "°"
        : "地平線の下（" + riseInfoText("shower-" + s.id, new Date()) + "）"]
    ];
    $("eventDetailDesc").textContent = s.desc;
    $("eventDetailTips").textContent = s.tips +
      " 月明かりが強い夜は、月を建物や木の陰に隠して反対側の空を見ると見やすくなります。";
    $("btnEventCamera").hidden = false;
    $("btnEventCamera").dataset.target = "shower-" + s.id;
  } else {
    rows = [["日付", ev.type === "moon"
      ? fmtDateYear(ev.date) + " " + fmtTime(ev.date) + "ごろ（" + daysLabel(ev.days) + "）"
      : fmtDateYear(ev.date) + "（" + daysLabel(ev.days) + "）"]];
    if (ev.type === "eclipse") {
      rows.push(["その次", "2030年6月1日 金環日食（日本で見られます）"]);
      rows.push(["注意", "太陽を直接見ないでください"]);
    }
    $("eventDetailDesc").textContent = ev.desc;
    $("eventDetailTips").textContent = ev.type === "eclipse"
      ? "日食は専用の日食グラスを使うか、ピンホールなどで像を投影して観察してください。普通のサングラスや色付き下敷きでは目を傷めます。月食は肉眼でそのまま見て大丈夫です。"
      : ev.type === "moon" && ev.key === "full-moon"
        ? "カメラ画面の矢印で月の方角を探して、昇ってきたばかりの大きな月を眺めるのがおすすめです。"
        : "街明かりの少ない場所で、目を15分ほど暗さに慣らしてから空を見渡しましょう。";
    $("btnEventCamera").hidden = true;
  }
  $("eventDetailInfo").innerHTML = rows.map(([dt, dd]) =>
    "<div><dt>" + escapeHtml(dt) + "</dt><dd>" + escapeHtml(dd) + "</dd></div>").join("");
  $("eventList").hidden = true;
  $("eventDetail").hidden = false;
  if (!keepScroll) window.scrollTo(0, 0);
}
document.querySelectorAll("#eventFilters .filter-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.eventFilter = chip.dataset.filter;
    document.querySelectorAll("#eventFilters .filter-chip").forEach((el) =>
      el.classList.toggle("is-active", el === chip));
    renderEvents();
  });
});
$("btnCloseEventDetail").addEventListener("click", () => {
  state.eventDetailKey = null;
  $("eventDetail").hidden = true;
  $("eventList").hidden = false;
  renderEvents();
});
$("btnEventCamera").addEventListener("click", () => {
  const target = $("btnEventCamera").dataset.target;
  if (target) setTarget(target);
  showScreen("camera");
});

/* ---------- 特別な月（こよみ） ---------- */
function renderSpecialMoons() {
  const listEl = $("specialMoonList");
  if (!listEl) return;
  const now = new Date();
  const moons = upcomingFullMoons(now, 12);
  state.specialMoonsCache = moons;
  listEl.innerHTML = moons.map((info) => {
    const days = jstDaysUntil(info.date, now);
    return '<button type="button" class="special-moon-item" data-full-moon-time="' +
      info.date.getTime() + '" aria-label="' + escapeHtml(info.name) + 'の解説を開く">' +
      '<span class="special-moon-icon" aria-hidden="true">🌕</span>' +
      '<span class="special-moon-main">' +
        '<span class="special-moon-name">' + escapeHtml(info.name) +
          ' <span class="special-moon-english">' + escapeHtml(info.english) + "</span></span>" +
        '<span class="special-moon-meta">' + fmtJstDateTime(info.date) +
          "・地球から約" + Math.round(info.distanceKm).toLocaleString("ja-JP") + " km</span>" +
        '<span class="special-moon-origin">' + escapeHtml(info.origin) + "</span>" +
        (info.badges.length
          ? '<span class="moon-badges">' + moonBadgesHtml(info) + "</span>" : "") +
      "</span>" +
      '<span class="special-moon-side">' +
        '<span class="event-days">' + daysLabel(Math.max(0, days)) + "</span>" +
        '<span class="special-moon-more">解説 ›</span>' +
      "</span>" +
    "</button>";
  }).join("");
  listEl.querySelectorAll(".special-moon-item").forEach((el) => {
    el.addEventListener("click", () =>
      openSpecialMoonDetail(Number(el.dataset.fullMoonTime)));
  });
  if (state.specialMoonDetailTime && !$("specialMoonDetail").hidden) {
    openSpecialMoonDetail(state.specialMoonDetailTime, true);
  }
}
function openSpecialMoonDetail(time, keepScroll) {
  if (state.activeScreen === "calendar" && state.calendarTab !== "special") {
    setCalendarTab("special", { keepDetail: true });
  }
  let info = state.specialMoonsCache.find((x) => x.date.getTime() === time);
  if (!info) info = fullMoonInfo(new Date(time));
  state.specialMoonDetailTime = time;
  const now = new Date();
  const days = jstDaysUntil(info.date, now);
  $("specialMoonDetailName").textContent = "🌕 " + info.name;
  $("specialMoonDetailMeta").textContent = info.english + "・" +
    fmtJstDateTime(info.date) + "（日本時間）・" +
    (days < 0 ? Math.abs(days) + "日前" : daysLabel(days));
  $("specialMoonDetailBadges").innerHTML = moonBadgesHtml(info);
  const rows = [
    ["満月の時刻", fmtJstDateTime(info.date) + "（日本時間・計算による目安）"],
    ["地球からの距離", "約" + Math.round(info.distanceKm).toLocaleString("ja-JP") + " km"]
  ];
  info.badges.forEach((b) => rows.push([b.label, b.desc]));
  $("specialMoonDetailInfo").innerHTML = rows.map(([dt, dd]) =>
    "<div><dt>" + escapeHtml(dt) + "</dt><dd>" + escapeHtml(dd) + "</dd></div>").join("");
  $("specialMoonDetailOrigin").textContent = info.origin +
    " 満月の呼び名は北米の先住民などに由来する伝統的な名前で、月の色が変わるわけではありません。";
  $("specialMoonDetailHighlight").textContent = info.highlight +
    " 満月は日没ごろ東の空から昇ります。当日はカメラ画面の矢印で月の方角を探してみましょう。";
  $("specialMoonList").hidden = true;
  $("specialMoonDetail").hidden = false;
  if (!keepScroll) {
    const detail = $("specialMoonDetail");
    if (detail.scrollIntoView) detail.scrollIntoView({ block: "start" });
  }
}
const btnCloseSpecialMoon = $("btnCloseSpecialMoon");
if (btnCloseSpecialMoon) {
  btnCloseSpecialMoon.addEventListener("click", () => {
    state.specialMoonDetailTime = null;
    $("specialMoonDetail").hidden = true;
    $("specialMoonList").hidden = false;
    renderSpecialMoons();
  });
}
const btnSpecialMoonCamera = $("btnSpecialMoonCamera");
if (btnSpecialMoonCamera) {
  btnSpecialMoonCamera.addEventListener("click", () => {
    setTarget("moon");
    showScreen("camera");
  });
}

/* ---------- こよみ ---------- */
function renderCalendar() {
  const { year, month } = state.calendarCursor;
  $("calendarTitle").textContent = year + "年" + (month + 1) + "月";
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const quarters = quartersInMonth(year, month);
  const quarterByDay = {};
  quarters.forEach((q) => { quarterByDay[q.date.getDate()] = q; });
  const today = new Date();

  let html = "";
  for (let i = 0; i < firstDay.getDay(); i++) {
    html += '<div class="calendar-cell is-empty"></div>';
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const noon = new Date(year, month, day, 12, 0, 0);
    const phase = moonPhase(noon);
    const q = quarterByDay[day];
    const isToday = today.getFullYear() === year && today.getMonth() === month &&
      today.getDate() === day;
    html += '<div class="calendar-cell' + (isToday ? " is-today" : "") +
      (q ? " is-quarter" : "") + '">' +
      '<div class="calendar-day">' + day + "</div>" +
      '<canvas width="30" height="30" data-elongation="' + phase.elongation.toFixed(1) + '"></canvas>' +
      '<div class="calendar-age">' + phase.age.toFixed(1) + "</div>" +
      (q ? '<div class="calendar-quarter">' + q.short + "</div>" : "") +
      "</div>";
  }
  $("calendarGrid").innerHTML = html;
  $("calendarGrid").querySelectorAll("canvas").forEach((canvas) => {
    drawMoon(canvas, Number(canvas.dataset.elongation));
  });
  $("quarterList").innerHTML = quarters.map((q) =>
    "<div><dt>" + escapeHtml(q.name) + "</dt><dd>" + fmtDateTime(q.date) + "</dd></div>"
  ).join("") || "<div><dt>節目</dt><dd>この月はありません</dd></div>";
}
$("btnPrevMonth").addEventListener("click", () => {
  const c = state.calendarCursor;
  c.month -= 1;
  if (c.month < 0) { c.month = 11; c.year -= 1; }
  renderCalendar();
});
$("btnNextMonth").addEventListener("click", () => {
  const c = state.calendarCursor;
  c.month += 1;
  if (c.month > 11) { c.month = 0; c.year += 1; }
  renderCalendar();
});

/* ---------- 記録（localStorage） ---------- */
const RECORD_KEY = "tsukishirubeRecordsV1";
function loadRecords() {
  try {
    const raw = localStorage.getItem(RECORD_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) { return []; }
}
function saveRecords(records) {
  try { localStorage.setItem(RECORD_KEY, JSON.stringify(records)); } catch (err) { /* 保存不可でも画面は続行 */ }
}
function addRecord({ target, memo, meta }) {
  const records = loadRecords();
  records.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    date: new Date().toISOString(),
    target: target,
    memo: memo || "",
    meta: meta || ""
  });
  saveRecords(records);
  renderRecords();
}
function renderRecords() {
  const records = loadRecords();
  $("recordEmpty").hidden = records.length > 0;
  $("recordList").innerHTML = records.map((r) => {
    const d = new Date(r.date);
    const icon = r.target === "月" ? "☾"
      : r.target.indexOf("流星群") !== -1 ? "☄" : "✦";
    return '<article class="record-item">' +
      '<div class="record-stamp" aria-hidden="true">' + icon + "</div>" +
      '<div class="record-main">' +
        '<div class="record-title">' + escapeHtml(r.target) + "</div>" +
        '<div class="record-date">' + d.getFullYear() + "年" + fmtDate(d) + " " + fmtTime(d) +
          (r.meta ? "・" + escapeHtml(r.meta) : "") + "</div>" +
        (r.memo ? '<p class="record-memo">' + escapeHtml(r.memo) + "</p>" : "") +
        '<div class="record-actions">' +
          '<button type="button" class="btn btn-ghost" data-edit="' + r.id + '">メモを編集</button>' +
          '<button type="button" class="btn btn-ghost btn-danger" data-delete="' + r.id + '">削除</button>' +
        "</div>" +
      "</div></article>";
  }).join("");
  $("recordList").querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => startEditRecord(btn.dataset.edit));
  });
  $("recordList").querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!window.confirm("この記録を削除しますか？")) return;
      saveRecords(loadRecords().filter((r) => r.id !== btn.dataset.delete));
      if (state.editingRecordId === btn.dataset.delete) cancelEditRecord();
      renderRecords();
      showToast("記録を削除しました。");
    });
  });
}
function startEditRecord(id) {
  const record = loadRecords().find((r) => r.id === id);
  if (!record) return;
  state.editingRecordId = id;
  $("recordTarget").value = record.target;
  $("recordMemo").value = record.memo || "";
  $("recordFormTitle").textContent = "記録を編集";
  $("recordSubmit").textContent = "変更を保存";
  $("recordCancelEdit").hidden = false;
  window.scrollTo(0, 0);
  $("recordMemo").focus();
}
function cancelEditRecord() {
  state.editingRecordId = null;
  $("recordMemo").value = "";
  $("recordFormTitle").textContent = "手動で追加";
  $("recordSubmit").textContent = "スタンプを押す";
  $("recordCancelEdit").hidden = true;
}
$("recordCancelEdit").addEventListener("click", cancelEditRecord);
$("recordForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const target = $("recordTarget").value;
  const memo = $("recordMemo").value.trim();
  if (state.editingRecordId) {
    const records = loadRecords().map((r) =>
      r.id === state.editingRecordId ? Object.assign({}, r, { target: target, memo: memo }) : r);
    saveRecords(records);
    cancelEditRecord();
    renderRecords();
    showToast("記録を保存しました。");
  } else {
    addRecord({ target: target, memo: memo, meta: "手動追加" });
    $("recordMemo").value = "";
    showToast("「" + target + "」のスタンプを押しました ✦");
  }
});
const btnEmptyGoCamera = $("btnEmptyGoCamera");
if (btnEmptyGoCamera) {
  btnEmptyGoCamera.addEventListener("click", () => {
    setTarget("moon");
    showScreen("camera");
  });
}
function buildRecordTargets() {
  $("recordTarget").innerHTML = ["月"].concat(
    CONSTELLATIONS.map((c) => c.name), METEOR_SHOWERS.map((s) => s.name))
    .map((name) => '<option value="' + escapeHtml(name) + '">' + escapeHtml(name) + "</option>")
    .join("");
}

/* ---------- ヘルプ ---------- */
const helpModal = $("helpModal");
function openHelp() { if (helpModal) helpModal.hidden = false; }
function closeHelp() { if (helpModal) helpModal.hidden = true; }
const btnHelp = $("btnHelp");
if (btnHelp) btnHelp.addEventListener("click", openHelp);
const btnHelpClose = $("btnHelpClose");
if (btnHelpClose) btnHelpClose.addEventListener("click", closeHelp);
if (helpModal) {
  helpModal.addEventListener("click", (e) => { if (e.target === helpModal) closeHelp(); });
}
const btnHelpGoCamera = $("btnHelpGoCamera");
if (btnHelpGoCamera) {
  btnHelpGoCamera.addEventListener("click", () => {
    closeHelp();
    setTarget("moon");
    showScreen("camera");
  });
}

/* ---------- 初期化 ---------- */
setCalendarTab(state.calendarTab, { keepDetail: true, remember: false });
buildChips();
buildRecordTargets();
renderTonight();
renderConstellations();
renderEvents();
renderCalendar();
renderSpecialMoons();
renderRecords();
resetDemoView();
updateGuide();
locate(false); // 取れなければ東京のまま明示表示
setInterval(() => { updateGuide(); }, 700);
setInterval(() => {
  renderTonight();
  if ($("screen-constellations").classList.contains("is-active") &&
      $("constellationDetail").hidden) renderConstellations();
  if ($("screen-calendar").classList.contains("is-active")) {
    renderEvents();
    if ($("specialMoonDetail").hidden) renderSpecialMoons();
  }
}, 60000);

}

/* =========================================================
   PWA: スプラッシュ／インストール案内／Service Worker
   （既存の初期化とは独立。失敗してもアプリ本体は動く）
   ========================================================= */
if (typeof document !== "undefined") {
  (function initPwa() {
    "use strict";

    /* ---- 起動スプラッシュを消す ---- */
    const splash = document.getElementById("splash");
    if (splash) {
      const hideSplash = () => {
        splash.classList.add("is-hidden");
        setTimeout(() => splash.remove(), 550);
      };
      // 描画が落ち着いてから短く見せて消す
      if (document.readyState === "complete") setTimeout(hideSplash, 650);
      else window.addEventListener("load", () => setTimeout(hideSplash, 650));
      setTimeout(hideSplash, 2600); // loadが来なくても必ず消す
    }

    /* ---- インストール案内 ---- */
    const INSTALL_DISMISSED_KEY = "tsukishirube-install-dismissed";
    const installCard = document.getElementById("installCard");
    const installGuide = document.getElementById("installGuide");
    const btnInstall = document.getElementById("btnInstall");
    const btnInstallClose = document.getElementById("btnInstallClose");
    let deferredInstallPrompt = null;

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true; // iOS Safari
    const ua = window.navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
    const isMobile = isIos || /Android/.test(ua);

    function installDismissed() {
      try { return localStorage.getItem(INSTALL_DISMISSED_KEY) === "1"; }
      catch (e) { return false; }
    }
    function showInstallCard() {
      if (!installCard || isStandalone || installDismissed()) return;
      installCard.hidden = false;
    }
    function hideInstallCard() {
      if (installCard) installCard.hidden = true;
    }

    if (isIos && !isStandalone) {
      // iPhone/iPadはbeforeinstallpromptが無いので手順を案内する
      if (installGuide) {
        installGuide.textContent =
          "iPhoneでは、Safariの下の共有ボタン（□に↑）→「ホーム画面に追加」で、" +
          "ホーム画面のアイコンからアプリのように全画面で起動できます。" +
          "オフラインでも月の計算・星座・こよみ・記録が使えます。" +
          "記録は、追加後にホーム画面版で付けるのがおすすめです（Safari版と保存場所が別になる場合があります）。";
      }
      showInstallCard();
    } else if (isMobile && !isStandalone) {
      if (installGuide) {
        installGuide.textContent =
          "ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」を選ぶと、" +
          "アイコンから全画面で起動できます。オフラインでも月の計算・星座・こよみ・記録が使えます。";
      }
      showInstallCard();
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault(); // ブラウザ標準のミニバーを止めて、自分のボタンで出す
      deferredInstallPrompt = event;
      if (btnInstall) btnInstall.hidden = false;
      if (installGuide) {
        installGuide.textContent =
          "インストールすると、ホーム画面のアイコンからアプリのように全画面で起動でき、" +
          "オフラインでも月の計算・星座・こよみ・記録が使えます。";
      }
      showInstallCard();
    });

    if (btnInstall) {
      btnInstall.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        try {
          const choice = await deferredInstallPrompt.userChoice;
          if (choice && choice.outcome === "accepted") hideInstallCard();
        } catch (e) { /* キャンセル時は案内を残す */ }
        deferredInstallPrompt = null;
        btnInstall.hidden = true;
      });
    }
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      hideInstallCard();
    });
    if (btnInstallClose) {
      btnInstallClose.addEventListener("click", () => {
        hideInstallCard();
        try { localStorage.setItem(INSTALL_DISMISSED_KEY, "1"); } catch (e) { /* 保存不可でも閉じる */ }
      });
    }

    /* ---- Service Worker登録と更新通知 ---- */
    const updateToast = document.getElementById("updateToast");
    const btnUpdateReload = document.getElementById("btnUpdateReload");
    const btnUpdateClose = document.getElementById("btnUpdateClose");
    let waitingWorker = null;
    let reloadingForUpdate = false;
    // 初回インストール時の controllerchange では再読み込みしない
    const hadController = "serviceWorker" in navigator &&
      !!navigator.serviceWorker.controller;

    function showUpdateToast(worker) {
      waitingWorker = worker;
      if (updateToast) updateToast.hidden = false;
    }
    if (btnUpdateReload) {
      btnUpdateReload.addEventListener("click", () => {
        if (waitingWorker) waitingWorker.postMessage({ type: "SKIP_WAITING" });
        else window.location.reload();
      });
    }
    if (btnUpdateClose) {
      btnUpdateClose.addEventListener("click", () => {
        if (updateToast) updateToast.hidden = true;
      });
    }

    if ("serviceWorker" in navigator &&
        (window.location.protocol === "https:" ||
         window.location.hostname === "localhost" ||
         window.location.hostname === "127.0.0.1")) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js", { scope: "./" })
          .then((registration) => {
            // すでに待機中の新版があれば通知（初回インストール時はcontrollerが無いので出さない）
            if (registration.waiting && navigator.serviceWorker.controller) {
              showUpdateToast(registration.waiting);
            }
            registration.addEventListener("updatefound", () => {
              const newWorker = registration.installing;
              if (!newWorker) return;
              newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                  showUpdateToast(newWorker);
                }
              });
            });
            // 起動中も定期的に更新を確認する
            setInterval(() => { registration.update().catch(() => {}); }, 60 * 60 * 1000);
            document.addEventListener("visibilitychange", () => {
              if (document.visibilityState === "visible") {
                registration.update().catch(() => {});
              }
            });
          })
          .catch(() => { /* 登録できなくても通常のWebページとして動く */ });

        navigator.serviceWorker.addEventListener("controllerchange", () => {
          // 新しい版が有効になったら自動で再読み込みして新UIに切り替える
          if (!hadController || reloadingForUpdate) return;
          reloadingForUpdate = true;
          window.location.reload();
        });
      });
    }
  })();
}
