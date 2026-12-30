export type BitWidth = 8 | 16 | 32 | 64 | 128 | 256;
export type ShiftOp = 'shl' | 'shr' | 'rotl' | 'rotr';
export type Signedness = 'unsigned' | 'signed';
export type InputBase = 'dec' | 'hex' | 'bin' | 'oct';
export type BitOrigin = 'original' | 'fill-zero' | 'fill-sign' | 'wrap';

export const BIT_WIDTHS: BitWidth[] = [8, 16, 32, 64, 128, 256];

export const OP_META: Record<
  ShiftOp,
  {
    symbol: string;
    shortLabel: string;
    name: string;
    direction: 'left' | 'right';
    isRotate: boolean;
  }
> = {
  shl: {
    symbol: '<<',
    shortLabel: '<< Left',
    name: 'Left Shift',
    direction: 'left',
    isRotate: false,
  },
  shr: {
    symbol: '>>',
    shortLabel: '>> Right',
    name: 'Right Shift',
    direction: 'right',
    isRotate: false,
  },
  rotl: {
    symbol: 'rotl',
    shortLabel: 'Rotate L',
    name: 'Rotate Left',
    direction: 'left',
    isRotate: true,
  },
  rotr: {
    symbol: 'rotr',
    shortLabel: 'Rotate R',
    name: 'Rotate Right',
    direction: 'right',
    isRotate: true,
  },
};

export interface TypeInfo {
  cType: string;
  cppType: string;
  header: string;
  literalSuffix: string;
  standardNote: string;
}

export function getTypeInfo(width: BitWidth, signedness: Signedness): TypeInfo {
  const isSigned = signedness === 'signed';
  switch (width) {
    case 8:
      return {
        cType: isSigned ? 'int8_t' : 'uint8_t',
        cppType: isSigned ? 'int8_t' : 'uint8_t',
        header: '#include <cstdint>',
        literalSuffix: '',
        standardNote: 'Promotes to int before shifting in C/C++',
      };
    case 16:
      return {
        cType: isSigned ? 'int16_t' : 'uint16_t',
        cppType: isSigned ? 'int16_t' : 'uint16_t',
        header: '#include <cstdint>',
        literalSuffix: '',
        standardNote: 'Promotes to int before shifting in C/C++',
      };
    case 32:
      return {
        cType: isSigned ? 'int32_t' : 'uint32_t',
        cppType: isSigned ? 'int32_t' : 'uint32_t',
        header: '#include <cstdint>',
        literalSuffix: isSigned ? '' : 'U',
        standardNote: 'Native 32-bit fixed-width integer',
      };
    case 64:
      return {
        cType: isSigned ? 'int64_t' : 'uint64_t',
        cppType: isSigned ? 'int64_t' : 'uint64_t',
        header: '#include <cstdint>',
        literalSuffix: isSigned ? 'LL' : 'ULL',
        standardNote: 'Standard 64-bit fixed-width integer',
      };
    case 128:
      return {
        cType: isSigned ? '__int128' : 'unsigned __int128',
        cppType: isSigned ? '__int128' : 'unsigned __int128',
        header: '// GCC / Clang extension (or _BitInt(128) in C23)',
        literalSuffix: '',
        standardNote: 'Compiler extension; no standard 128-bit literal suffix',
      };
    case 256:
      return {
        cType: isSigned ? '_BitInt(256)' : 'unsigned _BitInt(256)',
        cppType: isSigned
          ? 'boost::multiprecision::int256_t'
          : 'boost::multiprecision::uint256_t',
        header: '#include <boost/multiprecision/cpp_int.hpp>',
        literalSuffix: '',
        standardNote: 'C23 _BitInt(256) or Boost.Multiprecision in C++',
      };
  }
}

export function maskForWidth(width: BitWidth): bigint {
  return (1n << BigInt(width)) - 1n;
}

export function signBitMask(width: BitWidth): bigint {
  return 1n << BigInt(width - 1);
}

export function normalizeUnsigned(value: bigint, width: BitWidth): bigint {
  const mask = maskForWidth(width);
  return value & mask;
}

export function toSignedBigInt(unsignedValue: bigint, width: BitWidth): bigint {
  const masked = normalizeUnsigned(unsignedValue, width);
  if ((masked & signBitMask(width)) !== 0n) {
    return masked - (1n << BigInt(width));
  }
  return masked;
}

export function displayValue(
  unsignedValue: bigint,
  width: BitWidth,
  signedness: Signedness
): bigint {
  return signedness === 'signed'
    ? toSignedBigInt(unsignedValue, width)
    : normalizeUnsigned(unsignedValue, width);
}

export function getBit(unsignedValue: bigint, index: number): 0 | 1 {
  return ((unsignedValue >> BigInt(index)) & 1n) === 1n ? 1 : 0;
}

export function toggleBit(unsignedValue: bigint, index: number, width: BitWidth): bigint {
  return normalizeUnsigned(unsignedValue ^ (1n << BigInt(index)), width);
}

export function toBinaryString(unsignedValue: bigint, width: BitWidth): string {
  return normalizeUnsigned(unsignedValue, width).toString(2).padStart(width, '0');
}

export function groupBinary(bin: string, groupSize = 4): string {
  const parts: string[] = [];
  for (let i = 0; i < bin.length; i += groupSize) {
    parts.push(bin.slice(i, i + groupSize));
  }
  return parts.join(' ');
}

export function toHexString(unsignedValue: bigint, width: BitWidth): string {
  const hexDigits = width / 4;
  return normalizeUnsigned(unsignedValue, width)
    .toString(16)
    .toUpperCase()
    .padStart(hexDigits, '0');
}

export function groupHex(hex: string, groupSize = 4): string {
  if (hex.length <= groupSize) return hex;
  const parts: string[] = [];
  for (let i = 0; i < hex.length; i += groupSize) {
    parts.push(hex.slice(i, i + groupSize));
  }
  return parts.join('_');
}

export function toOctalString(unsignedValue: bigint, width: BitWidth): string {
  return normalizeUnsigned(unsignedValue, width).toString(8);
}

export function formatDecimalWithSeparators(val: bigint): string {
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const s = abs.toString(10);
  if (s.length <= 6) {
    return (neg ? '-' : '') + s;
  }
  const formatted = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + formatted;
}

export function parseIntegerInput(
  raw: string,
  width: BitWidth
): { ok: true; value: bigint; detectedBase: InputBase } | { ok: false; error: string } {
  const cleaned = raw.trim().replace(/[_\s,]/g, '').replace(/(?:u?ll|ll|ul|l|u)$/i, '');
  if (!cleaned) {
    return { ok: false, error: 'Enter a number (decimal, 0x hex, 0b binary, or 0o octal).' };
  }

  try {
    let val: bigint;
    let detectedBase: InputBase = 'dec';

    if (/^-?0x[0-9a-f]+$/i.test(cleaned)) {
      detectedBase = 'hex';
      if (cleaned.startsWith('-')) {
        val = -BigInt(cleaned.slice(1));
      } else {
        val = BigInt(cleaned);
      }
    } else if (/^-?0b[01]+$/i.test(cleaned)) {
      detectedBase = 'bin';
      if (cleaned.startsWith('-')) {
        val = -BigInt(cleaned.slice(1));
      } else {
        val = BigInt(cleaned);
      }
    } else if (/^-?0o[0-7]+$/i.test(cleaned)) {
      detectedBase = 'oct';
      if (cleaned.startsWith('-')) {
        val = -BigInt(cleaned.slice(1));
      } else {
        val = BigInt(cleaned);
      }
    } else if (/^-?[0-9]+$/.test(cleaned)) {
      detectedBase = 'dec';
      val = BigInt(cleaned);
    } else {
      return {
        ok: false,
        error: 'Use decimal (e.g. -40), hex (0x2A), binary (0b1010), or octal (0o52).',
      };
    }

    return {
      ok: true,
      value: normalizeUnsigned(val, width),
      detectedBase,
    };
  } catch {
    return { ok: false, error: 'Could not parse integer value.' };
  }
}

export interface DroppedBit {
  bit: 0 | 1;
  fromStep: number;
  originalIndex: number | null;
}

export interface ShiftSnapshot {
  step: number;
  value: bigint;
  exitedBit: 0 | 1 | null;
  enteredBit: 0 | 1 | null;
  enteredKind: BitOrigin | null;
  origins: BitOrigin[]; // length = width, index 0 = LSB, width-1 = MSB
  dropped: DroppedBit[];
  wrappedPositions: number[]; // indices holding wrapped bits
}

export function buildShiftTimeline(
  initialUnsigned: bigint,
  op: ShiftOp,
  shiftAmount: number,
  width: BitWidth,
  signedness: Signedness
): ShiftSnapshot[] {
  const start = normalizeUnsigned(initialUnsigned, width);
  const originalSign: 0 | 1 = getBit(start, width - 1);
  const effectiveSteps = Math.max(0, Math.min(shiftAmount, width));

  const initOrigins: BitOrigin[] = Array.from({ length: width }, () => 'original');
  const snapshots: ShiftSnapshot[] = [
    {
      step: 0,
      value: start,
      exitedBit: null,
      enteredBit: null,
      enteredKind: null,
      origins: initOrigins,
      dropped: [],
      wrappedPositions: [],
    },
  ];

  let current = start;
  let currentOrigins = [...initOrigins];
  let dropped: DroppedBit[] = [];
  const mask = maskForWidth(width);
  const msbPos = BigInt(width - 1);

  for (let s = 1; s <= effectiveSteps; s++) {
    let exitedBit: 0 | 1;
    let enteredBit: 0 | 1;
    let enteredKind: BitOrigin;
    let nextVal: bigint;
    const nextOrigins: BitOrigin[] = new Array(width);

    if (op === 'shl') {
      exitedBit = getBit(current, width - 1);
      enteredBit = 0;
      enteredKind = 'fill-zero';
      nextVal = (current << 1n) & mask;
      nextOrigins[0] = 'fill-zero';
      for (let i = 1; i < width; i++) {
        nextOrigins[i] = currentOrigins[i - 1];
      }
      const origIdx = width - s >= 0 ? width - s : null;
      dropped = [{ bit: exitedBit, fromStep: s, originalIndex: origIdx }, ...dropped];
    } else if (op === 'shr') {
      exitedBit = getBit(current, 0);
      if (signedness === 'signed') {
        enteredBit = originalSign;
        enteredKind = 'fill-sign';
      } else {
        enteredBit = 0;
        enteredKind = 'fill-zero';
      }
      nextVal = (current >> 1n) | (BigInt(enteredBit) << msbPos);
      nextOrigins[width - 1] = enteredKind;
      for (let i = 0; i < width - 1; i++) {
        nextOrigins[i] = currentOrigins[i + 1];
      }
      const origIdx = s - 1 < width ? s - 1 : null;
      dropped = [...dropped, { bit: exitedBit, fromStep: s, originalIndex: origIdx }];
    } else if (op === 'rotl') {
      exitedBit = getBit(current, width - 1);
      enteredBit = exitedBit;
      enteredKind = 'wrap';
      nextVal = ((current << 1n) & mask) | BigInt(exitedBit);
      nextOrigins[0] = 'wrap';
      for (let i = 1; i < width; i++) {
        nextOrigins[i] = currentOrigins[i - 1];
      }
    } else {
      // rotr
      exitedBit = getBit(current, 0);
      enteredBit = exitedBit;
      enteredKind = 'wrap';
      nextVal = (current >> 1n) | (BigInt(exitedBit) << msbPos);
      nextOrigins[width - 1] = 'wrap';
      for (let i = 0; i < width - 1; i++) {
        nextOrigins[i] = currentOrigins[i + 1];
      }
    }

    const wrappedPositions: number[] = [];
    for (let i = 0; i < width; i++) {
      if (nextOrigins[i] === 'wrap') wrappedPositions.push(i);
    }

    snapshots.push({
      step: s,
      value: nextVal,
      exitedBit,
      enteredBit,
      enteredKind,
      origins: nextOrigins,
      dropped,
      wrappedPositions,
    });

    current = nextVal;
    currentOrigins = nextOrigins;
  }

  return snapshots;
}

export interface StandardDiagnostic {
  level: 'ok' | 'caution' | 'ub';
  label: string;
  detail: string;
}

export function analyzeStandardRules(
  initialUnsigned: bigint,
  op: ShiftOp,
  shiftAmount: number,
  width: BitWidth,
  signedness: Signedness
): StandardDiagnostic[] {
  const diags: StandardDiagnostic[] = [];
  const signedVal = toSignedBigInt(initialUnsigned, width);
  const isRotate = OP_META[op].isRotate;

  if (shiftAmount < 0) {
    diags.push({
      level: 'ub',
      label: 'Undefined Behavior',
      detail: 'Shifting by a negative count is undefined behavior in both C and C++.',
    });
    return diags;
  }

  if (!isRotate && shiftAmount >= width) {
    diags.push({
      level: 'ub',
      label: 'Undefined Behavior',
      detail: `Shift count (${shiftAmount}) >= bit width (${width}). C/C++ requires 0 <= k < ${width}. Hardware often masks k, producing unpredictable results.`,
    });
  }

  if (isRotate) {
    diags.push({
      level: 'ok',
      label: 'Well-Defined',
      detail: `C++20 std::${op}(x, ${shiftAmount}) is well-defined for any count because it reduces modulo ${width} and requires unsigned types.`,
    });
    if (signedness === 'signed') {
      diags.push({
        level: 'caution',
        label: 'Signed Note',
        detail: `C++20 std::${op} requires an unsigned integer type; cast signed values to unsigned before rotating.`,
      });
    }
    return diags;
  }

  if (op === 'shl' && signedness === 'signed') {
    if (signedVal < 0n) {
      diags.push({
        level: 'caution',
        label: 'C++20 vs C/C++17',
        detail:
          'Left-shifting a negative signed integer is undefined behavior in C11 and C++17, but well-defined two\'s complement wrap in C++20.',
      });
    } else if (shiftAmount > 0 && shiftAmount < width) {
      const exactProduct = signedVal << BigInt(shiftAmount);
      const maxSigned = (1n << BigInt(width - 1)) - 1n;
      if (exactProduct > maxSigned) {
        diags.push({
          level: 'caution',
          label: 'Signed Overflow',
          detail: `Result (${formatDecimalWithSeparators(exactProduct)}) exceeds max ${width}-bit signed value. UB in C/C++17; wraps in C++20.`,
        });
      }
    }
  }

  if (op === 'shr' && signedness === 'signed' && signedVal < 0n && shiftAmount > 0 && shiftAmount < width) {
    diags.push({
      level: 'caution',
      label: 'Arithmetic Shift',
      detail:
        'Right-shifting a negative signed integer is implementation-defined in C/C++17 and guaranteed arithmetic (sign-extending 1s) in C++20.',
    });
  }

  if ((width === 8 || width === 16) && shiftAmount > 0 && shiftAmount < width) {
    diags.push({
      level: 'caution',
      label: 'Integer Promotion',
      detail: `In C/C++, ${width}-bit operands promote to 32-bit int before shifting. Mask or cast back to ${getTypeInfo(width, signedness).cType} to keep ${width} bits.`,
    });
  }

  if (diags.length === 0) {
    diags.push({
      level: 'ok',
      label: 'Well-Defined',
      detail: `Valid ${width}-bit ${signedness} shift across all modern C and C++ standards.`,
    });
  }

  return diags;
}

export interface ArithmeticSummary {
  formula: string;
  exactResult: string;
  truncatedOrWrapped: boolean;
  note: string;
  droppedOnesCount: number;
  cDivisionComparison: string | null;
}

export function computeArithmeticSummary(
  initialUnsigned: bigint,
  op: ShiftOp,
  shiftAmount: number,
  width: BitWidth,
  signedness: Signedness,
  finalUnsigned: bigint
): ArithmeticSummary {
  const before = displayValue(initialUnsigned, width, signedness);
  const after = displayValue(finalUnsigned, width, signedness);
  const pow = shiftAmount <= width ? 1n << BigInt(shiftAmount) : 0n;

  if (op === 'shl') {
    const exact = shiftAmount <= 256 ? before * (1n << BigInt(shiftAmount)) : before;
    const droppedBits =
      shiftAmount >= width
        ? toBinaryString(initialUnsigned, width)
        : toBinaryString(initialUnsigned, width).slice(0, shiftAmount);
    const droppedOnesCount = (droppedBits.match(/1/g) || []).length;
    const wrapped = droppedOnesCount > 0 || (signedness === 'signed' && exact !== after);
    return {
      formula: `${formatDecimalWithSeparators(before)} × 2^${shiftAmount}`,
      exactResult:
        shiftAmount <= 64
          ? `${formatDecimalWithSeparators(before)} × ${formatDecimalWithSeparators(pow)} = ${formatDecimalWithSeparators(exact)}`
          : `${formatDecimalWithSeparators(before)} × 2^${shiftAmount}`,
      truncatedOrWrapped: wrapped,
      droppedOnesCount,
      note: wrapped
        ? `${droppedOnesCount} high '1' bit${droppedOnesCount === 1 ? '' : 's'} exited past bit ${width - 1}; ${width}-bit result wraps to ${formatDecimalWithSeparators(after)}.`
        : `No significant bits lost; multiplying by 2^${shiftAmount} is exact.`,
      cDivisionComparison: null,
    };
  }

  if (op === 'shr') {
    const droppedBits =
      shiftAmount >= width
        ? toBinaryString(initialUnsigned, width)
        : toBinaryString(initialUnsigned, width).slice(width - shiftAmount);
    const droppedOnesCount = (droppedBits.match(/1/g) || []).length;
    const isNegSigned = signedness === 'signed' && before < 0n;
    const truncDiv =
      shiftAmount <= 256 && shiftAmount >= 0
        ? before / (1n << BigInt(shiftAmount))
        : 0n;
    const diffFromDiv = isNegSigned && truncDiv !== after;

    return {
      formula: `floor(${formatDecimalWithSeparators(before)} / 2^${shiftAmount})`,
      exactResult:
        shiftAmount <= 64
          ? `${formatDecimalWithSeparators(before)} / ${formatDecimalWithSeparators(pow)} → ${formatDecimalWithSeparators(after)}`
          : `${formatDecimalWithSeparators(before)} / 2^${shiftAmount} → ${formatDecimalWithSeparators(after)}`,
      truncatedOrWrapped: droppedOnesCount > 0,
      droppedOnesCount,
      note:
        droppedOnesCount > 0
          ? `Discarded ${droppedOnesCount} low '1' bit${droppedOnesCount === 1 ? '' : 's'} (remainder). ${isNegSigned ? 'Arithmetic shift rounds toward −∞.' : 'Logical shift fills high bits with 0.'}`
          : `Divisible by 2^${shiftAmount} with zero remainder.`,
      cDivisionComparison: diffFromDiv
        ? `C/C++ division (${formatDecimalWithSeparators(before)} / ${formatDecimalWithSeparators(pow)}) gives ${formatDecimalWithSeparators(truncDiv)} (truncates toward 0), whereas arithmetic >> gives ${formatDecimalWithSeparators(after)} (floors toward −∞).`
        : null,
    };
  }

  const effectiveRot = shiftAmount % width;
  return {
    formula: `${op}(x, ${shiftAmount}) ≡ ${op}(x, ${effectiveRot} mod ${width})`,
    exactResult: `Circular ${OP_META[op].direction} rotation by ${effectiveRot} bit${effectiveRot === 1 ? '' : 's'}`,
    truncatedOrWrapped: false,
    droppedOnesCount: 0,
    note: `Zero bits lost — every bit that exits one end immediately re-enters the opposite end.`,
    cDivisionComparison: null,
  };
}

export function generateCodeSnippet(
  initialUnsigned: bigint,
  op: ShiftOp,
  shiftAmount: number,
  width: BitWidth,
  signedness: Signedness,
  finalUnsigned: bigint
): string {
  const info = getTypeInfo(width, signedness);
  const beforeDec = displayValue(initialUnsigned, width, signedness);
  const afterDec = displayValue(finalUnsigned, width, signedness);
  const beforeHex = '0x' + toHexString(initialUnsigned, width);
  const afterHex = '0x' + toHexString(finalUnsigned, width);
  const castPrefix = width === 8 || width === 16 ? `static_cast<${info.cppType}>` : '';
  const valExpr =
    width <= 64
      ? signedness === 'signed'
        ? `${beforeDec}${info.literalSuffix}`
        : `${beforeHex}${info.literalSuffix}`
      : `"${beforeHex}"`;

  if (op === 'rotl' || op === 'rotr') {
    const unsignedInfo = getTypeInfo(width, 'unsigned');
    const expr = `std::${op}(x, ${shiftAmount})`;
    return [
      `#include <bit>`,
      info.header,
      '',
      `${unsignedInfo.cppType} x = ${width <= 64 ? beforeHex + unsignedInfo.literalSuffix : `${unsignedInfo.cppType}(${valExpr})`};`,
      `${unsignedInfo.cppType} r = ${expr}; // ${width <= 64 ? afterHex : afterHex.slice(0, 18) + '...'} (${formatDecimalWithSeparators(finalUnsigned)})`,
    ].join('\n');
  }

  const sym = OP_META[op].symbol;
  const shiftExpr = castPrefix ? `${castPrefix}(x ${sym} ${shiftAmount})` : `x ${sym} ${shiftAmount}`;
  const xInit =
    width <= 64
      ? valExpr
      : `${info.cppType}(${valExpr})`;
  const commentResult =
    width <= 64
      ? `${afterHex} (${afterDec})`
      : `${afterHex.slice(0, 18)}... (${afterDec.toString(10).slice(0, 14)}${afterDec.toString(10).length > 14 ? '...' : ''})`;

  return [
    info.header,
    '',
    `${info.cppType} x = ${xInit};`,
    `${info.cppType} r = ${shiftExpr}; // ${commentResult}`,
  ].join('\n');
}

export function getSetBitIndices(unsignedValue: bigint, width: BitWidth): number[] {
  const indices: number[] = [];
  let v = normalizeUnsigned(unsignedValue, width);
  for (let i = width - 1; i >= 0; i--) {
    if (((v >> BigInt(i)) & 1n) === 1n) {
      indices.push(i);
    }
  }
  return indices;
}
