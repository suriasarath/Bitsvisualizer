import { useState } from 'react';
import { SHIFT_EXAMPLES, type ShiftExample } from '../data/examples';
import { ArrowUpRight } from 'lucide-react';

interface ExamplesAndReferenceProps {
  onLoadExample: (example: ShiftExample) => void;
  activeExampleId: string | null;
}

type CategoryFilter = 'All' | ShiftExample['category'];
const CATEGORIES: CategoryFilter[] = [
  'All',
  'Arithmetic',
  'Overflow & UB',
  'Bit Packing',
  'Wide Registers',
];

const WIDTH_REFERENCE = [
  {
    width: '8 bits',
    unsigned: 'uint8_t',
    signed: 'int8_t',
    range: '0 .. 255 / −128 .. 127',
    validShift: '0 .. 7 (promotes to int)',
  },
  {
    width: '16 bits',
    unsigned: 'uint16_t',
    signed: 'int16_t',
    range: '0 .. 65,535 / −32,768 .. 32,767',
    validShift: '0 .. 15 (promotes to int)',
  },
  {
    width: '32 bits',
    unsigned: 'uint32_t',
    signed: 'int32_t',
    range: '0 .. 4.29×10⁹ / ±2.15×10⁹',
    validShift: '0 .. 31',
  },
  {
    width: '64 bits',
    unsigned: 'uint64_t',
    signed: 'int64_t',
    range: '0 .. 1.84×10¹⁹ / ±9.22×10¹⁸',
    validShift: '0 .. 63',
  },
  {
    width: '128 bits',
    unsigned: 'unsigned __int128',
    signed: '__int128',
    range: '0 .. 3.40×10³⁸ / ±1.70×10³⁸',
    validShift: '0 .. 127 (GCC/Clang / C23)',
  },
  {
    width: '256 bits',
    unsigned: 'unsigned _BitInt(256)',
    signed: 'boost::int256_t',
    range: '0 .. 1.15×10⁷⁷ / ±5.79×10⁷⁶',
    validShift: '0 .. 255 (C23 / Boost)',
  },
];

export function ExamplesAndReference({
  onLoadExample,
  activeExampleId,
}: ExamplesAndReferenceProps) {
  const [filter, setFilter] = useState<CategoryFilter>('All');

  const visibleExamples =
    filter === 'All'
      ? SHIFT_EXAMPLES
      : SHIFT_EXAMPLES.filter((item) => item.category === filter);

  return (
    <div className="space-y-20">
      {/* Interactive Calculation Examples */}
      <section id="examples" className="scroll-mt-24 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Guided calculation examples
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Load real C and C++ scenarios from 8-bit arithmetic up to 256-bit register shifts directly into the stage.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter examples by topic"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto max-w-full"
          >
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={filter === cat}
                onClick={() => setFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleExamples.map((ex) => {
            const isActive = activeExampleId === ex.id;
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => onLoadExample(ex)}
                className={`group text-left rounded-xl border p-5 transition-colors flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  isActive
                    ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/25 dark:border-sky-500/80'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{ex.width}-bit</span>
                    <span aria-hidden="true">·</span>
                    <span>{ex.signedness}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ex.category}</span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors">
                      {ex.title}
                    </h3>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 mt-0.5 transition-colors" />
                  </div>
                  <p className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                    {ex.summary}
                  </p>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
                  {ex.takeaway}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* C / C++ Shift Rules */}
      <section id="rules" className="scroll-mt-24 space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Logical vs. arithmetic vs. rotate rules
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            How C and C++ fill empty bit lanes and handle sign bits across standard versions.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Left shift (<code className="font-mono text-sky-700 dark:text-sky-400">&lt;&lt;</code>)
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Moves every bit toward the MSB and always fills vacated low bits with <code className="font-mono">0</code>. Bits shifted past <code className="font-mono">W−1</code> are discarded.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Unsigned: always wraps mod 2^W. Signed negative or overflow: UB in C/C++17, wraps in C++20.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Right shift (<code className="font-mono text-sky-700 dark:text-sky-400">&gt;&gt;</code>)
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Moves every bit toward the LSB and discards low bits. For unsigned types, MSBs fill with <code className="font-mono">0</code> (logical). For signed negative types, MSBs fill with <code className="font-mono">1</code> (arithmetic).
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Signed negative: implementation-defined in C/C++17, guaranteed arithmetic shift in C++20.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Circular rotate (<code className="font-mono text-indigo-700 dark:text-indigo-400">rotl / rotr</code>)
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              No bits are lost. Every bit pushed off one edge re-enters immediately on the opposite edge, preserving Hamming weight (number of <code className="font-mono">1</code>s).
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              C++20 <code className="font-mono">&lt;bit&gt;</code> provides <code className="font-mono">std::rotl</code> and <code className="font-mono">std::rotr</code> for unsigned integers.
            </p>
          </div>
        </div>
      </section>

      {/* Width & Type Reference */}
      <section id="reference" className="scroll-mt-24 space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Integer width reference (8 to 256 bits)
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Standard C/C++ types, representable ranges, and valid shift-count bounds (<code className="font-mono">0 &le; k &lt; width</code>).
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4 font-medium">Width</th>
                <th className="py-3 px-4 font-medium">Unsigned type</th>
                <th className="py-3 px-4 font-medium">Signed type</th>
                <th className="py-3 px-4 font-medium">Range (unsigned / signed)</th>
                <th className="py-3 px-4 font-medium">Valid shift count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono text-xs tabular-nums">
              {WIDTH_REFERENCE.map((row) => (
                <tr key={row.width} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-sans font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.width}
                  </td>
                  <td className="py-3 px-4 text-sky-700 dark:text-sky-400 whitespace-nowrap">
                    {row.unsigned}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {row.signed}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {row.range}
                  </td>
                  <td className="py-3 px-4 font-sans text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {row.validShift}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
