import { useMemo, useState } from 'react';
import {
  type BitOrigin,
  type BitWidth,
  type DroppedBit,
  type ShiftOp,
  type Signedness,
  OP_META,
  formatDecimalWithSeparators,
  getBit,
  toHexString,
} from '../lib/bitwise';
import { ZoomIn, X } from 'lucide-react';

interface BitRegisterViewProps {
  label: string;
  sublabel?: string;
  value: bigint;
  width: BitWidth;
  signedness: Signedness;
  interactive?: boolean;
  onToggleBit?: (index: number) => void;
  origins?: BitOrigin[];
  op?: ShiftOp;
  dropped?: DroppedBit[];
  animationKey?: number;
  hidden?: boolean;
  onReveal?: () => void;
  stepEnteredBit?: 0 | 1 | null;
  stepExitedBit?: 0 | 1 | null;
  stepNumber?: number;
}

function powerOfTwoLabel(index: number, width: BitWidth, signedness: Signedness): string {
  const isNegSign = signedness === 'signed' && index === width - 1;
  if (width === 8) {
    const mag = 1 << index;
    return isNegSign ? `−${mag}` : `${mag}`;
  }
  return isNegSign ? `−2^${index}` : `2^${index}`;
}

export function BitRegisterView({
  label,
  sublabel,
  value,
  width,
  signedness,
  interactive = false,
  onToggleBit,
  origins,
  op,
  dropped = [],
  animationKey = 0,
  hidden = false,
  onReveal,
  stepEnteredBit,
  stepExitedBit,
  stepNumber = 0,
}: BitRegisterViewProps) {
  const [selectedWord, setSelectedWord] = useState<number | null>(null);
  const bitsPerRow = width <= 16 ? width : width === 32 ? 16 : 32;
  const rowCount = width / bitsPerRow;

  const rows = useMemo(() => {
    const result: { rowIndex: number; highBit: number; lowBit: number; hex: string; hasNonZero: boolean }[] = [];
    const wordMask = (1n << BigInt(bitsPerRow)) - 1n;
    const hexChars = bitsPerRow / 4;
    for (let r = rowCount - 1; r >= 0; r--) {
      const lowBit = r * bitsPerRow;
      const highBit = lowBit + bitsPerRow - 1;
      const chunk = (value >> BigInt(lowBit)) & wordMask;
      result.push({
        rowIndex: r,
        highBit,
        lowBit,
        hex: chunk.toString(16).toUpperCase().padStart(hexChars, '0'),
        hasNonZero: chunk !== 0n,
      });
    }
    return result;
  }, [value, bitsPerRow, rowCount]);

  const animClass =
    !interactive && stepNumber > 0 && op
      ? OP_META[op].direction === 'left'
        ? 'animate-shift-left'
        : 'animate-shift-right'
      : '';

  const fullHex = toHexString(value, width);
  const isCompact = width >= 64;
  const isUltraCompact = width >= 128;

  const getCellClasses = (bit: 0 | 1, origin: BitOrigin | undefined, isMsb: boolean): string => {
    if (origin === 'fill-sign') {
      return bit === 1
        ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-500/70'
        : 'bg-amber-50/70 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700/60';
    }
    if (origin === 'fill-zero') {
      return 'bg-emerald-50 text-emerald-800 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-500/70';
    }
    if (origin === 'wrap') {
      return 'bg-indigo-100 text-indigo-900 border-indigo-400 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-500/70';
    }
    if (bit === 1) {
      return isMsb && signedness === 'signed'
        ? 'bg-amber-500 text-white border-amber-600 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400'
        : 'bg-sky-600 text-white border-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-400';
    }
    return 'bg-white text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700/80';
  };

  const renderBitCell = (bitIndex: number, forceComfortable = false) => {
    const bit = getBit(value, bitIndex);
    const origin = origins ? origins[bitIndex] : undefined;
    const isMsb = bitIndex === width - 1;
    const isLsb = bitIndex === 0;
    const showOriginMark = origin === 'fill-zero' || origin === 'fill-sign' || origin === 'wrap';

    const sizeClasses = forceComfortable
      ? 'w-7 h-9 text-xs sm:w-8 sm:h-10 sm:text-sm'
      : width === 8
        ? 'w-11 h-14 text-lg sm:w-14 sm:h-16 sm:text-xl'
        : width === 16
          ? 'w-8 h-11 text-sm sm:w-10 sm:h-12 sm:text-base'
          : width === 32
            ? 'w-7 h-9 text-xs sm:w-9 sm:h-11 sm:text-sm'
            : width === 64
              ? 'w-5 h-7 text-[11px] sm:w-6 sm:h-8 sm:text-xs'
              : 'w-[18px] h-6 text-[10px] sm:w-[22px] sm:h-7 sm:text-[11px]';

    const originBadge =
      origin === 'fill-zero'
        ? 'IN'
        : origin === 'fill-sign'
          ? 'S'
          : origin === 'wrap'
            ? 'W'
            : '';

    const titleText = [
      `Bit ${bitIndex} = ${bit}`,
      isMsb ? (signedness === 'signed' ? '(Sign / MSB)' : '(MSB)') : isLsb ? '(LSB)' : '',
      width <= 64 ? `Weight: ${powerOfTwoLabel(bitIndex, width, signedness)}` : '',
      origin === 'fill-zero' ? 'Filled with 0' : origin === 'fill-sign' ? 'Sign-extended fill' : origin === 'wrap' ? 'Wrapped via rotate' : '',
      interactive ? 'Click to toggle' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const cellBody = (
      <>
        <span className="font-mono font-semibold tabular-nums leading-none">{bit}</span>
        {showOriginMark && !isCompact && (
          <span className="text-[9px] font-medium leading-none tracking-tight opacity-85 mt-0.5">
            {originBadge}
          </span>
        )}
        {forceComfortable && showOriginMark && (
          <span className="text-[8px] font-medium leading-none opacity-85 mt-0.5">
            {originBadge}
          </span>
        )}
      </>
    );

    const baseClass = `relative flex flex-col items-center justify-center rounded border bit-shift-transition select-none ${sizeClasses} ${getCellClasses(
      bit,
      origin,
      isMsb
    )}`;

    return (
      <div key={bitIndex} className="flex flex-col items-center gap-1 shrink-0">
        {!isCompact || forceComfortable ? (
          <span
            className={`font-mono tabular-nums leading-none text-[10px] ${
              isMsb && signedness === 'signed'
                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {isMsb && signedness === 'signed' ? `b${bitIndex}·S` : bitIndex}
          </span>
        ) : null}

        {interactive && onToggleBit ? (
          <button
            type="button"
            onClick={() => onToggleBit(bitIndex)}
            title={titleText}
            aria-label={`Toggle bit ${bitIndex}, currently ${bit}`}
            className={`${baseClass} cursor-pointer hover:-translate-y-0.5 hover:border-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900`}
          >
            {cellBody}
          </button>
        ) : (
          <div
            title={titleText}
            className={`${baseClass} ${showOriginMark ? 'animate-bit-in' : ''}`}
          >
            {cellBody}
          </div>
        )}

        {(width === 8 || forceComfortable) && width <= 16 && !isCompact && (
          <span className="font-mono tabular-nums text-[10px] text-slate-400 dark:text-slate-500 leading-none">
            {powerOfTwoLabel(bitIndex, width, signedness)}
          </span>
        )}
      </div>
    );
  };

  const renderDroppedTray = () => {
    if (interactive || !op || OP_META[op].isRotate || dropped.length === 0) return null;
    const maxShown = 16;
    const visibleDropped =
      OP_META[op].direction === 'left'
        ? dropped.slice(0, maxShown)
        : dropped.slice(dropped.length - Math.min(dropped.length, maxShown));
    const hiddenCount = dropped.length - visibleDropped.length;
    const onesLost = dropped.filter((d) => d.bit === 1).length;

    return (
      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-rose-700 dark:text-rose-400">
            OUT · Exited {dropped.length} bit{dropped.length === 1 ? '' : 's'}
            {OP_META[op].direction === 'left' ? ' (past MSB)' : ' (past LSB)'}
          </span>
          <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-600 dark:text-slate-400 tabular-nums">
            {onesLost} lost '1' bit{onesLost === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {OP_META[op].direction === 'right' && hiddenCount > 0 && (
            <span className="font-mono text-[11px] text-slate-400 px-1">…+{hiddenCount}</span>
          )}
          {visibleDropped.map((item, idx) => (
            <span
              key={`${item.fromStep}-${idx}`}
              title={`Exited at step ${item.fromStep}${item.originalIndex !== null ? ` (from bit ${item.originalIndex})` : ''}`}
              className={`inline-flex items-center justify-center w-5 h-6 rounded border font-mono text-[11px] tabular-nums ${
                item.bit === 1
                  ? 'border-rose-400 bg-rose-50 text-rose-800 font-semibold dark:border-rose-500/70 dark:bg-rose-950/60 dark:text-rose-200'
                  : 'border-dashed border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500'
              }`}
            >
              {item.bit}
            </span>
          ))}
          {OP_META[op].direction === 'left' && hiddenCount > 0 && (
            <span className="font-mono text-[11px] text-slate-400 px-1">+{hiddenCount}…</span>
          )}
        </div>
      </div>
    );
  };

  const magnifiedRow = selectedWord !== null ? rows.find((r) => r.rowIndex === selectedWord) : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      {/* Header row */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{label}</h3>
          {sublabel && (
            <span className="text-xs text-slate-500 dark:text-slate-400">{sublabel}</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {!hidden && (
            <>
              <span>0x{width <= 32 ? fullHex : `${fullHex.slice(0, 8)}…${fullHex.slice(-8)}`}</span>
              {!interactive && stepNumber > 0 && stepEnteredBit !== null && stepExitedBit !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    Step {stepNumber}: out {stepExitedBit}, in {stepEnteredBit}
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Hidden quiz overlay */}
      {hidden ? (
        <div className="py-10 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex flex-col items-center justify-center text-center gap-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Result hidden for prediction practice
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Work out the shifted {width}-bit pattern and decimal value, then reveal the live register to check your answer.
          </p>
          {onReveal && (
            <button
              type="button"
              onClick={onReveal}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reveal Result
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Register rows */}
          <div key={animationKey} className={`space-y-3 ${animClass}`}>
            {rows.map((row) => {
              const bitIndices: number[] = [];
              for (let i = row.highBit; i >= row.lowBit; i--) {
                bitIndices.push(i);
              }
              const groupSize = 4;
              const nibbleGroups: number[][] = [];
              for (let i = 0; i < bitIndices.length; i += groupSize) {
                nibbleGroups.push(bitIndices.slice(i, i + groupSize));
              }

              return (
                <div key={row.rowIndex} className="space-y-1">
                  {rowCount > 1 && (
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 px-0.5">
                      <div className="flex items-center gap-2">
                        <span className={row.hasNonZero ? 'text-slate-800 dark:text-slate-200 font-medium' : ''}>
                          bits {row.highBit}..{row.lowBit}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Word {row.rowIndex}</span>
                        <span aria-hidden="true">·</span>
                        <span className={row.hasNonZero ? 'text-sky-700 dark:text-sky-400 font-medium' : ''}>
                          0x{row.hex}
                        </span>
                      </div>
                      {isCompact && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedWord(selectedWord === row.rowIndex ? null : row.rowIndex)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-sans font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ZoomIn className="w-3 h-3" />
                          {selectedWord === row.rowIndex ? 'Close zoom' : 'Inspect word'}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="overflow-x-auto pb-1">
                    <div
                      className={`inline-flex items-end min-w-max ${
                        isUltraCompact ? 'gap-2' : 'gap-3'
                      }`}
                    >
                      {nibbleGroups.map((nibble, gIdx) => (
                        <div
                          key={gIdx}
                          className={`flex items-end ${
                            isCompact ? 'gap-0.5' : 'gap-1'
                          } ${
                            gIdx > 0 && (gIdx * 4) % 8 === 0
                              ? 'pl-2 border-l border-slate-200 dark:border-slate-800'
                              : ''
                          }`}
                        >
                          {nibble.map((idx) => renderBitCell(idx))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Magnified 32-bit word inspector for 64/128/256 bits */}
          {magnifiedRow && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 -mx-4 sm:-mx-5 px-4 sm:px-5 pb-1 rounded-b-xl">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Word {magnifiedRow.rowIndex} Inspector</span>
                  <span className="text-slate-400 mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    bits {magnifiedRow.highBit}..{magnifiedRow.lowBit}
                  </span>
                  <span className="text-slate-400 mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">0x{magnifiedRow.hex}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWord(null)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
              </div>
              <div className="overflow-x-auto pb-2">
                <div className="inline-flex items-end gap-3 min-w-max">
                  {Array.from({ length: 8 }, (_, gIdx) => {
                    const startBit = magnifiedRow.highBit - gIdx * 4;
                    return (
                      <div
                        key={gIdx}
                        className={`flex items-end gap-1 ${
                          gIdx > 0 && gIdx % 2 === 0
                            ? 'pl-2 border-l border-slate-200 dark:border-slate-800'
                            : ''
                        }`}
                      >
                        {[0, 1, 2, 3].map((offset) => renderBitCell(startBit - offset, true))}
                      </div>
                    );
                  })}
                </div>
              </div>
              {interactive && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pb-2">
                  Click any bit in this magnified word to toggle it directly. Value of register:{' '}
                  <span className="font-mono tabular-nums">
                    {formatDecimalWithSeparators(value).slice(0, 32)}
                    {formatDecimalWithSeparators(value).length > 32 ? '…' : ''}
                  </span>
                </p>
              )}
            </div>
          )}

          {renderDroppedTray()}
        </>
      )}
    </div>
  );
}
