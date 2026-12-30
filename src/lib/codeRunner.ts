import {
  type BitWidth,
  type ShiftOp,
  type Signedness,
  type StandardDiagnostic,
  analyzeStandardRules,
  displayValue,
  formatDecimalWithSeparators,
  getTypeInfo,
  normalizeUnsigned,
  toHexString,
} from './bitwise';

export interface TypeSpec {
  width: BitWidth;
  signedness: Signedness;
  label: string;
}

export interface VariableSnapshot {
  name: string;
  typeLabel: string;
  width: BitWidth;
  signedness: Signedness;
  unsignedValue: bigint;
  displayText: string;
  hexText: string;
}

export interface TraceStep {
  id: number;
  lineNumber: number; // 1-indexed
  source: string;
  label: string;
  isSubStep: boolean;
  kind: 'decl' | 'assign' | 'shift' | 'rotate' | 'bitwise' | 'unary' | 'arith' | 'cast' | 'output' | 'expr';
  targetVar: string | null;
  width: BitWidth;
  signedness: Signedness;
  op: string;
  shiftOp: ShiftOp | null;
  shiftAmount: number | null;
  before: bigint; // operand A (unsigned, masked to width)
  operandB: bigint | null; // mask or RHS operand for binary ops
  after: bigint; // result (unsigned, masked to width)
  explanation: string;
  diagnostics: StandardDiagnostic[];
  variables: VariableSnapshot[];
}

export interface CodeRunResult {
  ok: boolean;
  error: { lineNumber: number; message: string } | null;
  steps: TraceStep[];
  finalVariables: VariableSnapshot[];
  outputs: { lineNumber: number; text: string }[];
  totalLines: number;
}

export interface CodePreset {
  id: string;
  title: string;
  summary: string;
  code: string;
}

export const CODE_PRESETS: CodePreset[] = [
  {
    id: 'chained-shifts',
    title: 'Chained shifts',
    summary: 'uint8_t · << and >>=',
    code: `// Step through each line to watch bits move
uint8_t x = 13;        // 0b00001101
uint8_t y = x << 2;    // multiply by 4 (52)
y >>= 1;               // divide by 2 (26)
uint8_t z = y | 0x80;  // set sign / MSB bit`,
  },
  {
    id: 'rgb565-pack',
    title: 'RGB565 pixel pack',
    summary: 'uint16_t · << and |',
    code: `// Pack 5-bit R, 6-bit G, 5-bit B into 16 bits
uint16_t r = 0x1F;
uint16_t g = 0x2A;
uint16_t b = 0x0C;
uint16_t pixel = (r << 11) | (g << 5) | b;
uint16_t extractG = (pixel >> 5) & 0x3F;`,
  },
  {
    id: 'signed-arith',
    title: 'Signed arithmetic >>',
    summary: 'int8_t · sign extension',
    code: `// Arithmetic right shift fills high bits with 1
int8_t neg = -40;
int8_t s1 = neg >> 1;  // -20
int8_t s2 = neg >> 2;  // -10
int8_t odd = -5;
int8_t floored = odd >> 1; // -3 (floors toward -inf)`,
  },
  {
    id: 'overflow-ub',
    title: 'Overflow & UB demo',
    summary: 'uint8_t / uint32_t',
    code: `// Compare 8-bit wrapping vs 32-bit UB shift
uint8_t a = 200;
uint8_t wrapped = a << 1;  // bit 7 drops out -> 144
uint32_t mask = 1U << 31;  // safe unsigned MSB mask
uint32_t bad = mask << 32; // UB: count >= width`,
  },
  {
    id: 'rotate-xor',
    title: 'C++20 rotate & XOR',
    summary: 'uint16_t · std::rotl/rotr',
    code: `#include <bit>
uint16_t v = 0b11010010_00001111;
uint16_t r1 = std::rotl(v, 4);
uint16_t r2 = std::rotr(r1, 4);
uint16_t diff = v ^ r1;`,
  },
  {
    id: 'wide-128',
    title: '128-bit word jump',
    summary: '__uint128_t · << 64',
    code: `// Move a 64-bit tag into the upper 64-bit half
unsigned __int128 lo = 0xDEADBEEFCAFEBABE;
unsigned __int128 hi = lo << 64;
unsigned __int128 both = hi | lo;`,
  },
  {
    id: 'wide-256',
    title: '256-bit mask shift',
    summary: 'uint256_t · << 128',
    code: `// Shift across a 256-bit cryptographic register
uint256_t key = 0x00FF11EE22DD33CC;
uint256_t shifted = key << 128;
uint256_t rotated = std::rotr(shifted, 64);`,
  },
];

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

type TokenType =
  | 'number'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'langle'
  | 'rangle'
  | 'lbrace'
  | 'rbrace'
  | 'semi'
  | 'comma'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  line: number;
}

class ParseError extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

const MULTI_OPS = ['<<=', '>>=', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];
const SINGLE_OPS = new Set(['=', '+', '-', '*', '/', '%', '&', '|', '^', '~']);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;

  while (i < n) {
    const ch = source[i];

    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line++;
        i++;
      }
      if (i >= n) {
        throw new ParseError(line, 'Unterminated /* block comment.');
      }
      i += 2;
      continue;
    }

    // Preprocessor directive (#include, #define, etc.)
    if (ch === '#') {
      while (i < n && source[i] !== '\n') i++;
      continue;
    }

    // Numbers: decimal, 0x hex, 0b binary, 0o/leading-0 octal (supports ' and _ separators and U/L/LL/ULL)
    if (/[0-9]/.test(ch)) {
      const start = i;
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        i += 2;
        while (i < n && /[0-9a-fA-F_']/.test(source[i])) i++;
      } else if (ch === '0' && (source[i + 1] === 'b' || source[i + 1] === 'B')) {
        i += 2;
        while (i < n && /[01_']/.test(source[i])) i++;
      } else if (ch === '0' && (source[i + 1] === 'o' || source[i + 1] === 'O')) {
        i += 2;
        while (i < n && /[0-7_']/.test(source[i])) i++;
      } else {
        while (i < n && /[0-9_']/.test(source[i])) i++;
      }
      // Consume integer literal suffix (u, U, l, L, ll, LL, ull, ULL, etc.)
      while (i < n && /[uUlL]/.test(source[i])) i++;
      tokens.push({ type: 'number', value: source.slice(start, i), line });
      continue;
    }

    // Identifiers (including C++ namespace `::`)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < n && /[a-zA-Z0-9_:]/.test(source[i])) {
        if (source[i] === ':' && source[i + 1] === ':') {
          i += 2;
        } else if (source[i] === ':') {
          break;
        } else {
          i++;
        }
      }
      tokens.push({ type: 'ident', value: source.slice(start, i), line });
      continue;
    }

    // String literals (for skipping std::cout messages gracefully)
    if (ch === '"') {
      const start = i;
      i++;
      while (i < n && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < n) {
          if (source[i + 1] === '\n') line++;
          i += 2;
        } else {
          if (source[i] === '\n') line++;
          i++;
        }
      }
      i++;
      tokens.push({ type: 'ident', value: source.slice(start, i), line });
      continue;
    }

    // Multi-character operators
    let matchedMulti = false;
    for (const op of MULTI_OPS) {
      if (source.startsWith(op, i)) {
        tokens.push({ type: 'op', value: op, line });
        i += op.length;
        matchedMulti = true;
        break;
      }
    }
    if (matchedMulti) continue;

    if (SINGLE_OPS.has(ch)) {
      tokens.push({ type: 'op', value: ch, line });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, line });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, line });
      i++;
      continue;
    }
    if (ch === '<') {
      tokens.push({ type: 'langle', value: ch, line });
      i++;
      continue;
    }
    if (ch === '>') {
      tokens.push({ type: 'rangle', value: ch, line });
      i++;
      continue;
    }
    if (ch === '{') {
      tokens.push({ type: 'lbrace', value: ch, line });
      i++;
      continue;
    }
    if (ch === '}') {
      tokens.push({ type: 'rbrace', value: ch, line });
      i++;
      continue;
    }
    if (ch === ';') {
      tokens.push({ type: 'semi', value: ch, line });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, line });
      i++;
      continue;
    }

    throw new ParseError(line, `Unexpected character "${ch}".`);
  }

  tokens.push({ type: 'eof', value: '', line });
  return tokens;
}

// ---------------------------------------------------------------------------
// Literal & Type Helpers
// ---------------------------------------------------------------------------

function parseLiteral(raw: string, line: number): { value: bigint; inferredUnsigned: boolean; inferredWidth: BitWidth } {
  const hasU = /[uU]/.test(raw);
  const cleaned = raw.replace(/[uUlL_']/g, '');
  let val: bigint;

  try {
    if (/^0[xX][0-9a-fA-F]+$/.test(cleaned)) {
      val = BigInt(cleaned);
    } else if (/^0[bB][01]+$/.test(cleaned)) {
      val = BigInt(cleaned);
    } else if (/^0[oO][0-7]+$/.test(cleaned)) {
      val = BigInt(cleaned);
    } else if (/^0[0-7]+$/.test(cleaned)) {
      val = BigInt('0o' + cleaned.slice(1));
    } else if (/^[0-9]+$/.test(cleaned)) {
      val = BigInt(cleaned);
    } else {
      throw new ParseError(line, `Invalid integer literal "${raw}".`);
    }
  } catch (e) {
    if (e instanceof ParseError) throw e;
    throw new ParseError(line, `Could not parse integer literal "${raw}".`);
  }

  const ll = /ll/i.test(raw);
  const hasHexOrBin = /^0[xXbBoO]/.test(cleaned);
  let inferredWidth: BitWidth = ll ? 64 : 32;
  if (val >= 1n << 128n) inferredWidth = 256;
  else if (val >= 1n << 64n) inferredWidth = 128;
  else if (val >= 1n << 32n) inferredWidth = 64;
  else if (val >= 1n << 31n && !hasU && !hasHexOrBin) inferredWidth = 64;

  return {
    value: val,
    inferredUnsigned: hasU || (hasHexOrBin && val >= 1n << BigInt(inferredWidth - 1)),
    inferredWidth,
  };
}

function widenWidth(a: BitWidth, b: BitWidth): BitWidth {
  return a >= b ? a : b;
}

const SIMPLE_TYPE_MAP: Record<string, TypeSpec> = {
  uint8_t: { width: 8, signedness: 'unsigned', label: 'uint8_t' },
  'std::uint8_t': { width: 8, signedness: 'unsigned', label: 'uint8_t' },
  int8_t: { width: 8, signedness: 'signed', label: 'int8_t' },
  'std::int8_t': { width: 8, signedness: 'signed', label: 'int8_t' },
  uint16_t: { width: 16, signedness: 'unsigned', label: 'uint16_t' },
  'std::uint16_t': { width: 16, signedness: 'unsigned', label: 'uint16_t' },
  int16_t: { width: 16, signedness: 'signed', label: 'int16_t' },
  'std::int16_t': { width: 16, signedness: 'signed', label: 'int16_t' },
  uint32_t: { width: 32, signedness: 'unsigned', label: 'uint32_t' },
  'std::uint32_t': { width: 32, signedness: 'unsigned', label: 'uint32_t' },
  int32_t: { width: 32, signedness: 'signed', label: 'int32_t' },
  'std::int32_t': { width: 32, signedness: 'signed', label: 'int32_t' },
  uint64_t: { width: 64, signedness: 'unsigned', label: 'uint64_t' },
  'std::uint64_t': { width: 64, signedness: 'unsigned', label: 'uint64_t' },
  int64_t: { width: 64, signedness: 'signed', label: 'int64_t' },
  'std::int64_t': { width: 64, signedness: 'signed', label: 'int64_t' },
  size_t: { width: 64, signedness: 'unsigned', label: 'size_t' },
  'std::size_t': { width: 64, signedness: 'unsigned', label: 'size_t' },
  uint128_t: { width: 128, signedness: 'unsigned', label: 'uint128_t' },
  __uint128_t: { width: 128, signedness: 'unsigned', label: '__uint128_t' },
  __int128: { width: 128, signedness: 'signed', label: '__int128' },
  __int128_t: { width: 128, signedness: 'signed', label: '__int128' },
  int128_t: { width: 128, signedness: 'signed', label: 'int128_t' },
  uint256_t: { width: 256, signedness: 'unsigned', label: 'uint256_t' },
  int256_t: { width: 256, signedness: 'signed', label: 'int256_t' },
  'boost::multiprecision::uint256_t': { width: 256, signedness: 'unsigned', label: 'uint256_t' },
  'boost::multiprecision::int256_t': { width: 256, signedness: 'signed', label: 'int256_t' },
  'boost::uint256_t': { width: 256, signedness: 'unsigned', label: 'uint256_t' },
  'boost::int256_t': { width: 256, signedness: 'signed', label: 'int256_t' },
  char: { width: 8, signedness: 'signed', label: 'char' },
  short: { width: 16, signedness: 'signed', label: 'short' },
  int: { width: 32, signedness: 'signed', label: 'int' },
  long: { width: 64, signedness: 'signed', label: 'long' },
  unsigned: { width: 32, signedness: 'unsigned', label: 'unsigned' },
  signed: { width: 32, signedness: 'signed', label: 'int' },
};

const TYPE_QUALIFIERS = new Set(['const', 'constexpr', 'volatile', 'static', 'mutable']);

interface EvalValue {
  unsigned: bigint;
  width: BitWidth;
  signedness: Signedness;
  repr: string;
}

interface VarRecord {
  name: string;
  type: TypeSpec;
  unsigned: bigint;
}

// ---------------------------------------------------------------------------
// Recursive-Descent Parser + Evaluator
// ---------------------------------------------------------------------------

function makeSnapshot(vars: Map<string, VarRecord>): VariableSnapshot[] {
  const list: VariableSnapshot[] = [];
  for (const v of vars.values()) {
    const val = displayValue(v.unsigned, v.type.width, v.type.signedness);
    const hex = '0x' + toHexString(v.unsigned, v.type.width);
    list.push({
      name: v.name,
      typeLabel: v.type.label,
      width: v.type.width,
      signedness: v.type.signedness,
      unsignedValue: v.unsigned,
      displayText:
        formatDecimalWithSeparators(val).length > 22
          ? `${formatDecimalWithSeparators(val).slice(0, 14)}…${formatDecimalWithSeparators(val).slice(-4)}`
          : formatDecimalWithSeparators(val),
      hexText: v.type.width <= 32 ? hex : `${hex.slice(0, 10)}…${hex.slice(-6)}`,
    });
  }
  return list;
}

function compactHex(val: bigint, width: BitWidth): string {
  const hex = '0x' + toHexString(val, width);
  return width <= 32 ? hex : `${hex.slice(0, 10)}…${hex.slice(-6)}`;
}

function compactDec(val: bigint, width: BitWidth, signedness: Signedness): string {
  const s = formatDecimalWithSeparators(displayValue(val, width, signedness));
  return s.length > 20 ? `${s.slice(0, 12)}…${s.slice(-4)}` : s;
}

export function executeCode(rawCode: string): CodeRunResult {
  const lines = rawCode.split('\n');
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return {
      ok: true,
      error: null,
      steps: [],
      finalVariables: [],
      outputs: [],
      totalLines: lines.length,
    };
  }

  let tokens: Token[];
  try {
    tokens = tokenize(rawCode);
  } catch (err) {
    const pe = err as ParseError;
    return {
      ok: false,
      error: { lineNumber: pe.line || 1, message: pe.message },
      steps: [],
      finalVariables: [],
      outputs: [],
      totalLines: lines.length,
    };
  }

  let pos = 0;
  const peek = (offset = 0): Token => tokens[Math.min(pos + offset, tokens.length - 1)];
  const next = (): Token => tokens[pos++];
  const vars = new Map<string, VarRecord>();
  const steps: TraceStep[] = [];
  const outputs: { lineNumber: number; text: string }[] = [];
  let nextStepId = 1;

  const getLineText = (lineNum: number): string => (lines[lineNum - 1] ?? '').trim();

  const pushStep = (partial: Omit<TraceStep, 'id' | 'variables'>) => {
    steps.push({
      ...partial,
      id: nextStepId++,
      variables: makeSnapshot(vars),
    });
  };

  // Attempts to parse a C/C++ type at `startPos`. Returns null if not a type.
  const tryParseType = (startPos: number): { spec: TypeSpec; isAuto: boolean; endPos: number } | null => {
    let p = startPos;
    const tokAt = (idx: number) => tokens[Math.min(idx, tokens.length - 1)];

    while (tokAt(p).type === 'ident' && TYPE_QUALIFIERS.has(tokAt(p).value)) {
      p++;
    }

    const first = tokAt(p);
    if (first.type !== 'ident') return null;

    if (first.value === 'auto') {
      return {
        spec: { width: 32, signedness: 'unsigned', label: 'auto' },
        isAuto: true,
        endPos: p + 1,
      };
    }

    // Handle C23 `_BitInt(N)` and `unsigned _BitInt(N)` / `signed _BitInt(N)`
    if (
      (first.value === 'unsigned' || first.value === 'signed') &&
      tokAt(p + 1).type === 'ident' &&
      tokAt(p + 1).value === '_BitInt' &&
      tokAt(p + 2).type === 'lparen' &&
      tokAt(p + 3).type === 'number' &&
      tokAt(p + 4).type === 'rparen'
    ) {
      const bitNum = Number(tokAt(p + 3).value.replace(/[^0-9]/g, ''));
      const width: BitWidth =
        bitNum <= 8 ? 8 : bitNum <= 16 ? 16 : bitNum <= 32 ? 32 : bitNum <= 64 ? 64 : bitNum <= 128 ? 128 : 256;
      const signedness: Signedness = first.value === 'unsigned' ? 'unsigned' : 'signed';
      return {
        spec: {
          width,
          signedness,
          label: `${first.value === 'unsigned' ? 'unsigned ' : ''}_BitInt(${bitNum})`,
        },
        isAuto: false,
        endPos: p + 5,
      };
    }

    if (
      first.value === '_BitInt' &&
      tokAt(p + 1).type === 'lparen' &&
      tokAt(p + 2).type === 'number' &&
      tokAt(p + 3).type === 'rparen'
    ) {
      const bitNum = Number(tokAt(p + 2).value.replace(/[^0-9]/g, ''));
      const width: BitWidth =
        bitNum <= 8 ? 8 : bitNum <= 16 ? 16 : bitNum <= 32 ? 32 : bitNum <= 64 ? 64 : bitNum <= 128 ? 128 : 256;
      return {
        spec: { width, signedness: 'signed', label: `_BitInt(${bitNum})` },
        isAuto: false,
        endPos: p + 4,
      };
    }

    // Handle multi-word signed/unsigned types
    if (first.value === 'unsigned' || first.value === 'signed') {
      const signedness: Signedness = first.value === 'unsigned' ? 'unsigned' : 'signed';
      const second = tokAt(p + 1);
      if (second.type === 'ident') {
        if (second.value === 'char') {
          return {
            spec: { width: 8, signedness, label: `${first.value} char` },
            isAuto: false,
            endPos: p + 2,
          };
        }
        if (second.value === 'short') {
          const hasInt = tokAt(p + 2).type === 'ident' && tokAt(p + 2).value === 'int';
          return {
            spec: { width: 16, signedness, label: `${first.value} short` },
            isAuto: false,
            endPos: p + (hasInt ? 3 : 2),
          };
        }
        if (second.value === 'int') {
          return {
            spec: { width: 32, signedness, label: `${first.value} int` },
            isAuto: false,
            endPos: p + 2,
          };
        }
        if (second.value === '__int128' || second.value === '__int128_t') {
          return {
            spec: {
              width: 128,
              signedness,
              label: signedness === 'unsigned' ? 'unsigned __int128' : '__int128',
            },
            isAuto: false,
            endPos: p + 2,
          };
        }
        if (second.value === 'long') {
          const third = tokAt(p + 2);
          if (third.type === 'ident' && third.value === 'long') {
            const hasInt = tokAt(p + 3).type === 'ident' && tokAt(p + 3).value === 'int';
            return {
              spec: { width: 64, signedness, label: `${first.value} long long` },
              isAuto: false,
              endPos: p + (hasInt ? 4 : 3),
            };
          }
          const hasInt = third.type === 'ident' && third.value === 'int';
          return {
            spec: { width: 64, signedness, label: `${first.value} long` },
            isAuto: false,
            endPos: p + (hasInt ? 3 : 2),
          };
        }
      }
      return {
        spec: { width: 32, signedness, label: first.value },
        isAuto: false,
        endPos: p + 1,
      };
    }

    // Handle `long long [int]`
    if (first.value === 'long' && tokAt(p + 1).type === 'ident' && tokAt(p + 1).value === 'long') {
      const hasInt = tokAt(p + 2).type === 'ident' && tokAt(p + 2).value === 'int';
      return {
        spec: { width: 64, signedness: 'signed', label: 'long long' },
        isAuto: false,
        endPos: p + (hasInt ? 3 : 2),
      };
    }

    const mapped = SIMPLE_TYPE_MAP[first.value];
    if (mapped) {
      return { spec: mapped, isAuto: false, endPos: p + 1 };
    }

    return null;
  };

  // Track sub-operations produced while evaluating an expression
  let pendingSubSteps: Omit<TraceStep, 'id' | 'variables'>[] = [];
  let currentStmtLine = 1;
  let currentStmtText = '';

  const applyBinary = (
    left: EvalValue,
    right: EvalValue,
    opSymbol: string,
    line: number,
    isTopLevelTarget: TypeSpec | null
  ): EvalValue => {
    const width: BitWidth = isTopLevelTarget
      ? isTopLevelTarget.width
      : opSymbol === '<<' || opSymbol === '>>'
        ? left.width
        : widenWidth(left.width, right.width);
    const signedness: Signedness = isTopLevelTarget
      ? isTopLevelTarget.signedness
      : opSymbol === '<<' || opSymbol === '>>'
        ? left.signedness
        : left.signedness === 'unsigned' || right.signedness === 'unsigned'
          ? 'unsigned'
          : 'signed';

    // Preserve sign extension when widening signed operands (matches C/C++ integer promotion)
    const aPromoted = displayValue(left.unsigned, left.width, left.signedness);
    const bPromoted = displayValue(right.unsigned, right.width, right.signedness);
    const aU = normalizeUnsigned(aPromoted, width);
    const bU = normalizeUnsigned(bPromoted, width);
    const aDisp = displayValue(aU, width, signedness);
    const bDisp = bPromoted;

    if (opSymbol === '<<' || opSymbol === '>>') {
      const shiftOp: ShiftOp = opSymbol === '<<' ? 'shl' : 'shr';
      const shiftAmount = Number(bDisp < 0n ? -1 : bDisp > BigInt(width) ? width : bDisp);
      const safeShift = Math.max(0, Math.min(width, shiftAmount));
      let result: bigint;
      if (shiftOp === 'shl') {
        result = shiftAmount < 0 || shiftAmount >= width ? 0n : normalizeUnsigned(aU << BigInt(safeShift), width);
      } else {
        if (shiftAmount < 0) {
          result = 0n;
        } else if (signedness === 'signed' && aDisp < 0n) {
          result = shiftAmount >= width ? normalizeUnsigned(-1n, width) : normalizeUnsigned(aDisp >> BigInt(safeShift), width);
        } else {
          result = shiftAmount >= width ? 0n : normalizeUnsigned(aU >> BigInt(safeShift), width);
        }
      }

      const diagnostics = analyzeStandardRules(aU, shiftOp, shiftAmount, width, signedness);
      const modeName =
        shiftOp === 'shl'
          ? 'Left shift'
          : signedness === 'signed'
            ? 'Arithmetic right shift'
            : 'Logical right shift';

      pendingSubSteps.push({
        lineNumber: line,
        source: currentStmtText,
        label: `${left.repr} ${opSymbol} ${shiftAmount}`,
        isSubStep: true,
        kind: 'shift',
        targetVar: null,
        width,
        signedness,
        op: opSymbol,
        shiftOp,
        shiftAmount: Math.max(0, Math.min(width, shiftAmount)),
        before: aU,
        operandB: BigInt(Math.max(0, shiftAmount)),
        after: result,
        explanation: `${modeName} by ${shiftAmount} bit${shiftAmount === 1 ? '' : 's'}: ${compactDec(aU, width, signedness)} → ${compactDec(result, width, signedness)} (${compactHex(result, width)}).`,
        diagnostics,
      });

      return {
        unsigned: result,
        width,
        signedness,
        repr: compactHex(result, width),
      };
    }

    // Bitwise &, |, ^
    if (opSymbol === '&' || opSymbol === '|' || opSymbol === '^') {
      const result =
        opSymbol === '&'
          ? aU & bU
          : opSymbol === '|'
            ? aU | bU
            : aU ^ bU;
      const opWord = opSymbol === '&' ? 'AND mask' : opSymbol === '|' ? 'OR merge' : 'XOR toggle';
      pendingSubSteps.push({
        lineNumber: line,
        source: currentStmtText,
        label: `${left.repr} ${opSymbol} ${right.repr}`,
        isSubStep: true,
        kind: 'bitwise',
        targetVar: null,
        width,
        signedness,
        op: opSymbol,
        shiftOp: null,
        shiftAmount: null,
        before: aU,
        operandB: bU,
        after: result,
        explanation: `Bitwise ${opWord}: ${compactHex(aU, width)} ${opSymbol} ${compactHex(bU, width)} = ${compactHex(result, width)} (${compactDec(result, width, signedness)}).`,
        diagnostics: [],
      });
      return {
        unsigned: result,
        width,
        signedness,
        repr: compactHex(result, width),
      };
    }

    // Arithmetic +, -, *, /, %
    let resDisp = 0n;
    if (opSymbol === '+') resDisp = aDisp + bDisp;
    else if (opSymbol === '-') resDisp = aDisp - bDisp;
    else if (opSymbol === '*') resDisp = aDisp * bDisp;
    else if (opSymbol === '/') {
      if (bDisp === 0n) throw new ParseError(line, 'Division by zero.');
      resDisp = aDisp / bDisp;
    } else if (opSymbol === '%') {
      if (bDisp === 0n) throw new ParseError(line, 'Modulo by zero.');
      resDisp = aDisp % bDisp;
    }

    const result = normalizeUnsigned(resDisp, width);
    pendingSubSteps.push({
      lineNumber: line,
      source: currentStmtText,
      label: `${left.repr} ${opSymbol} ${right.repr}`,
      isSubStep: true,
      kind: 'arith',
      targetVar: null,
      width,
      signedness,
      op: opSymbol,
      shiftOp: null,
      shiftAmount: null,
      before: aU,
      operandB: bU,
      after: result,
      explanation: `Arithmetic ${opSymbol}: ${compactDec(aU, width, signedness)} ${opSymbol} ${compactDec(bU, width, signedness)} = ${compactDec(result, width, signedness)}.`,
      diagnostics: [],
    });

    return {
      unsigned: result,
      width,
      signedness,
      repr: compactDec(result, width, signedness),
    };
  };

  // Precedence ladder (C/C++ standard)
  const parseExpr = (): EvalValue => parseBitOr();

  const parseBitOr = (): EvalValue => {
    let left = parseBitXor();
    while (peek().type === 'op' && peek().value === '|') {
      const opTok = next();
      const right = parseBitXor();
      left = applyBinary(left, right, '|', opTok.line, null);
    }
    return left;
  };

  const parseBitXor = (): EvalValue => {
    let left = parseBitAnd();
    while (peek().type === 'op' && peek().value === '^') {
      const opTok = next();
      const right = parseBitAnd();
      left = applyBinary(left, right, '^', opTok.line, null);
    }
    return left;
  };

  const parseBitAnd = (): EvalValue => {
    let left = parseShift();
    while (peek().type === 'op' && peek().value === '&') {
      const opTok = next();
      const right = parseShift();
      left = applyBinary(left, right, '&', opTok.line, null);
    }
    return left;
  };

  const parseShift = (): EvalValue => {
    let left = parseAdd();
    while (peek().type === 'op' && (peek().value === '<<' || peek().value === '>>')) {
      const opTok = next();
      const right = parseAdd();
      left = applyBinary(left, right, opTok.value, opTok.line, null);
    }
    return left;
  };

  const parseAdd = (): EvalValue => {
    let left = parseMul();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const opTok = next();
      const right = parseMul();
      left = applyBinary(left, right, opTok.value, opTok.line, null);
    }
    return left;
  };

  const parseMul = (): EvalValue => {
    let left = parseUnary();
    while (peek().type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const opTok = next();
      const right = parseUnary();
      left = applyBinary(left, right, opTok.value, opTok.line, null);
    }
    return left;
  };

  const parseUnary = (): EvalValue => {
    const tok = peek();

    // C++ static_cast<T>(expr)
    if (
      tok.type === 'ident' &&
      (tok.value === 'static_cast' || tok.value === 'reinterpret_cast') &&
      peek(1).type === 'langle'
    ) {
      next(); // static_cast
      next(); // <
      const parsedType = tryParseType(pos);
      if (!parsedType) {
        throw new ParseError(tok.line, 'Unsupported type inside static_cast<...>.');
      }
      pos = parsedType.endPos;
      if (peek().type !== 'rangle') {
        throw new ParseError(tok.line, 'Expected ">" after type in static_cast.');
      }
      next();
      if (peek().type !== 'lparen') {
        throw new ParseError(tok.line, 'Expected "(" after static_cast<...>.');
      }
      next();
      const inner = parseExpr();
      if (peek().type !== 'rparen') {
        throw new ParseError(tok.line, 'Expected ")" to close static_cast.');
      }
      next();
      const castVal = normalizeUnsigned(inner.unsigned, parsedType.spec.width);
      pendingSubSteps.push({
        lineNumber: tok.line,
        source: currentStmtText,
        label: `static_cast<${parsedType.spec.label}>(${inner.repr})`,
        isSubStep: true,
        kind: 'cast',
        targetVar: null,
        width: parsedType.spec.width,
        signedness: parsedType.spec.signedness,
        op: 'cast',
        shiftOp: null,
        shiftAmount: null,
        before: normalizeUnsigned(inner.unsigned, parsedType.spec.width),
        operandB: null,
        after: castVal,
        explanation: `Cast to ${parsedType.spec.label} (${parsedType.spec.width}-bit ${parsedType.spec.signedness}): ${compactHex(castVal, parsedType.spec.width)}.`,
        diagnostics: [],
      });
      return {
        unsigned: castVal,
        width: parsedType.spec.width,
        signedness: parsedType.spec.signedness,
        repr: compactHex(castVal, parsedType.spec.width),
      };
    }

    // C-style cast: (uint8_t)expr
    if (tok.type === 'lparen') {
      const maybeType = tryParseType(pos + 1);
      if (maybeType && !maybeType.isAuto && tokens[maybeType.endPos]?.type === 'rparen') {
        pos = maybeType.endPos + 1;
        const inner = parseUnary();
        const castVal = normalizeUnsigned(inner.unsigned, maybeType.spec.width);
        return {
          unsigned: castVal,
          width: maybeType.spec.width,
          signedness: maybeType.spec.signedness,
          repr: compactHex(castVal, maybeType.spec.width),
        };
      }
    }

    // Unary +, -, ~
    if (tok.type === 'op' && (tok.value === '~' || tok.value === '-' || tok.value === '+')) {
      next();
      const operand = parseUnary();
      if (tok.value === '+') return operand;
      if (tok.value === '-') {
        const negWidth: BitWidth = operand.width;
        const negated = normalizeUnsigned(-displayValue(operand.unsigned, negWidth, operand.signedness), negWidth);
        return {
          unsigned: negated,
          width: negWidth,
          signedness: 'signed',
          repr: compactDec(negated, negWidth, 'signed'),
        };
      }
      // Bitwise NOT (~)
      const inverted = normalizeUnsigned(~operand.unsigned, operand.width);
      pendingSubSteps.push({
        lineNumber: tok.line,
        source: currentStmtText,
        label: `~${operand.repr}`,
        isSubStep: true,
        kind: 'unary',
        targetVar: null,
        width: operand.width,
        signedness: operand.signedness,
        op: '~',
        shiftOp: null,
        shiftAmount: null,
        before: operand.unsigned,
        operandB: null,
        after: inverted,
        explanation: `Bitwise NOT flips all ${operand.width} bits: ${compactHex(operand.unsigned, operand.width)} → ${compactHex(inverted, operand.width)}.`,
        diagnostics: [],
      });
      return {
        unsigned: inverted,
        width: operand.width,
        signedness: operand.signedness,
        repr: compactHex(inverted, operand.width),
      };
    }

    return parsePrimary();
  };

  const parsePrimary = (): EvalValue => {
    const tok = peek();

    if (tok.type === 'number') {
      next();
      const parsed = parseLiteral(tok.value, tok.line);
      const val = normalizeUnsigned(parsed.value, parsed.inferredWidth);
      return {
        unsigned: val,
        width: parsed.inferredWidth,
        signedness: parsed.inferredUnsigned ? 'unsigned' : 'signed',
        repr: tok.value.replace(/[_']/g, ''),
      };
    }

    if (tok.type === 'lparen') {
      next();
      const inner = parseExpr();
      if (peek().type !== 'rparen') {
        throw new ParseError(tok.line, 'Missing closing ")".');
      }
      next();
      return inner;
    }

    if (tok.type === 'ident') {
      // std::rotl / std::rotr / rotl / rotr
      if (
        (tok.value === 'std::rotl' ||
          tok.value === 'std::rotr' ||
          tok.value === 'rotl' ||
          tok.value === 'rotr') &&
        peek(1).type === 'lparen'
      ) {
        const isLeft = tok.value.endsWith('rotl');
        const shiftOp: ShiftOp = isLeft ? 'rotl' : 'rotr';
        next(); // fn
        next(); // (
        const argVal = parseExpr();
        if (peek().type !== 'comma') {
          throw new ParseError(tok.line, `Expected "," and shift count in ${tok.value}(value, count).`);
        }
        next(); // ,
        const argCount = parseExpr();
        if (peek().type !== 'rparen') {
          throw new ParseError(tok.line, `Expected ")" to close ${tok.value}(...).`);
        }
        next();
        const width = argVal.width;
        const rawCount = Number(displayValue(argCount.unsigned, argCount.width, argCount.signedness));
        const modCount = ((rawCount % width) + width) % width;
        const aU = normalizeUnsigned(argVal.unsigned, width);
        const result =
          modCount === 0
            ? aU
            : isLeft
              ? normalizeUnsigned((aU << BigInt(modCount)) | (aU >> BigInt(width - modCount)), width)
              : normalizeUnsigned((aU >> BigInt(modCount)) | (aU << BigInt(width - modCount)), width);
        const diagnostics = analyzeStandardRules(aU, shiftOp, rawCount, width, argVal.signedness);

        pendingSubSteps.push({
          lineNumber: tok.line,
          source: currentStmtText,
          label: `${tok.value}(${argVal.repr}, ${rawCount})`,
          isSubStep: true,
          kind: 'rotate',
          targetVar: null,
          width,
          signedness: argVal.signedness,
          op: shiftOp,
          shiftOp,
          shiftAmount: modCount,
          before: aU,
          operandB: BigInt(modCount),
          after: result,
          explanation: `Circular rotate ${isLeft ? 'left' : 'right'} by ${modCount} bit${modCount === 1 ? '' : 's'} (mod ${width}): ${compactHex(aU, width)} → ${compactHex(result, width)}.`,
          diagnostics,
        });

        return {
          unsigned: result,
          width,
          signedness: argVal.signedness,
          repr: compactHex(result, width),
        };
      }

      // Constructor-style type cast: uint256_t(0xFF)
      const ctorType = SIMPLE_TYPE_MAP[tok.value];
      if (ctorType && peek(1).type === 'lparen') {
        next();
        next();
        const inner = parseExpr();
        if (peek().type !== 'rparen') {
          throw new ParseError(tok.line, `Expected ")" to close ${tok.value}(...).`);
        }
        next();
        const val = normalizeUnsigned(inner.unsigned, ctorType.width);
        return {
          unsigned: val,
          width: ctorType.width,
          signedness: ctorType.signedness,
          repr: compactHex(val, ctorType.width),
        };
      }

      // Variable lookup
      if (vars.has(tok.value)) {
        next();
        const v = vars.get(tok.value)!;
        return {
          unsigned: v.unsigned,
          width: v.type.width,
          signedness: v.type.signedness,
          repr: v.name,
        };
      }

      throw new ParseError(
        tok.line,
        `Unknown identifier "${tok.value}". Declare it first (e.g. uint8_t ${tok.value} = 0;).`
      );
    }

    throw new ParseError(tok.line, `Unexpected token "${tok.value || 'end of line'}".`);
  };

  try {
    while (peek().type !== 'eof') {
      // Skip stray semicolons or braces (supports `int main() { ... }`)
      if (peek().type === 'semi' || peek().type === 'lbrace' || peek().type === 'rbrace') {
        next();
        continue;
      }

      const stmtTok = peek();
      currentStmtLine = stmtTok.line;
      currentStmtText = getLineText(currentStmtLine);
      pendingSubSteps = [];

      // Skip `using namespace ...;`
      if (stmtTok.type === 'ident' && stmtTok.value === 'using') {
        while (peek().type !== 'semi' && peek().type !== 'eof') next();
        if (peek().type === 'semi') next();
        continue;
      }

      // Gracefully skip `std::cout << ...;` / `cout << ...;` / `printf(...);`
      if (
        stmtTok.type === 'ident' &&
        (stmtTok.value === 'std::cout' || stmtTok.value === 'cout' || stmtTok.value === 'printf')
      ) {
        const startLine = stmtTok.line;
        while (peek().type !== 'semi' && peek().type !== 'eof') next();
        if (peek().type === 'semi') next();
        outputs.push({ lineNumber: startLine, text: getLineText(startLine) });
        continue;
      }

      // Skip `int main(...) {` header cleanly
      if (
        stmtTok.type === 'ident' &&
        stmtTok.value === 'int' &&
        peek(1).type === 'ident' &&
        peek(1).value === 'main'
      ) {
        while (peek().type !== 'lbrace' && peek().type !== 'semi' && peek().type !== 'eof') {
          next();
        }
        if (peek().type === 'lbrace') next();
        continue;
      }

      // Handle `return expr;`
      if (stmtTok.type === 'ident' && stmtTok.value === 'return') {
        next();
        if (peek().type !== 'semi' && peek().type !== 'eof') {
          const retVal = parseExpr();
          if (peek().type === 'semi') next();
          // Don't clutter with trivial `return 0;` unless it has sub-steps
          if (pendingSubSteps.length > 0) {
            for (const sub of pendingSubSteps) pushStep(sub);
            pushStep({
              lineNumber: stmtTok.line,
              source: currentStmtText,
              label: `return ${compactDec(retVal.unsigned, retVal.width, retVal.signedness)}`,
              isSubStep: false,
              kind: 'expr',
              targetVar: null,
              width: retVal.width,
              signedness: retVal.signedness,
              op: 'return',
              shiftOp: null,
              shiftAmount: null,
              before: retVal.unsigned,
              operandB: null,
              after: retVal.unsigned,
              explanation: `Returns ${compactDec(retVal.unsigned, retVal.width, retVal.signedness)} (${compactHex(retVal.unsigned, retVal.width)}).`,
              diagnostics: [],
            });
          }
        } else if (peek().type === 'semi') {
          next();
        }
        continue;
      }

      // 1) Variable declaration: <type> <name> [= <expr>];
      const maybeDecl = tryParseType(pos);
      if (
        maybeDecl &&
        tokens[maybeDecl.endPos]?.type === 'ident' &&
        tokens[maybeDecl.endPos + 1]?.type !== 'lparen'
      ) {
        pos = maybeDecl.endPos;
        const nameTok = next();
        const varName = nameTok.value;
        let finalVal: EvalValue;

        if (peek().type === 'op' && peek().value === '=') {
          next();
          const rhs = parseExpr();
          const targetSpec: TypeSpec = maybeDecl.isAuto
            ? {
                width: rhs.width,
                signedness: rhs.signedness,
                label: getTypeInfo(rhs.width, rhs.signedness).cType,
              }
            : maybeDecl.spec;
          const masked = normalizeUnsigned(rhs.unsigned, targetSpec.width);
          finalVal = {
            unsigned: masked,
            width: targetSpec.width,
            signedness: targetSpec.signedness,
            repr: varName,
          };
          vars.set(varName, { name: varName, type: targetSpec, unsigned: masked });
        } else {
          if (maybeDecl.isAuto) {
            throw new ParseError(stmtTok.line, `"auto ${varName}" requires an initializer (e.g. = 0).`);
          }
          vars.set(varName, { name: varName, type: maybeDecl.spec, unsigned: 0n });
          finalVal = {
            unsigned: 0n,
            width: maybeDecl.spec.width,
            signedness: maybeDecl.spec.signedness,
            repr: varName,
          };
        }

        if (peek().type === 'semi') next();

        // If the RHS had a single direct shift/rotate/bitwise step, promote its visual details onto the statement step!
        if (pendingSubSteps.length === 1 && (pendingSubSteps[0].kind === 'shift' || pendingSubSteps[0].kind === 'rotate' || pendingSubSteps[0].kind === 'bitwise' || pendingSubSteps[0].kind === 'unary')) {
          const only = pendingSubSteps[0];
          const v = vars.get(varName)!;
          const coercedAfter = normalizeUnsigned(only.after, v.type.width);
          const coercedBefore = normalizeUnsigned(only.before, v.type.width);
          const diag =
            only.shiftOp && only.shiftAmount !== null
              ? analyzeStandardRules(coercedBefore, only.shiftOp, only.shiftAmount, v.type.width, v.type.signedness)
              : only.diagnostics;
          pushStep({
            ...only,
            label: `${v.type.label} ${varName} = ${compactHex(coercedAfter, v.type.width)}`,
            isSubStep: false,
            targetVar: varName,
            width: v.type.width,
            signedness: v.type.signedness,
            before: coercedBefore,
            after: coercedAfter,
            operandB: only.operandB !== null && only.kind === 'bitwise' ? normalizeUnsigned(only.operandB, v.type.width) : only.operandB,
            explanation: `${varName} (${v.type.label}): ${only.explanation}`,
            diagnostics: diag,
          });
        } else {
          for (const sub of pendingSubSteps) pushStep(sub);
          const v = vars.get(varName)!;
          pushStep({
            lineNumber: stmtTok.line,
            source: currentStmtText,
            label: `${v.type.label} ${varName} = ${compactDec(v.unsigned, v.type.width, v.type.signedness)}`,
            isSubStep: false,
            kind: 'decl',
            targetVar: varName,
            width: v.type.width,
            signedness: v.type.signedness,
            op: '=',
            shiftOp: null,
            shiftAmount: null,
            before: v.unsigned,
            operandB: null,
            after: finalVal.unsigned,
            explanation: `Declared ${v.type.label} ${varName} = ${compactDec(v.unsigned, v.type.width, v.type.signedness)} (${compactHex(v.unsigned, v.type.width)}).`,
            diagnostics: [],
          });
        }
        continue;
      }

      // 2) Assignment or compound assignment: <var> (= | <<= | >>= | &= | |= | ^= | += | -=) <expr>;
      if (
        stmtTok.type === 'ident' &&
        peek(1).type === 'op' &&
        (peek(1).value === '=' || peek(1).value.endsWith('='))
      ) {
        const varTok = next();
        const opTok = next();
        const existing = vars.get(varTok.value);
        if (!existing) {
          throw new ParseError(
            varTok.line,
            `Variable "${varTok.value}" is not declared yet. Try "uint8_t ${varTok.value} = ...;" or "uint32_t ${varTok.value} = ...;".`
          );
        }

        const rhs = parseExpr();
        if (peek().type === 'semi') next();

        const beforeVal = existing.unsigned;
        if (opTok.value === '=') {
          const masked = normalizeUnsigned(rhs.unsigned, existing.type.width);
          existing.unsigned = masked;

          if (pendingSubSteps.length === 1 && (pendingSubSteps[0].kind === 'shift' || pendingSubSteps[0].kind === 'rotate' || pendingSubSteps[0].kind === 'bitwise' || pendingSubSteps[0].kind === 'unary')) {
            const only = pendingSubSteps[0];
            const coercedBefore = normalizeUnsigned(only.before, existing.type.width);
            const coercedAfter = normalizeUnsigned(only.after, existing.type.width);
            const diag =
              only.shiftOp && only.shiftAmount !== null
                ? analyzeStandardRules(coercedBefore, only.shiftOp, only.shiftAmount, existing.type.width, existing.type.signedness)
                : only.diagnostics;
            pushStep({
              ...only,
              label: `${existing.name} = ${compactHex(coercedAfter, existing.type.width)}`,
              isSubStep: false,
              targetVar: existing.name,
              width: existing.type.width,
              signedness: existing.type.signedness,
              before: coercedBefore,
              after: coercedAfter,
              operandB: only.operandB !== null && only.kind === 'bitwise' ? normalizeUnsigned(only.operandB, existing.type.width) : only.operandB,
              explanation: `Updated ${existing.name}: ${only.explanation}`,
              diagnostics: diag,
            });
          } else {
            for (const sub of pendingSubSteps) pushStep(sub);
            pushStep({
              lineNumber: varTok.line,
              source: currentStmtText,
              label: `${existing.name} = ${compactDec(masked, existing.type.width, existing.type.signedness)}`,
              isSubStep: false,
              kind: 'assign',
              targetVar: existing.name,
              width: existing.type.width,
              signedness: existing.type.signedness,
              op: '=',
              shiftOp: null,
              shiftAmount: null,
              before: beforeVal,
              operandB: null,
              after: masked,
              explanation: `Assigned ${existing.name} from ${compactHex(beforeVal, existing.type.width)} to ${compactHex(masked, existing.type.width)}.`,
              diagnostics: [],
            });
          }
        } else {
          // Compound assignment (e.g. x <<= 2)
          const baseOp = opTok.value.slice(0, -1);
          const leftVal: EvalValue = {
            unsigned: beforeVal,
            width: existing.type.width,
            signedness: existing.type.signedness,
            repr: existing.name,
          };
          // Flush any sub-steps from evaluating RHS first
          for (const sub of pendingSubSteps) pushStep(sub);
          pendingSubSteps = [];
          const res = applyBinary(leftVal, rhs, baseOp, varTok.line, existing.type);
          existing.unsigned = res.unsigned;
          const mainOpStep = pendingSubSteps[pendingSubSteps.length - 1];
          if (mainOpStep) {
            pushStep({
              ...mainOpStep,
              label: `${existing.name} ${opTok.value} ${rhs.repr}`,
              isSubStep: false,
              targetVar: existing.name,
              explanation: `${existing.name} ${opTok.value} ${rhs.repr}: ${compactDec(beforeVal, existing.type.width, existing.type.signedness)} → ${compactDec(res.unsigned, existing.type.width, existing.type.signedness)}.`,
            });
          }
        }
        continue;
      }

      // 3) Bare expression (e.g. `13 << 2` or `(uint8_t)200 << 1`)
      const exprVal = parseExpr();
      if (peek().type === 'semi') next();

      if (pendingSubSteps.length === 1) {
        pushStep({ ...pendingSubSteps[0], isSubStep: false });
      } else if (pendingSubSteps.length > 1) {
        for (const sub of pendingSubSteps) pushStep(sub);
      } else {
        pushStep({
          lineNumber: stmtTok.line,
          source: currentStmtText,
          label: compactDec(exprVal.unsigned, exprVal.width, exprVal.signedness),
          isSubStep: false,
          kind: 'expr',
          targetVar: null,
          width: exprVal.width,
          signedness: exprVal.signedness,
          op: '=',
          shiftOp: null,
          shiftAmount: null,
          before: exprVal.unsigned,
          operandB: null,
          after: exprVal.unsigned,
          explanation: `Evaluates to ${compactDec(exprVal.unsigned, exprVal.width, exprVal.signedness)} (${compactHex(exprVal.unsigned, exprVal.width)}).`,
          diagnostics: [],
        });
      }
    }

    return {
      ok: true,
      error: null,
      steps,
      finalVariables: makeSnapshot(vars),
      outputs,
      totalLines: lines.length,
    };
  } catch (err) {
    const pe = err as ParseError;
    return {
      ok: false,
      error: {
        lineNumber: pe.line || currentStmtLine || 1,
        message: pe.message || 'Could not parse C/C++ code.',
      },
      steps,
      finalVariables: makeSnapshot(vars),
      outputs,
      totalLines: lines.length,
    };
  }
}
