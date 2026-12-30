export type ApplicantLanguage = 'en' | 'hil';

const LANG_STORAGE_KEY = 'iupod_applicant_lang_v1';

export function loadApplicantLanguage(): ApplicantLanguage {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'hil' ? 'hil' : 'en';
  } catch {
    return 'en';
  }
}

export function saveApplicantLanguage(lang: ApplicantLanguage): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage restriction
  }
}

function normalizeLookupKey(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[“”"'’`]/g, '')
    .replace(/[?!.,;:()[\]/–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * UI chrome translations (English -> Hiligaynon / Ilonggo)
 */
const UI_HIL_MAP: Record<string, string> = {
  // General & Navigation
  exit: 'Gwa',
  back: 'Balik',
  previous: 'Nauna',
  next: 'Sunod',
  'next question': 'Sunod nga Pamangkot',
  'seal & submit part 2': 'Isira kag Ipasa ang Part 2',
  'sealing answers...': 'Ginasira ang sabat...',
  saving: 'Ginasave...',
  edit: 'Bag-uhon',
  done: 'Tapos na',
  optional: 'Opsyonal',
  required: 'Kinahanglan',
  'select an option...': 'Magpili sang sabat...',
  'type your answer...': 'Isulat ang imo sabat...',
  'write your answer...': 'Isulat diri ang imo sabat...',

  // Header & Progress
  'groom questionnaire': 'Pamangkot sang Nobyo',
  'bride questionnaire': 'Pamangkot sang Nobya',
  'part 2 supervised assessment': 'Part 2 nga Pagtilaw sa Opisina',
  'almost done!': 'Malapit na gid matapos!',
  'auto-next': 'Awtomatiko nga Sunod',
  'randomized individual order': 'Lain-lain nga pagpasunod para sa kada isa',

  // Pre-filled Identity Card
  'your registered identity': 'Ang Imo Narehistro nga Impormasyon',
  'pre-filled from registration': 'Napuno na halin sa rehistrasyon',
  'date of birth': 'Petsa sang Pagkatawo',
  'edit name / dob': 'Bag-uhon',
  'hide editor': 'Itago',

  // Same as Current Address
  'same as my current address': 'Pareho sa akon subong nga puluy-an',
  'copied from current address!': 'Nakopya na halin sa subong nga puluy-an!',

  // Part 2 Blind Notice & Matrix Focus
  'answer honestly on your own. this response goes directly to your counselor and cannot be viewed by your partner.':
    'Magsabat sing tampad kag ikaw lang. Ini nga sabat direkta sa imo counselor kag indi makita sang imo partner.',
  'select one rating per statement': 'Magpili sang isa ka sabat sa kada pahayag',
  'statement': 'Pahayag',
  'prev statement': 'Nauna',
  'next statement': 'Sunod',
  'show all': 'Ipakita Tanan',
  'focus 1-by-1': 'Isa-isa Lang',

  // Partner Gate
  'select who is answering': 'Pilia Kon Sin-o ang Nagasabat',
  'i am the groom': 'Ako ang Nobyo (Groom)',
  'i am the bride': 'Ako ang Nobya (Bride)',
  'go directly to live schedule & status': 'Diretso sa Live nga Iskedyul kag Estado',

  // Milestones
  'great start! keep going — every honest answer helps your counselor.':
    'Maayo nga pagsugod! Padayon lang — makabulig gid ini sa inyo counselor.',
  'halfway there! you are making great progress.':
    'Tunga ka na! Maayo gid ang imo pagpadayon.',
  'almost finished! final stretch ahead.':
    'Malapit na matapos! Katapusan na nga bahin.',
  'last 3 questions — almost done!':
    'Katapusan nga 3 ka pamangkot — malapit na gid!',
};

/**
 * Common PMOC Part 1 & Part 2 question labels & POPCOM statements (normalized English -> Hiligaynon)
 */
const QUESTION_HIL_MAP: Record<string, string> = {
  // Part 1 Standard Demographics
  'first name': 'Ngalan (First Name)',
  'middle name': 'Tunga nga Ngalan (Middle Name)',
  'last name': 'Apelyido (Last Name)',
  'suffix': 'Suffix (Jr., Sr., III)',
  'date of birth': 'Petsa sang Pagkatawo',
  'target wedding date': 'Target nga Petsa sang Kasal',
  'tentative marriage date': 'Plano nga Petsa sang Kasal',
  'current residential address': 'Subong nga Puluy-an (Current Address)',
  'planned residence after marriage': 'Plano nga Puluy-an Pagkatapos sang Kasal',
  'occupation employment sector': 'Trabaho / Palangabuhian',
  'religion': 'Relihiyon',
  'civil status': 'Estado Sibil (Civil Status)',
  'highest educational attainment': 'Pinakamataas nga Natapos sa Pag-eskwela',
  'monthly income': 'Bulan nga Kita (Monthly Income)',
  'estimated monthly income': 'Gibanabana nga Bulan nga Kita',
  'mobile number': 'Numero sang Cellphone',
  'contact number': 'Numero nga Makontak',
  'are you currently living together': 'Nagaupod na bala kamo subong sa isa ka balay?',
  'currently living in': 'Nagaupod na bala kamo subong (Live-in)?',
  'do you plan to have children': 'May plano bala kamo nga mag-angkon sang bata?',
  'desired number of children': 'Pila ka bata ang inyo luyag?',
  'number of children': 'Pila ang inyo bata?',
  'are you currently pregnant': 'Nagabusong ka bala subong?',
  'do you want to get pregnant right now': 'Gusto mo bala magbusong subong dayon?',

  // Part 2 Standard Questions & POPCOM Statements
  'have you personally disclosed all existing debts loans or support obligations to your partner':
    'Ginpahibalo mo na bala sa imo partner ang tanan mo nga utang, loan, ukon obligasyon sa pagsuporta?',
  'who will manage household budgeting and savings after marriage':
    'Sin-o ang magadumala sang badyet kag sinuptan sang pamilya pagkatapos sang kasal?',
  'where do you prefer to live during your first year of marriage':
    'Diin mo gusto magpuyo sa una nga tuig sang inyo pag-asawahay?',
  'how comfortable do you feel saying no or disagreeing respectfully with your partner':
    'Daw ano ka komportable maghambal sang "indi" ukon magpahayag sang lain nga opinyon sa imo partner?',
  'which family planning method are you personally open to discussing with a health counselor':
    'Ano nga pamaagi sa family planning ang bukas ka nga istoryahan upod ang health counselor?',
  'an assurance that someone will take care of us when we get old':
    'Kaseguruhan nga may magaatipan sa amon kon magtigulang na kami',
  'a bond that will strengthen our relationship as spouses':
    'Isa ka bugkos nga magapabakod sang amon relasyon bilang mag-asawa',
  'children bring joy and happiness to the family':
    'Ang mga kabataan nagadala sang kalipay sa pamilya',
  'a husband should have the final say in family decisions':
    'Ang bana dapat ang may katapusan nga desisyon sa pamilya',
  'both husband and wife should share household chores':
    'Ang bana kag asawa dapat magbuligay sa mga buluhaton sa balay',
  'both husband and wife should share in earning a living':
    'Ang bana kag asawa dapat magbuligay sa pagpangita sang palangabuhian',
  'communication is essential in resolving marital conflicts':
    'Ang maayo nga komunikasyon kinahanglanon sa pagresolba sang problema sang mag-asawa',
  'family planning is the responsibility of both husband and wife':
    'Ang pagplano sang pamilya responsibilidad sang bana kag asawa',
  'respect and trust are the foundation of a happy marriage':
    'Ang pagtahod kag pagsalig amo ang pundasyon sang malipayon nga pag-asawahay',
};

/**
 * Common option labels (normalized English -> Hiligaynon)
 */
const OPTION_HIL_MAP: Record<string, string> = {
  yes: 'Huo',
  no: 'Indi',
  'not applicable': 'Indi Aplikable',
  'not applicable none': 'Indi Aplikable / Wala',
  none: 'Wala',
  undecided: 'Indi pa sigurado',
  'undecided discussing': 'Indi pa sigurado / Ginaistoryahan pa',

  // Likert Scales
  'strongly agree': 'Lubos nga Nagasugot',
  agree: 'Nagasugot',
  neutral: 'Patas / Tunga',
  disagree: 'Indi Nagasugot',
  'strongly disagree': 'Lubos nga Indi Nagasugot',
  'very important': 'Importante Gid',
  important: 'Importante',
  'somewhat important': 'Medyo Importante',
  'not important': 'Indi Importante',
  always: 'Permi',
  often: 'Masami',
  sometimes: 'Kon Kaisa',
  rarely: 'Talagsa Lang',
  never: 'Indi Gid',

  // Civil Status
  single: 'Soltero / Dalaga',
  widowed: 'Balo',
  annulled: 'Annulled / Napawalang-bisa',
  'divorced annulled': 'Divorced / Annulled',
  separated: 'Bulagay',

  // Children & Living Plans
  'yes within 1 2 years': 'Huo, sa sulod sang 1-2 ka tuig',
  'yes after 2 years': 'Huo, pagkatapos sang 2+ ka tuig',
  'no plans for children': 'Wala sang plano magbata',
  '4 or more': '4 ukon sobra pa',
  'shared joint account': 'Upod / Joint Account',
  'bride manages budget': 'Nobya ang magadumala sang badyet',
  'groom manages budget': 'Nobyo ang magadumala sang badyet',
  'separate finances': 'Lain-lain nga kwarta',
  'own separate home rented place': 'Kaugalingon nga balay / nagaarkila',
  'with grooms parents': 'Upod sa ginikanan sang Nobyo',
  'with brides parents': 'Upod sa ginikanan sang Nobya',
  'natural family planning nfp sdm bbt': 'Natural Family Planning (NFP)',
  'modern temporary method pills condom injectable implant iud':
    'Moderno nga Temporaryo (Pills / Condom / Injectable / Implant / IUD)',
  'permanent method after desired family size': 'Permanente nga Pamaagi',
  'need guidance from mho counselor first': 'Kinahanglan anay sang giya halin sa MHO / Counselor',
};

export function tUi(lang: ApplicantLanguage, englishText: string): string {
  if (lang !== 'hil') return englishText;
  const key = normalizeLookupKey(englishText);
  return UI_HIL_MAP[key] || englishText;
}

export function translateQuestionHiligaynon(englishText: string): string | null {
  const key = normalizeLookupKey(englishText);
  if (!key) return null;
  if (QUESTION_HIL_MAP[key]) return QUESTION_HIL_MAP[key];
  // Partial check for statements prefixed with "1." or "A."
  const stripped = key.replace(/^[a-z0-9]{1,3}\s+/, '');
  if (QUESTION_HIL_MAP[stripped]) return QUESTION_HIL_MAP[stripped];
  return null;
}

export function translateOptionHiligaynon(englishOption: string): string | null {
  const key = normalizeLookupKey(englishOption);
  if (!key) return null;
  return OPTION_HIL_MAP[key] || null;
}

export function formatMinutesLeftLabel(
  remainingItems: number,
  secondsPerItem: number,
  lang: ApplicantLanguage
): string {
  if (remainingItems <= 0) {
    return lang === 'hil' ? 'Malapit na gid matapos!' : 'Almost done!';
  }
  const mins = Math.max(1, Math.ceil((remainingItems * secondsPerItem) / 60));
  if (lang === 'hil') {
    return mins === 1 ? '~1 ka minuto na lang' : `~${mins} ka minuto na lang`;
  }
  return mins === 1 ? '~1 min left' : `~${mins} mins left`;
}
