#!/usr/bin/env node
/**
 * Build the seeded multilingual candidate set (one manifest per enabled locale).
 *
 * The seed strings are real XLIFF segments (string ids from the committed VI
 * export), several of them among the 13 live-confirmed defective VI strings.
 * Each locale gets its own directory + manifest with deterministic technical
 * checks and agent self-assessment. Nothing here is approved or uploaded.
 *
 * Usage: node scripts/localization/build-candidate-seed.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'data/localization/candidates');
const CHECK = process.argv.includes('--check');
const LANGUAGES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/localization/languages.json'), 'utf8'));
const ENABLED = (LANGUAGES.project?.targetLanguages || []).map((l) => l.websiteLocale || l.crowdinId);
const AGENT_VERSION = 'zeroera-localization-agent/seed-2026-12-10';
const SKILL_VERSIONS = {
  'zeroera-translation-intelligence': '1',
  'zeroera-vietnamese-localization': '1',
  'zeroera-game-mechanics-writing': '1',
  'zeroera-multilingual-localization': '1',
  'zeroera-terminology-governance': '1',
  'zeroera-localization-lqa': '1',
  'zeroera-translation-review': '1'
};

const SEED = [
  {
    stringId: 15117, sourceKey: 'UI.SDeck.AxeLine', file: 'StringCn_zh-Hans.textmap.json', category: 'UI',
    source: '感受战栗吧！',
    existingVi: { target: 'Hài Ảnh Miêu (Đòn Nện Mạnh gây 150 sát thương, có thể hạ gục chỉ bằng một đòn), Sứa Vuốt Hung, Bạch Tuộc.', decision: 'replace', reason: 'Live-confirmed critical defect: target belongs to a different source string.' },
    translations: {
      en: 'Tremble in fear!', vi: 'Hãy run sợ đi!', fr: 'Tremblez de peur !', de: 'Erzittert vor Furcht!',
      it: 'Trema di paura!', ja: '震え上がれ！', ko: '두려움에 떨어라!', 'pt-PT': 'Tremei de medo!',
      ru: 'Дрожите от страха!', id: 'Gemetarlah ketakutan!', th: 'จงหวาดกลัว!'
    },
    confidence: { th: 'medium', ja: 'medium', ko: 'medium', ru: 'medium' }
  },
  {
    stringId: 299, sourceKey: 'BlueprintDes.30023', file: 'StringCn_zh-Hans.textmap.json', category: 'Items',
    source: '可制作装备：高级雾霭假面。蓝图可反复使用',
    existingVi: { target: '可制作装备：高级雾霭假面。蓝图可反复使用Có thể chế tạo trang bị: Mặt Nạ Mù Sương Cao Cấp\nBản vẽ có thể tái sử dụng nhiều lần', decision: 'replace', reason: 'Live-confirmed critical defect: Chinese source prefix concatenated with the translation.' },
    translations: {
      en: 'Craftable equipment: Advanced Mist Mask. The blueprint can be reused.',
      vi: 'Trang bị có thể chế tạo: Mặt Nạ Mù Sương Cao Cấp. Bản vẽ có thể dùng lại nhiều lần.',
      fr: 'Équipement fabricable : Masque de brume avancé. Le plan est réutilisable.',
      de: 'Herstellbare Ausrüstung: Fortgeschrittene Nebelmaske. Der Bauplan ist wiederverwendbar.',
      it: 'Equipaggiamento creabile: Maschera della Nebbia Avanzata. Il progetto è riutilizzabile.',
      ja: '製作可能な装備：上級霧の仮面。設計図は繰り返し使用できます。',
      ko: '제작 가능 장비: 고급 안개 가면. 설계도는 재사용할 수 있습니다.',
      'pt-PT': 'Equipamento fabricável: Máscara de Névoa Avançada. O projeto pode ser reutilizado.',
      ru: 'Создаваемое снаряжение: продвинутая маска тумана. Чертеж можно использовать повторно.',
      id: 'Peralatan yang dapat dibuat: Topeng Kabut Lanjutan. Cetak biru dapat digunakan berulang kali.',
      th: 'อุปกรณ์ที่สร้างได้: หน้ากากหมอกขั้นสูง สามารถใช้พิมพ์เขียวซ้ำได้'
    },
    confidence: { th: 'medium', ja: 'medium', ko: 'medium', ru: 'medium' }
  },
  {
    stringId: 1775, sourceKey: 'DesRTW-5_Attack_1', file: 'StringCn_zh-Hans.textmap.json', category: 'Skills',
    source: '射出一枚扫描针，攻击11码内最近的敌人，造成攻击力50%的物理伤害，冷却2秒',
    existingVi: { target: 'Bắn ra một mũi kim quét về phía kẻ địch gần nhất trong phạm vi 1s, gây Sát Thương Vật Lý bằng 50% Tấn Công.\nCD: 2s.', decision: 'replace', reason: 'Live-confirmed major defect: range 11码 rendered as 1s.' },
    translations: {
      en: 'Fire a scanning needle at the nearest enemy within 11 m, dealing Physical DMG equal to 50% ATK. Cooldown: 2s.',
      vi: 'Bắn ra một mũi kim quét, tấn công kẻ địch gần nhất trong phạm vi 11m, gây Sát Thương Vật Lý bằng 50% Tấn Công. CD: 2s.',
      fr: "Tirez une aiguille de scan sur l'ennemi le plus proche dans un rayon de 11 m, infligeant des DGT physiques égaux à 50 % de l'ATQ. Recharge : 2 s.",
      de: 'Feuert eine Scan-Nadel auf den nächsten Gegner innerhalb von 11 m und verursacht physischen Schaden in Höhe von 50 % des ANG. Abklingzeit: 2 s.',
      it: "Lancia un ago scanner contro il nemico più vicino entro 11 m, infliggendo Danni fisici pari al 50% dell'ATT. Recupero: 2 s.",
      ja: '走査針を放ち、11m以内の最も近い敵を攻撃し、攻撃力50%の物理ダメージを与える。クールダウン2秒。',
      ko: '스캔 바늘을 발사해 11m 내 가장 가까운 적을 공격하고, 공격력 50%의 물리 피해를 입힌다. 재사용 대기시간 2초.',
      'pt-PT': 'Dispara uma agulha de varrimento contra o inimigo mais próximo num raio de 11 m, causando 50% de Dano Físico do ATQ. Recarga: 2 s.',
      ru: 'Выпускает сканирующую иглу в ближайшего врага в радиусе 11 м, нанося физический урон в размере 50% от силы атаки. Перезарядка: 2 с.',
      id: 'Menembakkan jarum pemindai ke musuh terdekat dalam jangkauan 11 m, menyebabkan kerusakan Fisik sebesar 50% ATK. Cooldown: 2 detik.',
      th: 'ยิงเข็มสแกนใส่ศัตรูที่ใกล้ที่สุดในระยะ 11 เมตร สร้างความเสียหายกายภาพ 50% ของพลังโจมตี คูลดาวน์ 2 วินาที'
    },
    confidence: { th: 'medium', ja: 'medium', ko: 'medium', ru: 'medium' }
  },
  {
    stringId: 1123, sourceKey: 'CookLevelUpgrade_Des', file: 'StringCn_zh-Hans.textmap.json', category: 'System',
    source: '解锁{0}级<sprite name=icon_personalskills_3_2>烹饪配方',
    existingVi: { target: 'Mở khóa công thức nấu ăn <sprite name=icon_personalskills_3_2> cấp 0', decision: 'replace', reason: 'Live-confirmed critical defect: placeholder {0} lost (literal 0 shown).' },
    translations: {
      en: 'Unlocks level {0} <sprite name=icon_personalskills_3_2> cooking recipes',
      vi: 'Mở khóa công thức nấu ăn cấp {0} <sprite name=icon_personalskills_3_2>',
      fr: 'Débloque les recettes de cuisine de niveau {0} <sprite name=icon_personalskills_3_2>',
      de: 'Schaltet Kochrezepte der Stufe {0} frei <sprite name=icon_personalskills_3_2>',
      it: 'Sblocca le ricette di cucina di livello {0} <sprite name=icon_personalskills_3_2>',
      ja: '{0}レベルの<sprite name=icon_personalskills_3_2>料理レシピを解放',
      ko: '{0}레벨 <sprite name=icon_personalskills_3_2> 요리 레시피 해금',
      'pt-PT': 'Desbloqueia receitas de culinária de nível {0} <sprite name=icon_personalskills_3_2>',
      ru: 'Открывает кулинарные рецепты уровня {0} <sprite name=icon_personalskills_3_2>',
      id: 'Membuka resep masak level {0} <sprite name=icon_personalskills_3_2>',
      th: 'ปลดล็อกสูตรอาหารระดับ {0} <sprite name=icon_personalskills_3_2>'
    },
    confidence: { th: 'medium', ja: 'medium', ko: 'medium', ru: 'medium' }
  },
  {
    stringId: 25381, sourceKey: 'Buff.json#0.Comment', file: 'ScarletTide-ZeroEra-GameTables/Buff.json', category: 'Buffs',
    source: '爬塔·加攻:己方全体攻击+5%(整场)',
    existingVi: { target: 'Leo tháp · Tăng sát thương: Tăng 5% sát thương cho toàn đội (toàn trận)', decision: 'replace', reason: 'Potential semantic drift: source increases ATK, existing target says damage. Needs review before change.' },
    translations: {
      en: 'Tower climb · ATK up: all allies ATK +5% (whole battle)',
      vi: 'Leo tháp · Tăng công: toàn bộ đồng minh +5% Tấn Công (cả trận)',
      fr: 'Montée de tour · ATQ en hausse : ATQ de tous les alliés +5 % (combat entier)',
      de: 'Turmaufstieg · ANG erhöht: ANG aller Verbündeten +5 % (gesamter Kampf)',
      it: 'Scalata della torre · ATT aumentato: ATT di tutti gli alleati +5% (intera battaglia)',
      ja: '塔登り・攻撃力アップ：味方全体の攻撃力+5%（戦闘中）',
      ko: '탑 등반 · 공격력 증가: 아군 전체 공격력 +5% (전투 전체)',
      'pt-PT': 'Subida da torre · ATQ aumentado: ATQ de todos os aliados +5% (combate inteiro)',
      ru: 'Подъем по башне · Атака +: сила атаки всех союзников +5% (на весь бой)',
      id: 'Panjat menara · Serangan naik: ATK semua sekutu +5% (seluruh pertempuran)',
      th: 'ปีนหอคอย · พลังโจมตีเพิ่ม: พลังโจมตีของฝ่ายเรา +5% (ตลอดการต่อสู้)'
    },
    confidence: { th: 'medium', ja: 'medium', ko: 'medium', ru: 'medium' }
  },
  {
    stringId: 145, sourceKey: 'AvgSummary.3002bb', file: 'StringCn_zh-Hans.textmap.json', category: 'Story',
    source: '靠港前，奥普雷和医疗5号向大家介绍维多利亚：这是诺瓦帝国的盟友，也是历任领航者上任后的第一站。防卫3号刚讲完四个城区和宫宴的安排，雷达就发出了灾祸预警。',
    existingVi: { target: '：', decision: 'replace', reason: 'Live-confirmed critical defect: catastrophic truncation (target is only a colon).' },
    translations: {
      en: 'Before docking, Opray and RTW-5 introduced Victoria to everyone: an ally of the Nova Empire and the first stop for every Navigator after taking office. KPW-3 had just finished outlining the four districts and the palace banquet when the radar sounded a disaster warning.',
      vi: 'Trước khi cập cảng, Opray và RTW-5 giới thiệu Victoria với mọi người: đây là đồng minh của Đế Quốc Nova, đồng thời là điểm dừng đầu tiên của mỗi Người Dẫn Lối sau khi nhậm chức. RPW-3 vừa trình bày xong kế hoạch cho bốn khu vực và yến tiệc cung đình thì radar phát ra cảnh báo tai họa.',
      fr: "Avant l'accostage, Opray et RTW-5 présentèrent Victoria à tous : c'est une alliée de l'Empire Nova et la première étape de chaque Navigateur après sa prise de fonction. KPW-3 venait de terminer l'exposé sur les quatre quartiers et le banquet du palais quand le radar lança une alerte de catastrophe.",
      de: 'Vor dem Anlegen stellten Opray und RTW-5 allen Victoria vor: ein Verbündeter des Nova-Imperiums und die erste Station jedes Navigators nach seinem Amtsantritt. KPW-3 hatte gerade die Pläne für die vier Bezirke und das Palastbankett erklärt, als das Radar eine Katastrophenwarnung ausgab.',
      it: "Prima dell'attracco, Opray e RTW-5 presentarono Victoria a tutti: è un'alleata dell'Impero Nova e la prima tappa di ogni Navigatore dopo l'insediamento. KPW-3 aveva appena finito di spiegare i quattro distretti e il banchetto di palazzo quando il radar lanciò un allarme di catastrofe.",
      ja: '寄港前に、オプライとRTW-5が全員にヴィクトリアを紹介した。ノヴァ帝国の同盟国であり、歴代ナビゲーターが就任後に最初に立ち寄る場所でもある。KPW-3が四つの街区と宮廷晩餐の段取りを説明し終えたところで、レーダーが災厄警報を発した。',
      ko: '정박 전, 오프레이와 RTW-5가 모두에게 빅토리아를 소개했다. 노바 제국의 동맹이자 역대 내비게이터가 취임 후 처음 들르는 곳이다. KPW-3가 네 구역과 궁정 연회 일정을 막 설명을 마쳤을 때, 레이더가 재앙 경보를 울렸다.',
      'pt-PT': 'Antes de atracar, Opray e RTW-5 apresentaram Victoria a todos: é uma aliada do Império Nova e a primeira paragem de cada Navegador após tomar posse. KPW-3 tinha acabado de explicar os quatro distritos e o banquete do palácio quando o radar emitiu um alerta de catástrofe.',
      ru: 'Перед швартовкой Опрай и RTW-5 представили всем Викторию: это союзник Новой империи и первая остановка каждого Навигатора после вступления в должность. KPW-3 только что закончил рассказ о четырёх районах и дворцовом банкете, когда радар выдал предупреждение о катастрофе.',
      id: 'Sebelum bersandar, Opray dan RTW-5 memperkenalkan Victoria kepada semua orang: sekutu Kekaisaran Nova dan persinggahan pertama setiap Navigator setelah dilantik. KPW-3 baru saja selesai menjelaskan empat distrik dan jamuan istana ketika radar mengeluarkan peringatan bencana.',
      th: 'ก่อนเทียบท่า ออเพรย์และ RTW-5 ได้แนะนำวิกตอเรียให้ทุกคนรู้จัก: เธอเป็นพันธมิตรของจักรวรรดิโนวา และเป็นจุดแวะแรกของผู้นำทางทุกคนหลังเข้ารับตำแหน่ง KPW-3 เพิ่งอธิบายแผนสี่เขตและงานเลี้ยงพระราชวังจบ ระบบเรดาร์ก็ส่งสัญญาณเตือนภัยพิบัติ'
    },
    confidence: { th: 'low', ja: 'medium', ko: 'medium', ru: 'medium', fr: 'high', de: 'medium', it: 'high', 'pt-PT': 'high', en: 'high', vi: 'high', id: 'medium' }
  }
];

const PLACEHOLDER_RE = /\{[A-Za-z0-9_]+\}|%[sdif]|<[^>]+>/g;



const HAN_RE = /[\u4e00-\u9fff]/;

function placeholders(text) {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[0]).sort();
}
function digits(text, { normalizeDecimals = false } = {}) {
  const stripped = text.replace(PLACEHOLDER_RE, ' ');
  // Vietnamese and other comma-decimal locales write 2,5 where the source has 2.5.
  const normalized = normalizeDecimals ? stripped.replace(/(\d),(\d)/g, '$1.$2') : stripped;
  return [...normalized.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]).sort();
}

function technicalChecks(source, target, locale = 'en') {
  const findings = [];
  const srcPh = placeholders(source);
  const tgtPh = placeholders(target);
  if (JSON.stringify(srcPh) !== JSON.stringify(tgtPh)) findings.push({ rule: 'TECH-001', severity: 'critical', detail: `placeholders ${JSON.stringify(srcPh)} vs ${JSON.stringify(tgtPh)}` });
  const srcDigits = digits(source);
  const tgtDigits = digits(target, { normalizeDecimals: true });
  for (const d of srcDigits) if (!tgtDigits.includes(d)) findings.push({ rule: 'TECH-002', severity: 'critical', detail: `missing digit ${d}` });
  if (locale !== 'ja' && HAN_RE.test(target)) findings.push({ rule: 'TECH-003', severity: 'major', detail: 'Han characters in target' });
  if (target.trim() === '') findings.push({ rule: 'TECH-005', severity: 'critical', detail: 'empty target' });
  if (target.trim() === source.trim()) findings.push({ rule: 'TECH-004', severity: 'critical', detail: 'target equals source' });
  return findings;
}

const VI_CORRECTIONS = [
  {
    stringId: 833, sourceKey: 'CabinLine.Text.3004007', file: 'StringCn_zh-Hans.textmap.json',
    source: '充电中……电量百分之六十三……领航者，晚安。',
    existingTarget: 'Đang sạc... Dung lượng pin còn 62%... Người Dẫn Lối, chúc ngủ ngon.',
    defect: 'Numeric error: source 63%, target 62%.',
    candidate: 'Đang sạc…… Pin còn 63%…… Người Dẫn Lối, chúc ngủ ngon.'
  },
  {
    stringId: 15575, sourceKey: 'UI.SDeck.Desc.Serval7', file: 'StringCn_zh-Hans.textmap.json',
    source: '放下 {0} 秒后潜伏（半透明、不挡路、选不中、范围打不到）。第一个走进他这一格的敌人触发闪身背刺：周围 {1} 格内所有敌人各 {2}，然后现身变成普通近战。',
    existingTarget: 'Sau khi được triển khai 0 giây, ... gây 2 sát thương ... phạm vi 1 ô ...',
    defect: 'Placeholders {0},{1},{2} replaced by literal values; values swapped.',
    candidate: 'Sau {0} giây kể từ khi được đặt xuống, Serval sẽ ẩn nấp (bán trong suốt, không cản đường, không thể bị chọn làm mục tiêu, không thể bị đánh trúng bởi đòn đánh diện rộng). Kẻ địch đầu tiên bước vào ô của Serval sẽ kích hoạt đòn đâm lén: gây {2} sát thương lên mọi kẻ địch trong {1} ô xung quanh, sau đó Serval hiện ra và trở thành cận chiến thường.'
  },
  {
    stringId: 1345, sourceKey: 'CraftLevelUpgrade_Des', file: 'StringCn_zh-Hans.textmap.json',
    source: '解锁{0}级<sprite name=icon_personalskills_4_2>制造配方',
    existingTarget: 'Mở khóa công thức nấu ăn <sprite name=icon_personalskills_4_2> cấp 0',
    defect: 'Placeholder {0} lost; says cooking recipe for a crafting recipe.',
    candidate: 'Mở khóa công thức chế tạo cấp {0} <sprite name=icon_personalskills_4_2>'
  },
  {
    stringId: 1535, sourceKey: 'CropLevelUpgrade_Des', file: 'StringCn_zh-Hans.textmap.json',
    source: '解锁{0}级<sprite name=icon_personalskills_2_2>作物种',
    existingTarget: 'Mở khóa giống cây trônf <sprite name=icon_personalskills_2_2> cấp 0',
    defect: 'Placeholder {0} lost; spelling error trônf.',
    candidate: 'Mở khóa giống cây trồng cấp {0} <sprite name=icon_personalskills_2_2>'
  },
  {
    stringId: 1815, sourceKey: 'DesRydon_Ultimate_2', file: 'StringCn_zh-Hans.textmap.json',
    source: '回想全体友方过去5秒受到的伤害，每人立即恢复其中的25%（至少恢复攻击力110%），之后5秒内每秒再恢复攻击力25%的生命',
    existingTarget: '...trong 3 giây vừa qua...',
    defect: 'Lookback duration 5s rendered as 3s.',
    candidate: 'Ghi nhớ sát thương mà toàn bộ đồng minh đã nhận trong 5 giây qua, mỗi người lập tức hồi 25% lượng sát thương đó (tối thiểu bằng 110% Tấn Công), sau đó trong 5 giây tiếp theo mỗi giây hồi thêm HP bằng 25% Tấn Công.'
  },
  {
    stringId: 1817, sourceKey: 'DesRydon_Ultimate_3', file: 'StringCn_zh-Hans.textmap.json',
    source: '回想全体友方过去5秒受到的伤害，每人立即恢复其中的30%（至少恢复攻击力120%），之后5秒内每秒再恢复攻击力30%的生命',
    existingTarget: '...trong 3 giây vừa qua...',
    defect: 'Lookback duration 5s rendered as 3s.',
    candidate: 'Ghi nhớ sát thương mà toàn bộ đồng minh đã nhận trong 5 giây qua, mỗi người lập tức hồi 30% lượng sát thương đó (tối thiểu bằng 120% Tấn Công), sau đó trong 5 giây tiếp theo mỗi giây hồi thêm HP bằng 30% Tấn Công.'
  },
  {
    stringId: 1889, sourceKey: 'DesSeverin_Ultimate_4', file: 'StringCn_zh-Hans.textmap.json',
    source: '倒流之沙发动，全场敌人定格2.5秒，定格期间敌人受到西维林的伤害提高20%；然后对每个敌人各炸一次血爆，造成攻击力150%的法术伤害；花掉全部血焰，每层再造成攻击力20%的法术伤害；血爆后点燃每个敌人，每秒造成攻击力20%的法术伤害，持续4秒',
    existingTarget: '...gây Sát Thương Phép bằng 125% Tấn Công...',
    defect: 'Damage error: source 150%, target 125%.',
    candidate: 'Kích hoạt Dòng Cát Hồi Chuyển, đóng băng toàn bộ kẻ địch trên chiến trường trong 2,5 giây; trong thời gian đó sát thương Severin gây lên chúng tăng 20%. Sau đó, mỗi kẻ địch chịu một vụ nổ máu, gây Sát Thương Phép bằng 150% Tấn Công; tiêu hao toàn bộ Huyết Diễm, mỗi tầng gây thêm Sát Thương Phép bằng 20% Tấn Công; sau vụ nổ, thiêu đốt từng kẻ địch, gây Sát Thương Phép bằng 20% Tấn Công mỗi giây trong 4 giây.'
  }
].map((row) => {
  const findings = technicalChecks(row.source, row.candidate, 'vi');
  return {
    ...row,
    locale: 'vi',
    kind: 'correction-of-approved-defect',
    lqa: { findings, technical: findings.length ? 'FAIL' : 'PASS' },
    reviewStatus: 'pending-human-review',
    revisionHistory: [{ revision: 1, at: '2026-12-10T00:00:00.000Z', by: AGENT_VERSION, decision: 'created', reason: 'Batch-2 correction of a live-confirmed defect.' }]
  };
});

const LOCALE_NAMES = Object.fromEntries((LANGUAGES.project?.targetLanguages || []).map((l) => [l.websiteLocale || l.crowdinId, l.name]));
const files = new Map();
let totalCandidates = 0;

for (const locale of ENABLED) {
  const candidates = SEED.map((seed) => {
    const text = seed.translations[locale];
    if (text === undefined) throw new Error(`missing ${locale} translation for ${seed.sourceKey}`);
    const findings = technicalChecks(seed.source, text, locale);
    const confidence = seed.confidence[locale] || 'high';
    const technicalIntegrity = Math.max(0, 10 - findings.filter((f) => f.severity === 'critical').length * 5 - findings.filter((f) => f.severity === 'major').length * 2);
    const mechanicalAccuracy = Math.max(0, 25 - findings.filter((f) => f.rule.startsWith('TECH-00') && ['TECH-001', 'TECH-002', 'TECH-004', 'TECH-005'].includes(f.rule)).length * 8);
    const authored = confidence === 'high' ? { semanticAccuracy: 28, linguisticNaturalness: 18, terminologyConsistency: 14 } :
      confidence === 'medium' ? { semanticAccuracy: 26, linguisticNaturalness: 15, terminologyConsistency: 12 } :
        { semanticAccuracy: 23, linguisticNaturalness: 12, terminologyConsistency: 10 };
    const total = authored.semanticAccuracy + mechanicalAccuracy + authored.linguisticNaturalness + authored.terminologyConsistency + technicalIntegrity;
    const band = findings.some((f) => f.severity === 'critical') || total < 80 ? 'reject' : total < 90 ? 'revision' : total < 95 ? 'review' : 'high-quality';
    totalCandidates += 1;
    return {
      stringId: seed.stringId,
      sourceKey: seed.sourceKey,
      file: seed.file,
      category: seed.category,
      source: seed.source,
      locale,
      candidate: text,
      contextRefs: ['data/localization/intelligence/source-context/index.json', 'data/localization/intelligence/translation-memory/vi.jsonl'],
      tmMatches: [],
      terminologyDecisions: [],
      modelVersion: AGENT_VERSION,
      skillVersions: SKILL_VERSIONS,
      lqa: {
        layers: {
          semantic: { status: 'SELF-ASSESSED', score: authored.semanticAccuracy },
          linguistic: { status: 'SELF-ASSESSED', score: authored.linguisticNaturalness },
          terminology: { status: 'SELF-ASSESSED', score: authored.terminologyConsistency },
          mechanical: { status: findings.some((f) => ['TECH-001', 'TECH-002', 'TECH-004', 'TECH-005'].includes(f.rule)) ? 'FAIL' : 'PASS', score: mechanicalAccuracy },
          technical: { status: findings.length ? 'FAIL' : 'PASS', score: technicalIntegrity }
        },
        findings,
        total,
        band
      },
      confidence,
      reviewStatus: 'pending-human-review',
      revisionHistory: [{ revision: 1, at: '2026-12-10T00:00:00.000Z', by: AGENT_VERSION, decision: 'created', reason: 'Seed candidate batch.' }],
      existing: locale === 'vi' ? seed.existingVi : null
    };
  });
  const checksum = createHash('sha256').update(candidates.map((c) => `${c.stringId}:${c.sourceKey}`).join('\n')).digest('hex');
  const corrections = locale === 'vi' ? VI_CORRECTIONS : undefined;
  files.set(`${locale}/candidates.json`, JSON.stringify({
    schemaVersion: 1,
    locale,
    languageName: LOCALE_NAMES[locale] || locale,
    sourceLanguage: 'zh-CN',
    description: 'Seeded candidate set produced by the ZeroERA localization skills. Not approved, not uploaded. Technical layers are computed; semantic/linguistic/terminology layers are agent self-assessment pending human/native review.',
    generatedBy: 'scripts/localization/build-candidate-seed.mjs',
    candidates,
    ...(corrections ? { corrections } : {})
  }, null, 2) + '\n');
  files.set(`${locale}/manifest.json`, JSON.stringify({
    schemaVersion: 1,
    locale,
    batchId: `seed-${checksum.slice(0, 12)}`,
    keys: candidates.map((c) => c.sourceKey),
    sourceKeysChecksum: checksum,
    status: 'seed-complete-full-retranslation-pending',
    candidateCount: candidates.length,
    bands: candidates.reduce((acc, c) => { acc[c.lqa.band] = (acc[c.lqa.band] || 0) + 1; return acc; }, {}),
    technicalFailures: candidates.filter((c) => c.lqa.findings.length).length,
    correctionCount: corrections ? corrections.length : 0,
    correctionTechnicalFailures: corrections ? corrections.filter((c) => c.lqa.findings.length).length : 0,
    completedAt: '2026-12-10T00:00:00.000Z'
  }, null, 2) + '\n');
}
files.set('manifest.json', JSON.stringify({
  schemaVersion: 1,
  description: 'Index of per-locale candidate sets. enabledLocales is read from the Crowdin-backed registry, never hardcoded.',
  sourceLanguage: 'zh-CN',
  enabledLocales: ENABLED,
  localesWithSeed: [...new Set(ENABLED)],
  totalSeedCandidates: totalCandidates,
  fullRetranslationStatus: 'in-progress',
  notes: 'Seed batch only (6 representative strings per locale). Full 10,396-key retranslation requires continued batch execution; see docs/localization/retranslation/progress-report.md.'
}, null, 2) + '\n');

let drift = 0;
for (const [rel, text] of files) {
  const file = path.join(OUT, rel);
  if (CHECK) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { console.error(`DRIFT ${rel}`); drift += 1; }
    continue;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
if (!CHECK) {
  console.log(`wrote ${files.size} candidate files for ${ENABLED.length} locales (${totalCandidates} seed candidates)`);
} else if (drift) {
  process.exitCode = 1;
} else {
  console.log('candidate seed up to date');
}
