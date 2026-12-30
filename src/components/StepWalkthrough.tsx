import { useState } from 'react';
import {
  type ArithmeticSummary,
  type BitWidth,
  type ShiftOp,
  type ShiftSnapshot,
  type Signedness,
  OP_META,
  displayValue,
  formatDecimalWithSeparators,
  getSetBitIndices,
  groupBinary,
  toBinaryString,
  toHexString,
} from '../lib/bitwise';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface StepWalkthroughProps {
  initialUnsigned: bigint;
  finalUnsigned: bigint;
  width: BitWidth;
  signedness: Signedness;
  op: ShiftOp;
  shiftAmount: number;
  timeline: ShiftSnapshot[];
  currentStep: number;
  onJumpToStep: (step: number) => void;
  arithmetic: ArithmeticSummary;
}

export function StepWalkthrough({
  initialUnsigned,
  finalUnsigned,
  width,
  signedness,
  op,
  shiftAmount,
  timeline,
  currentStep,
  onJumpToStep,
  arithmetic,
}: StepWalkthroughProps) {
  const [showAllSteps, setShowAllSteps] = useState(false);

  const meta = OP_META[op];
  const initDisplay = displayValue(initialUnsigned, width, signedness);
  const finalDisplay = displayValue(finalUnsigned, width, signedness);
  const initBin = toBinaryString(initialUnsigned, width);
  const finalBin = toBinaryString(finalUnsigned, width);
  const initHex = toHexString(initialUnsigned, width);
  const finalHex = toHexString(finalUnsigned, width);
  const setBitsAfter = getSetBitIndices(finalUnsigned, width);

  const isNegStart = signedness === 'signed' && initDisplay < 0n;
  const shiftRuleText =
    op === 'shl'
      ? 'Shift all bits left by 1 per step. Bit W−1 exits left; bit 0 is filled with 0.'
      : op === 'shr'
        ? signedness === 'signed'
          ? `Arithmetic right shift: bit 0 exits right; bit ${width - 1} is filled with the sign bit (${isNegStart ? '1' : '0'}).`
          : `Logical right shift: bit 0 exits right; bit ${width - 1} is always filled with 0.`
        : op === 'rotl'
          ? `Circular left rotate: bit ${width - 1} exits left and wraps directly into bit 0.`
          : `Circular right rotate: bit 0 exits right and wraps directly into bit ${width - 1}.`;

  const transitionSnapshots = timeline.slice(1); // steps 1..min(shiftAmount, width)
  const shouldCollapse = !showAllSteps && transitionSnapshots.length > 10;
  const displayedSnapshots = shouldCollapse
    ? [...transitionSnapshots.slice(0, 5), null, ...transitionSnapshots.slice(-3)]
    : transitionSnapshots;

  const formatCompactBin = (bin: string) => {
    if (width <= 16) return groupBinary(bin, 4);
    if (width === 32) return groupBinary(bin, 4);
    return `${groupBinary(bin.slice(0, 16), 4)}  …  ${groupBinary(bin.slice(-16), 4)}`;
  };

  const renderWeightExpansion = () => {
    if (finalUnsigned === 0n) {
      return (
        <p className="font-mono text-sm tabular-nums text-slate-700 dark:text-slate-300">
          All bits are 0 → decimal value is 0.
        </p>
      );
    }

    if (setBitsAfter.length > 12) {
      return (
        <div className="space-y-1">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {setBitsAfter.length} bits are set to <code className="font-mono">1</code> (highest set bit: b{setBitsAfter[0]}, lowest: b{setBitsAfter[setBitsAfter.length - 1]}).
          </p>
          <p className="font-mono text-xs sm:text-sm tabular-nums text-slate-900 dark:text-slate-100 break-all">
            {signedness === 'signed' && finalDisplay < 0n ? 'Two\'s complement sum = ' : 'Sum of 2^i = '}
            {formatDecimalWithSeparators(finalDisplay)}
          </p>
        </div>
      );
    }

    const terms = setBitsAfter.map((idx) => {
      const isNegMsb = signedness === 'signed' && idx === width - 1;
      const powStr =
        width <= 32 ? formatDecimalWithSeparators(1n << BigInt(idx)) : `2^${idx}`;
      return {
        label: isNegMsb ? `−2^${idx}` : `2^${idx}`,
        value: isNegMsb ? `−${powStr}` : powStr,
        isNegMsb,
      };
    });

    return (
      <div className="space-y-1.5 font-mono text-xs sm:text-sm tabular-nums">
        <div className="text-slate-600 dark:text-slate-400 break-words">
          {terms.map((t, i) => (
            <span key={i}>
              {i > 0 ? (t.isNegMsb ? ' − ' : ' + ') : ''}
              {t.label}
            </span>
          ))}
        </div>
        {width <= 32 && (
          <div className="text-slate-700 dark:text-slate-300 break-words">
            = {terms.map((t, i) => `${i > 0 ? ' + ' : ''}${t.value}`).join('')}
          </div>
        )}
        <div className="font-semibold text-slate-900 dark:text-slate-100 break-all">
          = {formatDecimalWithSeparators(finalDisplay)} (0x{width <= 32 ? finalHex : `${finalHex.slice(0, 12)}…${finalHex.slice(-8)}`})
        </div>
      </div>
    );
  };

  return (
    <section id="walkthrough" className="scroll-mt-24 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Step-by-step calculation
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Complete breakdown of{' '}
            <code className="font-mono font-medium text-slate-900 dark:text-slate-100">
              {width <= 32 ? `0x${initHex}` : `0x${initHex.slice(0, 8)}…${initHex.slice(-4)}`} {meta.symbol} {shiftAmount}
            </code>{' '}
            as a {width}-bit {signedness} integer. Click any step row to jump the visualizer.
          </p>
        </div>
      </div>

      <ol className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
        {/* Step 1 */}
        <li className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 md:gap-6">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Step 1. Encode input
          </div>
          <div className="space-y-2 min-w-0">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Represent <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 break-all">{formatDecimalWithSeparators(initDisplay)}</span> in {width}-bit {signedness === 'signed' ? "two's complement" : 'unsigned'} binary.
              {signedness === 'signed' && (
                <span>
                  {' '}The MSB (bit {width - 1}) is{' '}
                  <code className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                    {initBin[0]}
                  </code>{' '}
                  ({initBin[0] === '1' ? 'negative' : 'non-negative'}).
                </span>
              )}
            </p>
            <div className="overflow-x-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-xs sm:text-sm tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
              {formatCompactBin(initBin)}
            </div>
          </div>
        </li>

        {/* Step 2 */}
        <li className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 md:gap-6">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Step 2. Apply shift rule
          </div>
          <div className="space-y-1.5 text-sm text-slate-600 dark:text-slate-400 min-w-0">
            <p className="text-slate-800 dark:text-slate-200 font-medium">{meta.name} ({meta.symbol})</p>
            <p>{shiftRuleText}</p>
            {!meta.isRotate && shiftAmount >= width && (
              <p className="text-rose-700 dark:text-rose-400 font-medium">
                Warning: shift count ({shiftAmount}) is &gt;= width ({width}), which is undefined behavior in C and C++. The trace below shows the mathematical shift across all {width} lanes.
              </p>
            )}
          </div>
        </li>

        {/* Step 3 */}
        <li className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 md:gap-6">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Step 3. Trace each shift
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {transitionSnapshots.length} single-bit step{transitionSnapshots.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="min-w-0">
            {transitionSnapshots.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Shift count is 0, so the bit vector stays unchanged.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 font-sans">
                    <tr className="border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 px-3 font-medium">Step</th>
                      <th className="py-2 px-3 font-medium">Exited</th>
                      <th className="py-2 px-3 font-medium">Entered</th>
                      <th className="py-2 px-3 font-medium">Pattern</th>
                      <th className="py-2 px-3 font-medium text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {displayedSnapshots.map((snap, idx) => {
                      if (snap === null) {
                        return (
                          <tr key={`ellipsis-${idx}`} className="bg-slate-50/60 dark:bg-slate-950/40">
                            <td colSpan={5} className="py-2 px-3 text-center font-sans text-slate-500 dark:text-slate-400">
                              <button
                                type="button"
                                onClick={() => setShowAllSteps(true)}
                                className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                                Show all {transitionSnapshots.length} shift steps
                              </button>
                            </td>
                          </tr>
                        );
                      }
                      const isActive = snap.step === currentStep;
                      const snapVal = displayValue(snap.value, width, signedness);
                      const snapBin = toBinaryString(snap.value, width);
                      const snapHex = toHexString(snap.value, width);

                      return (
                        <tr
                          key={snap.step}
                          onClick={() => onJumpToStep(snap.step)}
                          className={`cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <td className="py-2 px-3 font-semibold whitespace-nowrap">
                            k = {snap.step}
                            {isActive && (
                              <span className="ml-2 font-sans font-medium text-[11px] text-sky-700 dark:text-sky-400">
                                Current
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {snap.exitedBit}
                            {!meta.isRotate && snap.exitedBit === 1 && (
                              <span className="ml-1.5 font-sans text-[11px] text-rose-700 dark:text-rose-400">
                                lost
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {snap.enteredBit}
                            <span className="ml-1.5 font-sans text-[11px] text-slate-500 dark:text-slate-400">
                              {snap.enteredKind === 'fill-sign'
                                ? 'sign'
                                : snap.enteredKind === 'wrap'
                                  ? 'wrap'
                                  : 'zero'}
                            </span>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                            {width <= 16
                              ? groupBinary(snapBin, 4)
                              : `0x${width <= 32 ? snapHex : `${snapHex.slice(0, 8)}…${snapHex.slice(-8)}`}`}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {formatDecimalWithSeparators(snapVal).length > 18
                              ? `${formatDecimalWithSeparators(snapVal).slice(0, 14)}…`
                              : formatDecimalWithSeparators(snapVal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {showAllSteps && transitionSnapshots.length > 10 && (
                  <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllSteps(false)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      Collapse intermediate steps
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </li>

        {/* Step 4 */}
        <li className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 md:gap-6">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Step 4. Convert back
          </div>
          <div className="space-y-2 min-w-0">
            <div className="overflow-x-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-xs sm:text-sm tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
              {formatCompactBin(finalBin)}
            </div>
            {renderWeightExpansion()}
          </div>
        </li>

        {/* Step 5 */}
        <li className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 md:gap-6">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Step 5. Arithmetic check
          </div>
          <div className="space-y-1.5 text-sm min-w-0">
            <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium break-words">
              {arithmetic.exactResult}
            </div>
            <p className="text-slate-600 dark:text-slate-400">{arithmetic.note}</p>
            {arithmetic.cDivisionComparison && (
              <p className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2 text-xs sm:text-sm">
                {arithmetic.cDivisionComparison}
              </p>
            )}
          </div>
        </li>
      </ol>
    </section>
  );
}
