/**
 * Quiz Dash deck schema, validation, JSON import/export, and starter decks in code (GAME-0012 §7).
 * Starter decks work offline and even before D1 migration 031_quiz_dash_decks.sql is applied.
 */

export type QuizDifficulty = 'easy' | 'normal' | 'hard';
export type QuizQuestionType = 'choice' | 'truefalse';
export type LocalizedText = { th?: string; en?: string };

export interface QuizAnswer {
  text: LocalizedText;
  correct: boolean;
}

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  prompt: LocalizedText;
  image?: string | null;
  story?: LocalizedText | null;
  answers: QuizAnswer[];
  timeSec?: number | null;
  explain?: LocalizedText | null;
  difficulty: QuizDifficulty;
}

export interface QuizDeck {
  id: string;
  title: LocalizedText;
  theme: string;
  tags: string[];
  questions: QuizQuestion[];
  hidden?: boolean;
  isStarter?: boolean;
}

export const DECK_ID_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;

const hasText = (t: unknown): boolean => {
  if (!t || typeof t !== 'object') return false;
  const o = t as LocalizedText;
  return Boolean((typeof o.th === 'string' && o.th.trim()) || (typeof o.en === 'string' && o.en.trim()));
};

export function pickText(t: LocalizedText | null | undefined, locale: 'th' | 'en'): string {
  if (!t) return '';
  if (locale === 'en') return (t.en && t.en.trim()) || (t.th && t.th.trim()) || '';
  return (t.th && t.th.trim()) || (t.en && t.en.trim()) || '';
}

export function validateQuestion(q: unknown, index = 0): string[] {
  const prefix = `questions[${index}]`;
  if (!q || typeof q !== 'object') return [`${prefix}: must be an object`];
  const item = q as Record<string, unknown>;
  const errors: string[] = [];

  if (typeof item.id !== 'string' || !item.id.trim()) errors.push(`${prefix}.id: required`);
  if (item.type !== 'choice' && item.type !== 'truefalse') errors.push(`${prefix}.type: must be choice or truefalse`);
  if (!hasText(item.prompt)) errors.push(`${prefix}.prompt: text required`);
  if (item.difficulty !== 'easy' && item.difficulty !== 'normal' && item.difficulty !== 'hard') {
    errors.push(`${prefix}.difficulty: must be easy, normal, or hard`);
  }
  if (item.timeSec !== undefined && item.timeSec !== null) {
    const n = Number(item.timeSec);
    if (!Number.isInteger(n) || n < 5 || n > 120) errors.push(`${prefix}.timeSec: integer 5..120`);
  }

  if (!Array.isArray(item.answers)) {
    errors.push(`${prefix}.answers: must be an array`);
  } else {
    const min = 2;
    const max = item.type === 'truefalse' ? 2 : 4;
    if (item.answers.length < min || item.answers.length > max) {
      errors.push(`${prefix}.answers: need ${min}..${max} options`);
    }
    let correctCount = 0;
    item.answers.forEach((a, i) => {
      if (!a || typeof a !== 'object') {
        errors.push(`${prefix}.answers[${i}]: must be an object`);
        return;
      }
      const ans = a as Record<string, unknown>;
      if (!hasText(ans.text)) errors.push(`${prefix}.answers[${i}].text: required`);
      if (ans.correct === true) correctCount += 1;
    });
    if (correctCount !== 1) errors.push(`${prefix}.answers: must have exactly 1 correct answer (found ${correctCount})`);
  }
  return errors;
}

export function validateDeck(deck: unknown): string[] {
  if (!deck || typeof deck !== 'object') return ['deck: must be an object'];
  const d = deck as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof d.id !== 'string' || !DECK_ID_RE.test(d.id)) {
    errors.push('id: lowercase letters, digits, _ or - (2..64 chars)');
  }
  if (!hasText(d.title)) errors.push('title: text required');
  if (typeof d.theme !== 'string' || !d.theme.trim()) errors.push('theme: required');
  if (!Array.isArray(d.questions) || d.questions.length < 1 || d.questions.length > 200) {
    errors.push('questions: need 1..200 questions');
  } else {
    const seen = new Set<string>();
    d.questions.forEach((q, idx) => {
      errors.push(...validateQuestion(q, idx));
      const qid = (q as Record<string, unknown>)?.id;
      if (typeof qid === 'string' && qid.trim()) {
        if (seen.has(qid)) errors.push(`questions[${idx}].id: duplicate id "${qid}"`);
        seen.add(qid);
      }
    });
  }
  return errors;
}

export function exportDeckJson(deck: QuizDeck): string {
  const clean: QuizDeck = {
    id: deck.id,
    title: deck.title,
    theme: deck.theme || 'lab',
    tags: Array.isArray(deck.tags) ? deck.tags : [],
    questions: deck.questions,
  };
  return JSON.stringify(clean, null, 2);
}

export function importDeckJson(raw: string): { ok: true; deck: QuizDeck } | { ok: false; errors: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ['Invalid JSON syntax'] };
  }
  const errors = validateDeck(parsed);
  if (errors.length) return { ok: false, errors };
  const d = parsed as QuizDeck;
  return {
    ok: true,
    deck: {
      id: d.id,
      title: d.title,
      theme: d.theme || 'lab',
      tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
      questions: d.questions,
    },
  };
}

export const STARTER_DECKS: readonly QuizDeck[] = [
  {
    id: 'quiz-dash-family-01',
    title: { th: 'เรื่องเล่าในบ้านย่า', en: "Stories at Grandma's" },
    theme: 'lab',
    tags: ['family', 'home'],
    isStarter: true,
    questions: [
      {
        id: 'fam-q1',
        type: 'choice',
        prompt: { th: 'เวลาไฟดับตอนค่ำที่บ้านย่า ของชิ้นไหนช่วยให้ห้องนั่งเล่นสว่างขึ้นได้ทันที?', en: 'When the lights go out at dusk, which item brightens the living room right away?' },
        answers: [
          { text: { th: 'โคมไฟตะเกียง', en: 'Lantern' }, correct: true },
          { text: { th: 'หมอนอิง', en: 'Cushion' }, correct: false },
          { text: { th: 'ปฏิทินแขวนผนัง', en: 'Wall calendar' }, correct: false },
          { text: { th: 'ไม้กวาดดอกหญ้า', en: 'Broom' }, correct: false },
        ],
        explain: { th: 'โคมไฟตะเกียงให้แสงอุ่นและวางกลางวงได้สะดวก', en: 'A lantern casts warm light right in the middle of the circle.' },
        difficulty: 'easy',
      },
      {
        id: 'fam-q2',
        type: 'choice',
        prompt: { th: 'เสียงนาฬิกาแขวนผนังตอนเที่ยงตรงจะตีบอกเวลากี่ครั้ง?', en: 'How many times does a traditional wall clock chime at noon?' },
        answers: [
          { text: { th: '6 ครั้ง', en: '6 times' }, correct: false },
          { text: { th: '10 ครั้ง', en: '10 times' }, correct: false },
          { text: { th: '12 ครั้ง', en: '12 times' }, correct: true },
          { text: { th: '24 ครั้ง', en: '24 times' }, correct: false },
        ],
        explain: { th: 'นาฬิกาหน้าปัด 12 ชั่วโมงจะตี 12 ครั้งตอนเที่ยงตรง', en: 'A 12-hour clock strikes 12 times at noon.' },
        difficulty: 'easy',
      },
      {
        id: 'fam-q3',
        type: 'truefalse',
        prompt: { th: 'การช่วยกันพับผ้าหลังซักเสร็จช่วยให้เก็บเข้าตู้ได้เรียบร้อยและประหยัดพื้นที่', en: 'Folding laundry together helps keep closets tidy and saves space.' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: true },
          { text: { th: 'ผิด', en: 'False' }, correct: false },
        ],
        explain: { th: 'ผ้าที่พับเรียบร้อยเรียงซ้อนได้เป็นระเบียบและหยิบใช้ง่าย', en: 'Folded clothes stack neatly and are easy to find.' },
        difficulty: 'easy',
      },
      {
        id: 'fam-q4',
        type: 'choice',
        prompt: { th: 'ของชิ้นใดต่อไปนี้มักเก็บไว้ในอัลบั้มเพื่อดูย้อนความทรงจำของครอบครัว?', en: 'Which of these is usually kept in an album to revisit family memories?' },
        answers: [
          { text: { th: 'รูปถ่ายเก่า', en: 'Old photographs' }, correct: true },
          { text: { th: 'ใบเสร็จค่าน้ำ', en: 'Water bill' }, correct: false },
          { text: { th: 'ถุงพลาสติก', en: 'Plastic bags' }, correct: false },
          { text: { th: 'ฝาขวดน้ำ', en: 'Bottle caps' }, correct: false },
        ],
        explain: { th: 'อัลบั้มรูปช่วยเก็บรักษาภาพความทรงจำให้ไม่ซีดจาง', en: 'Photo albums protect cherished pictures for years.' },
        difficulty: 'easy',
      },
      {
        id: 'fam-q5',
        type: 'choice',
        prompt: { th: 'ก่อนออกจากบ้านทุกครั้ง ควรตรวจเช็กสิ่งใดเพื่อความปลอดภัยมากที่สุด?', en: 'Before leaving the house, what is most important to check for safety?' },
        answers: [
          { text: { th: 'ปิดแก๊ส ถอดปลั๊ก และล็อกประตู', en: 'Turn off stove, unplug, lock doors' }, correct: true },
          { text: { th: 'เปิดพัดลมทิ้งไว้ทุกห้อง', en: 'Leave every fan running' }, correct: false },
          { text: { th: 'เปิดหน้าต่างให้กว้างที่สุด', en: 'Open every window wide' }, correct: false },
          { text: { th: 'วางกุญแจไว้หน้าบ้าน', en: 'Leave the keys outside' }, correct: false },
        ],
        explain: { th: 'การปิดแก๊ส ถอดปลั๊กเครื่องใช้ไฟฟ้า และล็อกประตูช่วยป้องกันอุบัติเหตุ', en: 'Checking stove, plugs, and locks prevents accidents.' },
        difficulty: 'normal',
      },
      {
        id: 'fam-q6',
        type: 'choice',
        prompt: { th: 'เดือนกุมภาพันธ์ในปีอธิกสุรทิน (Leap Year) มีกี่วัน?', en: 'How many days does February have in a leap year?' },
        answers: [
          { text: { th: '28 วัน', en: '28 days' }, correct: false },
          { text: { th: '29 วัน', en: '29 days' }, correct: true },
          { text: { th: '30 วัน', en: '30 days' }, correct: false },
          { text: { th: '31 วัน', en: '31 days' }, correct: false },
        ],
        explain: { th: 'ทุก 4 ปีจะมีวันเพิ่มขึ้นมาในเดือนกุมภาพันธ์เป็น 29 วัน', en: 'Leap years add one extra day to February, making 29.' },
        difficulty: 'normal',
      },
      {
        id: 'fam-q7',
        type: 'truefalse',
        prompt: { th: 'หนึ่งสัปดาห์มี 8 วัน', en: 'There are 8 days in one week.' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: false },
          { text: { th: 'ผิด', en: 'False' }, correct: true },
        ],
        explain: { th: 'หนึ่งสัปดาห์มี 7 วัน ตั้งแต่วันอาทิตย์ถึงวันเสาร์', en: 'A week has 7 days, Sunday through Saturday.' },
        difficulty: 'easy',
      },
      {
        id: 'fam-q8',
        type: 'choice',
        prompt: { th: 'ถ้าอยากให้ต้นไม้ในกระถางริมระเบียงเติบโตดี ควรรดน้ำเวลาใดเหมาะที่สุด?', en: 'When is the best time to water potted plants on the porch?' },
        answers: [
          { text: { th: 'ช่วงเช้าหรือเย็นแดดอ่อน', en: 'Early morning or cool evening' }, correct: true },
          { text: { th: 'ตอนเที่ยงแดดจัดที่สุด', en: 'High noon under harsh sun' }, correct: false },
          { text: { th: 'เดือนละครั้งพอ', en: 'Once a month only' }, correct: false },
          { text: { th: 'ใช้น้ำร้อนรด', en: 'Use boiling water' }, correct: false },
        ],
        explain: { th: 'ช่วงเช้าหรือเย็นน้ำระเหยช้า รากดูดซึมน้ำได้ดี', en: 'Less water evaporates in the morning or evening.' },
        difficulty: 'normal',
      },
      {
        id: 'fam-q9',
        type: 'choice',
        prompt: { th: 'ถ้าบ้านหนึ่งมีผู้ใหญ่ 3 คน และเด็ก 4 คน ทุกคนมีรองเท้าคนละ 1 คู่ จะมีรองเท้าทั้งหมดกี่ข้าง?', en: 'If a home has 3 adults and 4 kids, each with 1 pair of shoes, how many individual shoes is that?' },
        answers: [
          { text: { th: '7 ข้าง', en: '7 shoes' }, correct: false },
          { text: { th: '12 ข้าง', en: '12 shoes' }, correct: false },
          { text: { th: '14 ข้าง', en: '14 shoes' }, correct: true },
          { text: { th: '16 ข้าง', en: '16 shoes' }, correct: false },
        ],
        explain: { th: 'ทั้งหมด 7 คน คนละ 2 ข้าง เท่ากับ 7 × 2 = 14 ข้าง', en: '7 people × 2 shoes each = 14 individual shoes.' },
        difficulty: 'hard',
      },
      {
        id: 'fam-q10',
        type: 'choice',
        prompt: { th: 'ทิศตรงข้ามกับทิศตะวันออกเฉียงเหนือคือทิศใด?', en: 'What direction is directly opposite Northeast?' },
        answers: [
          { text: { th: 'ทิศตะวันตกเฉียงใต้', en: 'Southwest' }, correct: true },
          { text: { th: 'ทิศตะวันตกเฉียงเหนือ', en: 'Northwest' }, correct: false },
          { text: { th: 'ทิศตะวันออกเฉียงใต้', en: 'Southeast' }, correct: false },
          { text: { th: 'ทิศใต้', en: 'South' }, correct: false },
        ],
        explain: { th: 'ตรงข้ามเหนือคือใต้ และตรงข้ามตะวันออกคือตะวันตก จึงเป็นตะวันตกเฉียงใต้', en: 'Opposite North is South, opposite East is West → Southwest.' },
        difficulty: 'hard',
      },
    ],
  },
  {
    id: 'quiz-dash-kitchen-01',
    title: { th: 'ครัวหอมบ้านเรา', en: "Grandma's Kitchen" },
    theme: 'lab',
    tags: ['food', 'kitchen'],
    isStarter: true,
    questions: [
      {
        id: 'kit-q1',
        type: 'choice',
        prompt: { th: 'วัตถุดิบหลักที่ทำให้ผัดกะเพรามีกลิ่นหอมเฉพาะตัวคือข้อใด?', en: 'Which herb gives Pad Kra Pao its signature aroma?' },
        answers: [
          { text: { th: 'ใบกะเพรา', en: 'Holy basil' }, correct: true },
          { text: { th: 'ผักกาดขาว', en: 'Napa cabbage' }, correct: false },
          { text: { th: 'แตงกวา', en: 'Cucumber' }, correct: false },
          { text: { th: 'ฟักทอง', en: 'Pumpkin' }, correct: false },
        ],
        explain: { th: 'ใบกะเพราให้กลิ่นหอมเผ็ดร้อนที่เป็นเอกลักษณ์ของผัดกะเพรา', en: 'Holy basil gives Pad Kra Pao its unmistakable peppery fragrance.' },
        difficulty: 'easy',
      },
      {
        id: 'kit-q2',
        type: 'choice',
        prompt: { th: 'เวลาตำน้ำพริกในครัวไทย เครื่องมือคู่กันที่ใช้ตำคืออะไร?', en: 'Which pair of tools is traditionally used to pound Thai chili paste?' },
        answers: [
          { text: { th: 'ครกและสาก', en: 'Mortar and pestle' }, correct: true },
          { text: { th: 'ช้อนและส้อม', en: 'Spoon and fork' }, correct: false },
          { text: { th: 'ตะหลิวและทัพพี', en: 'Spatula and ladle' }, correct: false },
          { text: { th: 'กรรไกรและมีดปอก', en: 'Scissors and peeler' }, correct: false },
        ],
        explain: { th: 'ครกกับสากช่วยบดสมุนไพรและพริกให้หอมเข้ากันดี', en: 'A mortar and pestle release the full oils of herbs and chilies.' },
        difficulty: 'easy',
      },
      {
        id: 'kit-q3',
        type: 'truefalse',
        prompt: { th: 'น้ำจะเดือดที่อุณหภูมิประมาณ 100 องศาเซลเซียส ที่ระดับน้ำทะเล', en: 'Water boils at about 100°C at sea level.' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: true },
          { text: { th: 'ผิด', en: 'False' }, correct: false },
        ],
        explain: { th: 'จุดเดือดมาตรฐานของน้ำบริสุทธิ์ที่ความดัน 1 บรรยากาศคือ 100°C', en: 'Pure water boils at 100°C at standard atmospheric pressure.' },
        difficulty: 'easy',
      },
      {
        id: 'kit-q4',
        type: 'choice',
        prompt: { th: 'สมุนไพรใดต่อไปนี้มักใส่ในต้มยำเพื่อให้กลิ่นหอมสดชื่น?', en: 'Which herb is classic in Tom Yum soup for fresh citrus aroma?' },
        answers: [
          { text: { th: 'ใบมะกรูดและตะไคร้', en: 'Kaffir lime leaf & lemongrass' }, correct: true },
          { text: { th: 'อบเชยและโป๊ยกั๊ก', en: 'Cinnamon & star anise' }, correct: false },
          { text: { th: 'ใบสะระแหน่อย่างเดียว', en: 'Mint leaves only' }, correct: false },
          { text: { th: 'งาขาวคั่ว', en: 'Toasted sesame' }, correct: false },
        ],
        explain: { th: 'ข่า ตะไคร้ ใบมะกรูด คือสามเกลอหลักของต้มยำ', en: 'Galangal, lemongrass, and kaffir lime leaves form Tom Yum’s aromatic trio.' },
        difficulty: 'normal',
      },
      {
        id: 'kit-q5',
        type: 'choice',
        prompt: { th: 'ถ้าทำไข่เจียวให้ฟูกรอบ ควรทำอย่างไรกับกระทะก่อนเทไข่?', en: 'To make a fluffy, crispy Thai omelet, how should the oil be before pouring the egg?' },
        answers: [
          { text: { th: 'ตั้งน้ำมันให้ร้อนจัดก่อนเท', en: 'Heat the oil until hot first' }, correct: true },
          { text: { th: 'เทไข่ตอนกระทะยังเย็น', en: 'Pour into a cold pan' }, correct: false },
          { text: { th: 'ใส่น้ำเปล่าแทนน้ำมัน', en: 'Use plain water instead of oil' }, correct: false },
          { text: { th: 'แช่ไข่ในช่องแข็งก่อน', en: 'Freeze the beaten egg first' }, correct: false },
        ],
        explain: { th: 'น้ำมันร้อนจัดทำให้ไข่พองฟูทันทีที่ลงกระทะและไม่อมน้ำมัน', en: 'Hot oil puffs the egg instantly and prevents sogginess.' },
        difficulty: 'normal',
      },
      {
        id: 'kit-q6',
        type: 'choice',
        prompt: { th: '«สามเกลอ» ในอาหารไทยหมายถึงส่วนผสม 3 อย่างใด?', en: 'In Thai cooking, "Sam Gler" (three friends) refers to which three ingredients?' },
        answers: [
          { text: { th: 'รากผักชี กระเทียม พริกไทย', en: 'Coriander root, garlic, pepper' }, correct: true },
          { text: { th: 'เกลือ น้ำตาล น้ำปลา', en: 'Salt, sugar, fish sauce' }, correct: false },
          { text: { th: 'พริก หอมแดง มะนาว', en: 'Chili, shallot, lime' }, correct: false },
          { text: { th: 'ข่า ตะไคร้ ใบมะกรูด', en: 'Galangal, lemongrass, lime leaf' }, correct: false },
        ],
        explain: { th: 'สามเกลอคือ รากผักชี กระเทียม พริกไทย โขลกรวมกันใช้หมักและผัด', en: 'Coriander root, garlic, and peppercorn pounded together.' },
        difficulty: 'hard',
      },
      {
        id: 'kit-q7',
        type: 'truefalse',
        prompt: { th: 'ควรใช้น้ำเย็นดับไฟที่ลุกไหม้จากน้ำมันในกระทะ', en: 'You should pour cold water onto a grease fire in a pan.' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: false },
          { text: { th: 'ผิด', en: 'False' }, correct: true },
        ],
        explain: { th: 'ห้ามใช้น้ำราดไฟจากน้ำมัน เพราะจะทำให้ไฟพุ่งกระจาย ให้ปิดแก๊สแล้วใช้ฝาหม้อปิดครอบ', en: 'Never use water on a grease fire! Turn off heat and smother with a metal lid.' },
        difficulty: 'normal',
      },
      {
        id: 'kit-q8',
        type: 'choice',
        prompt: { th: 'ขนมไทยชนิดใดใช้แป้งข้าวเหนียวปั้นเป็นลูกกลมเล็กๆ ต้มในน้ำกะทิ?', en: 'Which Thai dessert uses tiny glutinous rice balls simmered in coconut milk?' },
        answers: [
          { text: { th: 'บัวลอย', en: 'Bua Loy' }, correct: true },
          { text: { th: 'ทองหยิบ', en: 'Thong Yip' }, correct: false },
          { text: { th: 'ข้าวเหนียวมะม่วง', en: 'Mango sticky rice' }, correct: false },
          { text: { th: 'ฝอยทอง', en: 'Foi Thong' }, correct: false },
        ],
        explain: { th: 'บัวลอยทำจากแป้งข้าวเหนียวปั้นเม็ดกลมเสิร์ฟในน้ำกะทิหอมหวาน', en: 'Bua Loy features chewy rice-flour pearls in warm sweet coconut milk.' },
        difficulty: 'easy',
      },
    ],
  },
  {
    id: 'quiz-dash-nature-01',
    title: { th: 'รอบรั้วบ้านย่า', en: 'Around the Yard' },
    theme: 'lab',
    tags: ['nature', 'science'],
    isStarter: true,
    questions: [
      {
        id: 'nat-q1',
        type: 'choice',
        prompt: { th: 'พืชสร้างอาหารด้วยกระบวนการสังเคราะห์แสงโดยใช้พลังงานจากสิ่งใด?', en: 'What energy source do plants use for photosynthesis?' },
        answers: [
          { text: { th: 'แสงอาทิตย์', en: 'Sunlight' }, correct: true },
          { text: { th: 'เสียงลม', en: 'Wind sound' }, correct: false },
          { text: { th: 'แสงจันทร์', en: 'Moonlight' }, correct: false },
          { text: { th: 'ก้อนกรวด', en: 'Pebbles' }, correct: false },
        ],
        explain: { th: 'คลอโรฟิลล์ในใบพืชดูดซับแสงอาทิตย์มาสร้างอาหาร', en: 'Chlorophyll in leaves absorbs sunlight to make food.' },
        difficulty: 'easy',
      },
      {
        id: 'nat-q2',
        type: 'choice',
        prompt: { th: 'แมลงทั่วไปมีขากี่ข้าง?', en: 'How many legs does an insect have?' },
        answers: [
          { text: { th: '4 ข้าง', en: '4 legs' }, correct: false },
          { text: { th: '6 ข้าง', en: '6 legs' }, correct: true },
          { text: { th: '8 ข้าง', en: '8 legs' }, correct: false },
          { text: { th: '10 ข้าง', en: '10 legs' }, correct: false },
        ],
        explain: { th: 'แมลงทุกชนิดมี 6 ขา (ส่วนแมงมุมมี 8 ขา ไม่ใช่แมลง)', en: 'Insects have 6 legs; spiders have 8 and are arachnids.' },
        difficulty: 'easy',
      },
      {
        id: 'nat-q3',
        type: 'choice',
        prompt: { th: 'รุ้งกินน้ำมีกี่สีหลักตามลำดับสเปกตรัม?', en: 'How many main colors are traditionally counted in a rainbow?' },
        answers: [
          { text: { th: '5 สี', en: '5 colors' }, correct: false },
          { text: { th: '6 สี', en: '6 colors' }, correct: false },
          { text: { th: '7 สี', en: '7 colors' }, correct: true },
          { text: { th: '9 สี', en: '9 colors' }, correct: false },
        ],
        explain: { th: 'ม่วง คราม น้ำเงิน เขียว เหลือง แสด แดง รวม 7 สี', en: 'Red, orange, yellow, green, blue, indigo, violet — 7 colors.' },
        difficulty: 'easy',
      },
      {
        id: 'nat-q4',
        type: 'truefalse',
        prompt: { th: 'ค้างคาวเป็นสัตว์เลี้ยงลูกด้วยนมที่บินได้', en: 'Bats are flying mammals.' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: true },
          { text: { th: 'ผิด', en: 'False' }, correct: false },
        ],
        explain: { th: 'ค้างคาวเป็นสัตว์เลี้ยงลูกด้วยนมชนิดเดียวที่บินได้อย่างแท้จริง', en: 'Bats are the only mammals capable of true sustained flight.' },
        difficulty: 'normal',
      },
      {
        id: 'nat-q5',
        type: 'choice',
        prompt: { th: 'ดาวเคราะห์ดวงใดในระบบสุริยะที่อยู่ใกล้ดวงอาทิตย์มากที่สุด?', en: 'Which planet in our solar system is closest to the Sun?' },
        answers: [
          { text: { th: 'ดาวพุธ', en: 'Mercury' }, correct: true },
          { text: { th: 'ดาวศุกร์', en: 'Venus' }, correct: false },
          { text: { th: 'ดาวอังคาร', en: 'Mars' }, correct: false },
          { text: { th: 'โลก', en: 'Earth' }, correct: false },
        ],
        explain: { th: 'ดาวพุธโคจรอยู่ชั้นในสุดใกล้ดวงอาทิตย์ที่สุด', en: 'Mercury is the innermost planet of the solar system.' },
        difficulty: 'normal',
      },
      {
        id: 'nat-q6',
        type: 'choice',
        prompt: { th: 'ก๊าซชนิดใดมีสัดส่วนมากที่สุดในอากาศที่เราหายใจบนโลก?', en: 'Which gas makes up the largest share of Earth’s atmosphere?' },
        answers: [
          { text: { th: 'ออกซิเจน', en: 'Oxygen' }, correct: false },
          { text: { th: 'ไนโตรเจน', en: 'Nitrogen' }, correct: true },
          { text: { th: 'คาร์บอนไดออกไซด์', en: 'Carbon dioxide' }, correct: false },
          { text: { th: 'ฮีเลียม', en: 'Helium' }, correct: false },
        ],
        explain: { th: 'อากาศมีไนโตรเจนประมาณ 78% และออกซิเจนประมาณ 21%', en: 'Air is roughly 78% nitrogen and 21% oxygen.' },
        difficulty: 'hard',
      },
    ],
  },
];

export function starterDeckById(id: string): QuizDeck | undefined {
  return STARTER_DECKS.find((d) => d.id === id);
}
