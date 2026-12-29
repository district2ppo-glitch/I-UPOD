import type {
  ConsolidatedReportTemplate,
  ReportCanvasBlock,
  ReportTemplatePage,
} from '../types';
import type { OfficialPMOCReportData } from './officialReportExport';
import { formatDateMmDdYyyy } from './dateFormat';

export interface ReportTableSourceOption {
  id: string;
  kind: 'crosstab_table' | 'indicator_table';
  label: string;
  category: string;
}

export const REPORT_TABLE_SOURCES: ReportTableSourceOption[] = [
  { id: 'counts:couple_household', kind: 'indicator_table', label: 'A. Couple Household & Marriage Counts', category: 'Part 1 Counts' },
  { id: 'counts:maternal_pregnancy', kind: 'indicator_table', label: 'B. Maternal & Pregnancy Counts (Brides)', category: 'Part 1 Counts' },
  { id: 'counts:family_planning', kind: 'indicator_table', label: 'C. Family Planning Awareness & Use Counts', category: 'Part 1 Counts' },
  { id: 'crosstab:age_group', kind: 'crosstab_table', label: '1. Age Distribution (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:civil_status', kind: 'crosstab_table', label: '2. Civil Status (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:monthly_income', kind: 'crosstab_table', label: '3. Monthly Income Bracket (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:education', kind: 'crosstab_table', label: '4. Educational Attainment (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:occupation', kind: 'crosstab_table', label: '5. Occupation / Sector (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:religion', kind: 'crosstab_table', label: '6. Religion / Faith (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:nationality', kind: 'crosstab_table', label: '7. Nationality (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:current_address', kind: 'crosstab_table', label: '8. Current Residence (Male vs. Female)', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:planned_address', kind: 'crosstab_table', label: '9. Planned Address After Marriage', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:desired_children', kind: 'crosstab_table', label: '10. Desired Number of Children', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:fp_current_method', kind: 'crosstab_table', label: '11. FP Current Method Used', category: 'Part 1 Crosstabs' },
  { id: 'crosstab:fp_intended_method', kind: 'crosstab_table', label: '12. FP Intended Method to Use', category: 'Part 1 Crosstabs' },
  { id: 'builtin:statutory_age', kind: 'indicator_table', label: 'Statutory Age & Legal PMC Track', category: 'Accomplishment' },
  { id: 'builtin:municipality_summary', kind: 'indicator_table', label: 'Municipality Accomplishment Summary', category: 'Accomplishment' },
  { id: 'builtin:conducting_counselors', kind: 'indicator_table', label: 'Conducting Accredited Counselors', category: 'Accomplishment' },
];

export interface ReportTokenDescriptor {
  token: string;
  label: string;
  category: 'Header & Metadata' | 'Executive Totals' | 'Couple & Maternal Counts' | 'Family Planning' | 'Crosstab Cells';
  isNumeric: boolean;
}

export const REPORT_MERGE_TOKENS: ReportTokenDescriptor[] = [
  // Header & Metadata
  { token: '{{scope_level}}', label: 'Scope Level (Municipality / District / Province)', category: 'Header & Metadata', isNumeric: false },
  { token: '{{scope_title}}', label: 'Scope Name (e.g. Leganes / 2nd District / Province of Iloilo)', category: 'Header & Metadata', isNumeric: false },
  { token: '{{period_label}}', label: 'Reporting Period (Month / Semester / Year)', category: 'Header & Metadata', isNumeric: false },
  { token: '{{date_range}}', label: 'Formatted Date Range (MM/DD/YYYY – MM/DD/YYYY)', category: 'Header & Metadata', isNumeric: false },
  { token: '{{conducting_counselors}}', label: 'List of Conducting Counselors', category: 'Header & Metadata', isNumeric: false },
  { token: '{{conducting_counselors_count}}', label: 'Number of Conducting Counselors', category: 'Header & Metadata', isNumeric: true },
  { token: '{{prepared_by}}', label: 'Prepared By Name', category: 'Header & Metadata', isNumeric: false },
  { token: '{{prepared_by_role}}', label: 'Prepared By Role / Designation', category: 'Header & Metadata', isNumeric: false },
  { token: '{{noted_by}}', label: 'Reviewed / Noted By Name', category: 'Header & Metadata', isNumeric: false },
  { token: '{{generated_date}}', label: 'Date Generated (MM/DD/YYYY)', category: 'Header & Metadata', isNumeric: false },

  // Executive Totals
  { token: '{{qualified_couples}}', label: 'Qualified Completed / Certified Couples', category: 'Executive Totals', isNumeric: true },
  { token: '{{qualified_individuals}}', label: 'Qualified Individual Clients Served', category: 'Executive Totals', isNumeric: true },
  { token: '{{total_registered}}', label: 'Total Couples Registered in Period', category: 'Executive Totals', isNumeric: true },
  { token: '{{sessions_conducted}}', label: 'PMOC Sessions Conducted', category: 'Executive Totals', isNumeric: true },
  { token: '{{pmo_attended}}', label: 'Morning PMO Attended', category: 'Executive Totals', isNumeric: true },
  { token: '{{pmc_attended}}', label: 'Afternoon PMC Attended', category: 'Executive Totals', isNumeric: true },
  { token: '{{mandatory_pmc}}', label: 'Mandatory PMC Couples (<=25 yrs)', category: 'Executive Totals', isNumeric: true },
  { token: '{{pmo_certs_released}}', label: 'PMO Certificates Released', category: 'Executive Totals', isNumeric: true },
  { token: '{{pmc_certs_released}}', label: 'PMC Certificates Released', category: 'Executive Totals', isNumeric: true },

  // Couple & Maternal Counts
  { token: '{{wedding_civil}}', label: 'Civil Wedding Couples', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{wedding_church}}', label: 'Church Wedding Couples', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{living_in_yes}}', label: 'Couples Currently Living-In', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{living_in_no}}', label: 'Couples Not Living Together', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{couples_with_children}}', label: 'Couples with Existing Children', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{children_current_partner}}', label: 'Children from Current Partner', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{children_previous_partner}}', label: 'Children from Previous Partner/s', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{children_both_partners}}', label: 'Children from Both Partners', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{bride_pregnant_yes}}', label: 'Currently Pregnant Brides', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{bride_pregnant_no}}', label: 'Not Currently Pregnant Brides', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{bride_dont_want_pregnancy}}', label: 'Brides Not Wanting Pregnancy', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{bride_postpone_pregnancy}}', label: 'Brides Postponing Pregnancy (1+ yrs)', category: 'Couple & Maternal Counts', isNumeric: true },
  { token: '{{bride_anytime_pregnancy}}', label: 'Brides Wanting Pregnancy Anytime', category: 'Couple & Maternal Counts', isNumeric: true },

  // Family Planning
  { token: '{{fp_heard_total}}', label: 'Heard of FP (Total)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_using_total}}', label: 'Currently Using FP (Total)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_using_male}}', label: 'Currently Using FP (Male)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_using_female}}', label: 'Currently Using FP (Female)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_intend_total}}', label: 'Intending to Use FP (Total)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_intend_male}}', label: 'Intending to Use FP (Male)', category: 'Family Planning', isNumeric: true },
  { token: '{{fp_intend_female}}', label: 'Intending to Use FP (Female)', category: 'Family Planning', isNumeric: true },

  // Common Crosstab Shorthands
  { token: '{{civil_single_male}}', label: 'Civil Status: Single (Male)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_single_female}}', label: 'Civil Status: Single (Female)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_single_total}}', label: 'Civil Status: Single (Total)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_widow_male}}', label: 'Civil Status: Widow/er (Male)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_widow_female}}', label: 'Civil Status: Widow/er (Female)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_widow_total}}', label: 'Civil Status: Widow/er (Total)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_divorced_male}}', label: 'Civil Status: Divorced/Annulled (Male)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_divorced_female}}', label: 'Civil Status: Divorced/Annulled (Female)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{civil_divorced_total}}', label: 'Civil Status: Divorced/Annulled (Total)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{income_no_income_total}}', label: 'Income: No Income (Total)', category: 'Crosstab Cells', isNumeric: true },
  { token: '{{income_below_5k_total}}', label: 'Income: Below ₱5,000 (Total)', category: 'Crosstab Cells', isNumeric: true },
];

function slugifyTokenKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[₱$,]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export interface ReportTokenContext {
  strings: Record<string, string>;
  numbers: Record<string, number>;
}

export function buildReportTokenContext(
  report: OfficialPMOCReportData,
  overrides?: {
    preparedBy?: string;
    notedBy?: string;
  }
): ReportTokenContext {
  const s = report.summary;
  const preparedBy = (overrides?.preparedBy || report.preparedByName || '').trim();
  const notedBy = (
    overrides?.notedBy ||
    (report.scopeLevel === 'Municipality'
      ? 'Municipal Population Officer / MSWDO'
      : report.scopeLevel === 'District'
      ? 'Provincial Population Office — District Supervisor'
      : 'Provincial Population Officer, Province of Iloilo')
  ).trim();

  const numbers: Record<string, number> = {
    qualified_couples: s.qualifiedCouples,
    qualified_individuals: s.qualifiedIndividuals,
    total_registered: s.totalCouplesRegistered,
    part1_completed: s.part1Completed,
    part2_completed: s.part2Completed,
    conflicts_pending: s.conflictsPending,
    scheduled_couples: s.scheduledCouples,
    sessions_conducted: s.sessionsConducted,
    pmo_attended: s.pmoAttended,
    pmc_attended: s.pmcAttended,
    mandatory_pmc: s.mandatoryCounselingCouples,
    voluntary_pmc: s.voluntaryCounselingCouples,
    pmo_certs_issued: s.pmoCertsIssued,
    pmo_certs_released: s.pmoCertsReleased,
    pmc_certs_issued: s.pmcCertsIssued,
    pmc_certs_released: s.pmcCertsReleased,
    active_counselors: s.activeCounselorsCount,
    conducting_counselors_count: s.conductingCounselorsCount,
    municipalities_count: report.municipalityRows.length,
  };

  // Populate all Part 1 Count indicators
  for (const grp of report.part1Counts) {
    for (const item of grp.items) {
      numbers[item.id] = item.count;
      if (item.maleCount !== undefined) {
        numbers[`${item.id}_male`] = item.maleCount;
      }
      if (item.femaleCount !== undefined) {
        numbers[`${item.id}_female`] = item.femaleCount;
      }
      numbers[`${item.id}_total`] = item.count;
      numbers[`${item.id}_pct`] = item.percentOfBase;
    }
  }

  // Populate all Part 1 Crosstab rows dynamically
  for (const tbl of report.part1Crosstabs) {
    numbers[`${tbl.id}__total_male`] = tbl.totalMale;
    numbers[`${tbl.id}__total_female`] = tbl.totalFemale;
    numbers[`${tbl.id}__grand_total`] = tbl.grandTotal;
    for (const row of tbl.rows) {
      const rSlug = slugifyTokenKey(row.label);
      if (!rSlug) continue;
      numbers[`${tbl.id}__${rSlug}__male`] = row.male;
      numbers[`${tbl.id}__${rSlug}__female`] = row.female;
      numbers[`${tbl.id}__${rSlug}__total`] = row.total;
      numbers[`${tbl.id}__${rSlug}__pct`] = row.percent;
    }
  }

  // Friendly shorthand aliases for Civil Status & Income
  const civilTbl = report.part1Crosstabs.find((t) => t.id === 'civil_status');
  const findCivil = (re: RegExp) => civilTbl?.rows.find((r) => re.test(r.label));
  const cSingle = findCivil(/single/i);
  const cWidow = findCivil(/widow/i);
  const cDiv = findCivil(/divorce|annul/i);
  numbers.civil_single_male = cSingle?.male ?? 0;
  numbers.civil_single_female = cSingle?.female ?? 0;
  numbers.civil_single_total = cSingle?.total ?? 0;
  numbers.civil_widow_male = cWidow?.male ?? 0;
  numbers.civil_widow_female = cWidow?.female ?? 0;
  numbers.civil_widow_total = cWidow?.total ?? 0;
  numbers.civil_divorced_male = cDiv?.male ?? 0;
  numbers.civil_divorced_female = cDiv?.female ?? 0;
  numbers.civil_divorced_total = cDiv?.total ?? 0;

  const incTbl = report.part1Crosstabs.find((t) => t.id === 'monthly_income');
  const incZero = incTbl?.rows.find((r) => /no income|zero/i.test(r.label));
  const incBelow5k = incTbl?.rows.find((r) => /below.*5|under.*5/i.test(r.label));
  numbers.income_no_income_male = incZero?.male ?? 0;
  numbers.income_no_income_female = incZero?.female ?? 0;
  numbers.income_no_income_total = incZero?.total ?? 0;
  numbers.income_below_5k_male = incBelow5k?.male ?? 0;
  numbers.income_below_5k_female = incBelow5k?.female ?? 0;
  numbers.income_below_5k_total = incBelow5k?.total ?? 0;

  const dateRange = `${formatDateMmDdYyyy(report.startDateIso)} to ${formatDateMmDdYyyy(
    report.endDateIso
  )}`;

  const strings: Record<string, string> = {
    scope_level: report.scopeLevel,
    scope_title: report.scopeTitle,
    period_label: report.periodLabel,
    date_range: dateRange,
    start_date: formatDateMmDdYyyy(report.startDateIso),
    end_date: formatDateMmDdYyyy(report.endDateIso),
    conducting_counselors:
      report.conductingCounselorNames.length > 0
        ? report.conductingCounselorNames.join(', ')
        : 'None recorded in period',
    prepared_by: preparedBy,
    prepared_by_role: report.preparedByRole,
    noted_by: notedBy,
    generated_date: formatDateMmDdYyyy(report.generatedAtIso),
    environment_mode: report.isSandboxMode ? 'SANDBOX PRACTICE DATA' : 'OFFICIAL LIVE',
  };

  for (const [k, v] of Object.entries(numbers)) {
    strings[k] = String(v);
  }

  return { strings, numbers };
}

// ============================================================================
// SAFE ARITHMETIC FORMULA PARSER (ZERO eval / Function)
// Supports: + - * / ( ) numbers, {{token}} or bare token names, and
// functions: SUM(...), AVG(...), MIN(...), MAX(...), ROUND(x, d), ABS(x), PCT(part, total)
// ============================================================================

type LexToken =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): LexToken[] {
  const tokens: LexToken[] = [];
  let i = 0;
  const len = expr.length;
  while (i < len) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < len && /\d/.test(expr[i + 1]))) {
      let start = i;
      while (i < len && (/[\d.]/.test(expr[i]))) i++;
      const n = Number(expr.slice(start, i));
      tokens.push({ type: 'num', value: Number.isFinite(n) ? n : 0 });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(expr[i])) i++;
      tokens.push({ type: 'ident', value: expr.slice(start, i) });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    // Skip unexpected punctuation cleanly
    i++;
  }
  return tokens;
}

export function evaluateNumericFormula(
  rawExpr: string,
  ctx: ReportTokenContext
): { value: number; error: string | null } {
  const trimmed = String(rawExpr || '').trim();
  if (!trimmed) return { value: 0, error: null };

  // Strip leading '=' and expand {{token}} -> numeric literal
  const stripped = trimmed.startsWith('=') ? trimmed.slice(1).trim() : trimmed;
  const expanded = stripped.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const num = ctx.numbers[key];
    return Number.isFinite(num) ? String(num) : '0';
  });

  const tokens = tokenizeFormula(expanded);
  if (tokens.length === 0) return { value: 0, error: null };

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as any).value in { '+': 1, '-': 1 }) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (peek()?.type === 'op' && ((peek() as any).value === '*' || (peek() as any).value === '/')) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parseUnary();
      if (op === '*') left = left * right;
      else left = right === 0 ? 0 : left / right;
    }
    return left;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && ((peek() as any).value === '+' || (peek() as any).value === '-')) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) return 0;

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.value;
      if (peek()?.type === 'lparen') {
        consume(); // '('
        const args: number[] = [];
        if (peek() && peek()!.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type === 'rparen') consume();
        const fn = name.toUpperCase();
        if (fn === 'SUM') return args.reduce((a, b) => a + b, 0);
        if (fn === 'AVG') return args.length ? args.reduce((a, b) => a + b, 0) / args.length : 0;
        if (fn === 'MIN') return args.length ? Math.min(...args) : 0;
        if (fn === 'MAX') return args.length ? Math.max(...args) : 0;
        if (fn === 'ABS') return Math.abs(args[0] ?? 0);
        if (fn === 'ROUND') {
          const d = Math.max(0, Math.min(6, Math.round(args[1] ?? 0)));
          const f = Math.pow(10, d);
          return Math.round((args[0] ?? 0) * f) / f;
        }
        if (fn === 'PCT') {
          const part = args[0] ?? 0;
          const total = args[1] ?? 0;
          return total === 0 ? 0 : (part / total) * 100;
        }
        return 0;
      }
      // Bare identifier referencing a numeric metric key
      const num = ctx.numbers[name];
      return Number.isFinite(num) ? num : 0;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type === 'rparen') consume();
      return val;
    }

    consume();
    return 0;
  };

  try {
    const val = parseExpression();
    return { value: Number.isFinite(val) ? val : 0, error: null };
  } catch (err: any) {
    return { value: 0, error: err?.message || 'Invalid formula' };
  }
}

export function formatFormulaNumber(
  value: number,
  decimals = 0,
  prefix = '',
  suffix = ''
): string {
  const safeDecimals = Math.max(0, Math.min(4, Math.round(decimals)));
  const formatted = Number.isFinite(value)
    ? value.toLocaleString('en-US', {
        minimumFractionDigits: safeDecimals,
        maximumFractionDigits: safeDecimals,
      })
    : '0';
  return `${prefix}${formatted}${suffix}`;
}

export function resolveReportTextOrFormula(
  rawText: string,
  ctx: ReportTokenContext,
  decimals = 1
): string {
  const text = String(rawText ?? '');
  const trimmed = text.trim();
  if (trimmed.startsWith('=')) {
    const { value } = evaluateNumericFormula(trimmed, ctx);
    const isInteger = Math.abs(value - Math.round(value)) < 1e-9;
    return formatFormulaNumber(value, isInteger ? 0 : decimals);
  }

  // Inline formula expressions {{= ...}}
  const withFormulas = text.replace(/\{\{\s*=([^}]+)\}\}/g, (_, inner: string) => {
    const { value } = evaluateNumericFormula(`=${inner}`, ctx);
    const isInteger = Math.abs(value - Math.round(value)) < 1e-9;
    return formatFormulaNumber(value, isInteger ? 0 : decimals);
  });

  // Standard {{token}} replacement
  return withFormulas.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (key in ctx.strings) return ctx.strings[key];
    return match;
  });
}

export function clampReportBlockGeometry(
  block: ReportCanvasBlock
): ReportCanvasBlock {
  const wPct = Math.max(4, Math.min(100, Number(block.wPct) || 20));
  const hPct = Math.max(1.5, Math.min(100, Number(block.hPct) || 10));
  const xPct = Math.max(0, Math.min(100 - wPct, Number(block.xPct) || 0));
  const yPct = Math.max(0, Math.min(100 - hPct, Number(block.yPct) || 0));
  return {
    ...block,
    xPct: Math.round(xPct * 10) / 10,
    yPct: Math.round(yPct * 10) / 10,
    wPct: Math.round(wPct * 10) / 10,
    hPct: Math.round(hPct * 10) / 10,
  };
}

export function createDefaultConsolidatedReportTemplate(): ConsolidatedReportTemplate {
  const nowIso = new Date().toISOString();

  const page1: ReportTemplatePage = {
    id: 'page_1',
    title: 'Page 1 — Cover, Key Counts & Primary Crosstabs',
    blocks: [
      {
        id: 'p1_logo',
        kind: 'logo',
        label: 'Official Seal / LGU Logo',
        xPct: 4,
        yPct: 2.5,
        wPct: 9.5,
        hPct: 7.5,
        zIndex: 10,
        visible: true,
        logoSource: 'dynamic_scope',
      },
      {
        id: 'p1_letterhead',
        kind: 'text',
        label: 'Official Letterhead',
        xPct: 15,
        yPct: 2.5,
        wPct: 68,
        hPct: 7.8,
        zIndex: 10,
        visible: true,
        text: 'REPUBLIC OF THE PHILIPPINES · PROVINCE OF ILOILO\nCONSOLIDATED PMOC ACCOMPLISHMENT REPORT\n{{scope_level}}: {{scope_title}}  |  Period: {{period_label}} ({{date_range}})',
        fontFamily: 'sans',
        fontSizePt: 10.5,
        fontWeight: 'bold',
        textAlign: 'center',
        color: '#0f172a',
        paddingPx: 4,
      },
      {
        id: 'p1_iupod_logo',
        kind: 'logo',
        label: 'i-UPOD Emblem',
        xPct: 85.5,
        yPct: 2.5,
        wPct: 10,
        hPct: 7.5,
        zIndex: 10,
        visible: true,
        logoSource: 'iupod',
      },
      {
        id: 'p1_rule',
        kind: 'divider',
        label: 'Header Rule',
        xPct: 4,
        yPct: 10.8,
        wPct: 92,
        hPct: 0.4,
        zIndex: 8,
        visible: true,
        bgColor: '#0f172a',
      },
      {
        id: 'p1_meta_counselors',
        kind: 'text',
        label: 'Conducting Counselors Strip',
        xPct: 4,
        yPct: 11.8,
        wPct: 92,
        hPct: 4.4,
        zIndex: 10,
        visible: true,
        text: 'Conducting Accredited Counselors ({{conducting_counselors_count}}): {{conducting_counselors}}\nGenerated: {{generated_date}} · Base: {{qualified_couples}} Qualified Couples ({{qualified_individuals}} Individuals)',
        fontFamily: 'sans',
        fontSizePt: 8.5,
        fontWeight: 'medium',
        textAlign: 'left',
        color: '#1e293b',
        bgColor: '#f8fafc',
        borderColor: '#cbd5e1',
        borderWidthPx: 1,
        borderRadiusPx: 6,
        paddingPx: 6,
      },
      {
        id: 'p1_kpi_qualified',
        kind: 'formula_box',
        label: 'KPI: Qualified Couples',
        xPct: 4,
        yPct: 17.2,
        wPct: 22,
        hPct: 8.2,
        zIndex: 12,
        visible: true,
        formulaTitle: 'Qualified Couples',
        formulaExpression: '= {{qualified_couples}}',
        formulaDecimals: 0,
        formulaSubtext: '{{qualified_individuals}} individuals served',
        color: '#064e3b',
        bgColor: '#ecfdf5',
        borderColor: '#a7f3d0',
        borderWidthPx: 1,
        borderRadiusPx: 8,
      },
      {
        id: 'p1_kpi_living_in',
        kind: 'formula_box',
        label: 'KPI: Currently Living-In %',
        xPct: 27.3,
        yPct: 17.2,
        wPct: 22,
        hPct: 8.2,
        zIndex: 12,
        visible: true,
        formulaTitle: 'Living-In Rate',
        formulaExpression: '= PCT({{living_in_yes}}, {{qualified_couples}})',
        formulaSuffix: '%',
        formulaDecimals: 1,
        formulaSubtext: '{{living_in_yes}} of {{qualified_couples}} couples',
        color: '#0c4a6e',
        bgColor: '#f0f9ff',
        borderColor: '#bae6fd',
        borderWidthPx: 1,
        borderRadiusPx: 8,
      },
      {
        id: 'p1_kpi_pregnant',
        kind: 'formula_box',
        label: 'KPI: Pregnant Brides',
        xPct: 50.6,
        yPct: 17.2,
        wPct: 22,
        hPct: 8.2,
        zIndex: 12,
        visible: true,
        formulaTitle: 'Currently Pregnant',
        formulaExpression: '= {{bride_pregnant_yes}}',
        formulaDecimals: 0,
        formulaSubtext: '{{= PCT(bride_pregnant_yes, qualified_couples)}}% of brides',
        color: '#881337',
        bgColor: '#fff1f2',
        borderColor: '#fecdd3',
        borderWidthPx: 1,
        borderRadiusPx: 8,
      },
      {
        id: 'p1_kpi_no_preg',
        kind: 'formula_box',
        label: 'KPI: Do Not Want Pregnancy',
        xPct: 74,
        yPct: 17.2,
        wPct: 22,
        hPct: 8.2,
        zIndex: 12,
        visible: true,
        formulaTitle: 'No Pregnancy Wanted',
        formulaExpression: '= {{bride_dont_want_pregnancy}}',
        formulaDecimals: 0,
        formulaSubtext: '{{= PCT(bride_dont_want_pregnancy, qualified_couples)}}% of brides',
        color: '#78350f',
        bgColor: '#fffbeb',
        borderColor: '#fde68a',
        borderWidthPx: 1,
        borderRadiusPx: 8,
      },
      {
        id: 'p1_tbl_household',
        kind: 'indicator_table',
        label: 'Household & Marriage Counts',
        xPct: 4,
        yPct: 26.5,
        wPct: 45,
        hPct: 33,
        zIndex: 10,
        visible: true,
        tableSourceId: 'counts:couple_household',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p1_tbl_maternal',
        kind: 'indicator_table',
        label: 'Maternal & Pregnancy Counts',
        xPct: 51,
        yPct: 26.5,
        wPct: 45,
        hPct: 33,
        zIndex: 10,
        visible: true,
        tableSourceId: 'counts:maternal_pregnancy',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p1_tbl_age',
        kind: 'crosstab_table',
        label: 'Age Distribution Crosstab',
        xPct: 4,
        yPct: 61,
        wPct: 45,
        hPct: 35,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:age_group',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p1_tbl_civil',
        kind: 'crosstab_table',
        label: 'Civil Status Crosstab',
        xPct: 51,
        yPct: 61,
        wPct: 45,
        hPct: 35,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:civil_status',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
    ],
  };

  const page2: ReportTemplatePage = {
    id: 'page_2',
    title: 'Page 2 — Income, Education, Occupation & Residence Crosstabs',
    blocks: [
      {
        id: 'p2_header',
        kind: 'text',
        label: 'Page 2 Header',
        xPct: 4,
        yPct: 2.5,
        wPct: 92,
        hPct: 4,
        zIndex: 10,
        visible: true,
        text: 'CONSOLIDATED PART 1 SOCIO-ECONOMIC & DEMOGRAPHIC CROSSTABS · {{scope_title}} ({{period_label}})',
        fontFamily: 'sans',
        fontSizePt: 9.5,
        fontWeight: 'bold',
        textAlign: 'left',
        color: '#0f172a',
        borderColor: '#cbd5e1',
        borderWidthPx: 1,
        borderRadiusPx: 6,
        bgColor: '#f8fafc',
        paddingPx: 6,
      },
      {
        id: 'p2_tbl_income',
        kind: 'crosstab_table',
        label: 'Monthly Income Bracket Crosstab',
        xPct: 4,
        yPct: 7.5,
        wPct: 45,
        hPct: 29,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:monthly_income',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p2_tbl_edu',
        kind: 'crosstab_table',
        label: 'Educational Attainment Crosstab',
        xPct: 51,
        yPct: 7.5,
        wPct: 45,
        hPct: 29,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:education',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p2_tbl_occ',
        kind: 'crosstab_table',
        label: 'Occupation / Employment Crosstab',
        xPct: 4,
        yPct: 38,
        wPct: 45,
        hPct: 28,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:occupation',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p2_tbl_rel',
        kind: 'crosstab_table',
        label: 'Religion Crosstab',
        xPct: 51,
        yPct: 38,
        wPct: 45,
        hPct: 28,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:religion',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p2_tbl_cur_addr',
        kind: 'crosstab_table',
        label: 'Current Residence Crosstab',
        xPct: 4,
        yPct: 67.5,
        wPct: 45,
        hPct: 28,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:current_address',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p2_tbl_plan_addr',
        kind: 'crosstab_table',
        label: 'Planned Address Crosstab',
        xPct: 51,
        yPct: 67.5,
        wPct: 45,
        hPct: 28,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:planned_address',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
    ],
  };

  const page3: ReportTemplatePage = {
    id: 'page_3',
    title: 'Page 3 — Family Planning, Counselors, LGUs & Signatories',
    blocks: [
      {
        id: 'p3_header',
        kind: 'text',
        label: 'Page 3 Header',
        xPct: 4,
        yPct: 2.5,
        wPct: 92,
        hPct: 4,
        zIndex: 10,
        visible: true,
        text: 'FAMILY PLANNING, MUNICIPALITY CONSOLIDATION, COUNSELORS & CERTIFICATION · {{scope_title}} ({{period_label}})',
        fontFamily: 'sans',
        fontSizePt: 9.5,
        fontWeight: 'bold',
        textAlign: 'left',
        color: '#0f172a',
        borderColor: '#cbd5e1',
        borderWidthPx: 1,
        borderRadiusPx: 6,
        bgColor: '#f8fafc',
        paddingPx: 6,
      },
      {
        id: 'p3_tbl_fp_counts',
        kind: 'indicator_table',
        label: 'Family Planning Counts',
        xPct: 4,
        yPct: 7.5,
        wPct: 45,
        hPct: 20,
        zIndex: 10,
        visible: true,
        tableSourceId: 'counts:family_planning',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p3_tbl_desired_kids',
        kind: 'crosstab_table',
        label: 'Desired Number of Children',
        xPct: 51,
        yPct: 7.5,
        wPct: 45,
        hPct: 20,
        zIndex: 10,
        visible: true,
        tableSourceId: 'crosstab:desired_children',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p3_tbl_munis',
        kind: 'indicator_table',
        label: 'Municipality Accomplishment Breakdown',
        xPct: 4,
        yPct: 29,
        wPct: 92,
        hPct: 28,
        zIndex: 10,
        visible: true,
        tableSourceId: 'builtin:municipality_summary',
        tableCompact: true,
        tableFontSizePt: 7.8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p3_tbl_counselors',
        kind: 'indicator_table',
        label: 'Conducting Accredited Counselors',
        xPct: 4,
        yPct: 58.5,
        wPct: 92,
        hPct: 24,
        zIndex: 10,
        visible: true,
        tableSourceId: 'builtin:conducting_counselors',
        tableCompact: true,
        tableFontSizePt: 8,
        tableHeaderBg: '#0f172a',
        tableHeaderColor: '#ffffff',
      },
      {
        id: 'p3_sig_prepared',
        kind: 'text',
        label: 'Signatory: Prepared By',
        xPct: 4,
        yPct: 84.5,
        wPct: 43,
        hPct: 12,
        zIndex: 12,
        visible: true,
        text: 'Prepared and Certified True by:\n\n\n______________________________\n{{prepared_by}}\n{{prepared_by_role}}',
        fontFamily: 'sans',
        fontSizePt: 8.5,
        fontWeight: 'medium',
        textAlign: 'left',
        color: '#0f172a',
        paddingPx: 4,
      },
      {
        id: 'p3_sig_noted',
        kind: 'text',
        label: 'Signatory: Noted By',
        xPct: 53,
        yPct: 84.5,
        wPct: 43,
        hPct: 12,
        zIndex: 12,
        visible: true,
        text: 'Reviewed and Noted by:\n\n\n______________________________\n{{noted_by}}\n{{scope_level}}: {{scope_title}}',
        fontFamily: 'sans',
        fontSizePt: 8.5,
        fontWeight: 'medium',
        textAlign: 'left',
        color: '#0f172a',
        paddingPx: 4,
      },
    ],
  };

  return {
    version: 1,
    name: 'PPO Iloilo Standard Consolidated PMOC Report',
    paperSize: 'a4',
    orientation: 'portrait',
    marginMm: 8,
    showPageNumbers: true,
    pages: [page1, page2, page3],
    updatedAt: nowIso,
  };
}

export function normalizeReportTemplateConfig(
  raw: any,
  updatedAt?: string
): ConsolidatedReportTemplate | null {
  const candidate = raw?.reportTemplate || raw;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !Array.isArray(candidate.pages) ||
    candidate.pages.length === 0
  ) {
    return null;
  }
  const validPaper = ['a4', 'letter', 'legal', 'folio'].includes(candidate.paperSize)
    ? candidate.paperSize
    : 'a4';
  const validOrientation = candidate.orientation === 'landscape' ? 'landscape' : 'portrait';
  return {
    version: typeof candidate.version === 'number' ? candidate.version : 1,
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : 'PPO Iloilo Standard Consolidated PMOC Report',
    paperSize: validPaper,
    orientation: validOrientation,
    marginMm:
      typeof candidate.marginMm === 'number' && Number.isFinite(candidate.marginMm)
        ? Math.max(0, Math.min(25, candidate.marginMm))
        : 8,
    showPageNumbers: candidate.showPageNumbers !== false,
    pages: candidate.pages.map((p: any, idx: number) => ({
      id: typeof p?.id === 'string' && p.id ? p.id : `page_${idx + 1}`,
      title:
        typeof p?.title === 'string' && p.title.trim() ? p.title.trim() : `Page ${idx + 1}`,
      backgroundImageUrl:
        typeof p?.backgroundImageUrl === 'string' ? p.backgroundImageUrl : undefined,
      backgroundOpacity:
        typeof p?.backgroundOpacity === 'number' ? p.backgroundOpacity : 0.25,
      blocks: Array.isArray(p?.blocks)
        ? p.blocks.map((b: any, bIdx: number) =>
            clampReportBlockGeometry({
              ...b,
              id: typeof b?.id === 'string' && b.id ? b.id : `blk_${idx}_${bIdx}`,
              kind: b?.kind || 'text',
              label: typeof b?.label === 'string' && b.label ? b.label : `Block ${bIdx + 1}`,
              zIndex: typeof b?.zIndex === 'number' ? b.zIndex : 10,
              visible: b?.visible !== false,
            })
          )
        : [],
    })),
    updatedAt:
      typeof candidate.updatedAt === 'string'
        ? candidate.updatedAt
        : updatedAt || new Date().toISOString(),
    updatedBy: typeof candidate.updatedBy === 'string' ? candidate.updatedBy : undefined,
  };
}
