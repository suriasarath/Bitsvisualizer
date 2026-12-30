import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import {
  type BitWidth,
  type ShiftOp,
  type Signedness,
  OP_META,
  buildShiftTimeline,
  computeArithmeticSummary,
  formatDecimalWithSeparators,
  toHexString,
} from '../lib/bitwise';
import {
  CODE_PRESETS,
  type TraceStep,
  executeCode,
} from '../lib/codeRunner';
import { BitRegisterView } from './BitRegisterView';

interface CodeVisualizerProps {
  code: string;
  onCodeChange: (nextCode: string) => void;
  onOpenInSandbox: (params: {
    width: BitWidth;
    signedness: Signedness;
    op: ShiftOp;
    value: bigint;
    shiftAmount: number;
  }) => void;
  onActiveShiftChange?: (step: TraceStep | null) => void;
}

export function CodeVisualizer({
  code,
  onCodeChange,
  onOpenInSandbox,
  onActiveShiftChange,
}: CodeVisualizerProps) {
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);
  const [bitStep, setBitStep] = useState<number>(0);
  const [isPlayingBits, setIsPlayingBits] = useState<boolean>(false);
  const [isPlayingTrace, setIsPlayingTrace] = useState<boolean>(false);
  const [animCounter, setAnimCounter] = useState<number>(0);
  const [debouncedCode, setDebouncedCode] = useState<string>(code);
  const [activePresetId, setActivePresetId] = useState<string | null>('chained-shifts');

  const lineGutterRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bitTimerRef = useRef<number | null>(null);
  const traceTimerRef = useRef<number | null>(null);

  // Debounce auto-execution slightly while typing so feedback feels instant without jank
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedCode(code);
    }, 150);
    return () => window.clearTimeout(id);
  }, [code]);

  const result = useMemo(() => executeCode(debouncedCode), [debouncedCode]);

  // Select the first interesting shift step (or final step) when result changes dramatically
  const clampedStepIdx = result.steps.length > 0 ? Math.min(selectedStepIdx, result.steps.length - 1) : 0;
  const activeStep: TraceStep | null = result.steps[clampedStepIdx] ?? null;

  // Build shift animation timeline when activeStep is a shift or rotate
  const shiftTimeline = useMemo(() => {
    if (!activeStep || !activeStep.shiftOp || activeStep.shiftAmount === null) {
      return null;
    }
    return buildShiftTimeline(
      activeStep.before,
      activeStep.shiftOp,
      activeStep.shiftAmount,
      activeStep.width,
      activeStep.signedness
    );
  }, [activeStep]);

  const maxBitStep = shiftTimeline ? shiftTimeline.length - 1 : 0;
  const safeBitStep = shiftTimeline ? Math.min(bitStep, maxBitStep) : 0;
  const activeBitSnap = shiftTimeline ? shiftTimeline[safeBitStep] : null;

  // Whenever the selected trace step changes, reset the bit animation to its final frame
  useEffect(() => {
    setIsPlayingBits(false);
    if (shiftTimeline) {
      setBitStep(shiftTimeline.length - 1);
    } else {
      setBitStep(0);
    }
    setAnimCounter((c) => c + 1);
  }, [clampedStepIdx, activeStep?.id, shiftTimeline?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Notify parent when active shift step changes (keeps Copy C/C++ or walkthrough in sync)
  useEffect(() => {
    onActiveShiftChange?.(activeStep);
  }, [activeStep, onActiveShiftChange]);

  // Bit-level playback timer
  useEffect(() => {
    if (!isPlayingBits || !shiftTimeline) {
      if (bitTimerRef.current !== null) {
        window.clearInterval(bitTimerRef.current);
        bitTimerRef.current = null;
      }
      return;
    }
    const intervalMs = maxBitStep > 24 ? 120 : maxBitStep > 8 ? 300 : 580;
    bitTimerRef.current = window.setInterval(() => {
      setBitStep((prev) => {
        if (prev >= maxBitStep) {
          setIsPlayingBits(false);
          return maxBitStep;
        }
        setAnimCounter((c) => c + 1);
        return prev + 1;
      });
    }, intervalMs);
    return () => {
      if (bitTimerRef.current !== null) {
        window.clearInterval(bitTimerRef.current);
        bitTimerRef.current = null;
      }
    };
  }, [isPlayingBits, shiftTimeline, maxBitStep]);

  // Trace line-by-line playback timer
  useEffect(() => {
    if (!isPlayingTrace || result.steps.length === 0) {
      if (traceTimerRef.current !== null) {
        window.clearInterval(traceTimerRef.current);
        traceTimerRef.current = null;
      }
      return;
    }
    traceTimerRef.current = window.setInterval(() => {
      setSelectedStepIdx((prev) => {
        if (prev >= result.steps.length - 1) {
          setIsPlayingTrace(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1150);
    return () => {
      if (traceTimerRef.current !== null) {
        window.clearInterval(traceTimerRef.current);
        traceTimerRef.current = null;
      }
    };
  }, [isPlayingTrace, result.steps.length]);

  const stopAllPlayback = useCallback(() => {
    setIsPlayingBits(false);
    setIsPlayingTrace(false);
  }, []);

  const handleLoadPreset = (presetId: string) => {
    const found = CODE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    stopAllPlayback();
    setActivePresetId(found.id);
    onCodeChange(found.code);
    setDebouncedCode(found.code);
    const preview = executeCode(found.code);
    const firstShift = preview.steps.findIndex((s) => s.shiftOp !== null);
    setSelectedStepIdx(firstShift >= 0 ? firstShift : 0);
  };

  const handleRunNow = () => {
    stopAllPlayback();
    setDebouncedCode(code);
    const res = executeCode(code);
    if (res.steps.length > 0) {
      const firstShift = res.steps.findIndex((s) => s.shiftOp !== null);
      setSelectedStepIdx(firstShift >= 0 ? firstShift : 0);
    }
  };

  const handleTextareaScroll = () => {
    if (lineGutterRef.current && textareaRef.current) {
      lineGutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRunNow();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = code.slice(0, start) + '  ' + code.slice(end);
      setActivePresetId(null);
      onCodeChange(updated);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const handleToggleBitPlay = () => {
    if (!shiftTimeline || maxBitStep === 0) return;
    setIsPlayingTrace(false);
    if (isPlayingBits) {
      setIsPlayingBits(false);
      return;
    }
    if (safeBitStep >= maxBitStep) {
      setBitStep(0);
    }
    setIsPlayingBits(true);
  };

  const handleToggleTracePlay = () => {
    if (result.steps.length === 0) return;
    setIsPlayingBits(false);
    if (isPlayingTrace) {
      setIsPlayingTrace(false);
      return;
    }
    if (clampedStepIdx >= result.steps.length - 1) {
      setSelectedStepIdx(0);
    }
    setIsPlayingTrace(true);
  };

  const lines = code.split('\n');
  const activeLineNumber = activeStep?.lineNumber ?? null;
  const errorLineNumber = result.error?.lineNumber ?? null;

  const arithmeticSummary = useMemo(() => {
    if (!activeStep || !activeStep.shiftOp || activeStep.shiftAmount === null) return null;
    return computeArithmeticSummary(
      activeStep.before,
      activeStep.shiftOp,
      activeStep.shiftAmount,
      activeStep.width,
      activeStep.signedness,
      activeStep.after
    );
  }, [activeStep]);

  return (
    <div className="space-y-6">
      {/* Preset Snippet Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
          Try a snippet:
        </span>
        {CODE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => handleLoadPreset(preset.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePresetId === preset.id
                ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-500/80'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {preset.title}
          </button>
        ))}
      </div>

      {/* Top Split: Code Editor (left) + Execution Trace & Variable Watch (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-5 items-stretch">
        {/* Code Editor Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                C / C++ Editor
              </span>
              <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                Auto-runs live · Ctrl+Enter
              </span>
            </div>
            <button
              type="button"
              onClick={handleRunNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3 h-3" />
              Run &amp; Visualize
            </button>
          </div>

          <div className="relative flex flex-1 min-h-[230px] max-h-[340px] bg-white dark:bg-slate-900">
            {/* Synchronized line number gutter */}
            <div
              ref={lineGutterRef}
              aria-hidden="true"
              className="w-11 shrink-0 overflow-hidden select-none border-r border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 py-3.5 text-right font-mono text-xs leading-6 tabular-nums"
            >
              {lines.map((_, idx) => {
                const ln = idx + 1;
                const isErr = errorLineNumber === ln;
                const isAct = activeLineNumber === ln && !isErr;
                return (
                  <div
                    key={ln}
                    className={`pr-2.5 ${
                      isErr
                        ? 'text-rose-700 dark:text-rose-400 font-semibold bg-rose-100/80 dark:bg-rose-950/60'
                        : isAct
                          ? 'text-sky-700 dark:text-sky-400 font-semibold bg-sky-100/70 dark:bg-sky-950/60'
                          : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {ln}
                  </div>
                );
              })}
            </div>

            {/* Editable textarea */}
            <textarea
              ref={textareaRef}
              aria-label="C and C++ code input"
              value={code}
              onChange={(e) => {
                setActivePresetId(null);
                onCodeChange(e.target.value);
              }}
              onScroll={handleTextareaScroll}
              onKeyDown={handleTextareaKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder={`Enter C/C++ code, e.g.\nuint8_t x = 13;\nuint8_t y = x << 2;\n// Or a bare expression like: (0x1F << 11) | 0x07E0`}
              className="flex-1 w-full resize-none bg-transparent py-3.5 px-3.5 font-mono text-xs sm:text-[13px] leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none overflow-auto whitespace-pre"
            />
          </div>

          {/* Supported syntax hint or live parse error */}
          {result.error ? (
            <div className="px-4 py-2.5 border-t border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <span className="font-semibold font-mono">Line {result.error.lineNumber}:</span>{' '}
                {result.error.message}
              </span>
            </div>
          ) : (
            <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>
                Supports <code className="font-mono">uint8_t</code>–<code className="font-mono">uint256_t</code>,{' '}
                <code className="font-mono">__int128</code>, <code className="font-mono">&lt;&lt;</code>{' '}
                <code className="font-mono">&gt;&gt;</code> <code className="font-mono">&amp;</code>{' '}
                <code className="font-mono">|</code> <code className="font-mono">^</code>{' '}
                <code className="font-mono">~</code>, <code className="font-mono">std::rotl</code>/<code className="font-mono">rotr</code>
              </span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                {result.steps.length} step{result.steps.length === 1 ? '' : 's'} traced
              </span>
            </div>
          )}
        </div>

        {/* Execution Trace & Variables Watch Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col max-h-[385px] lg:max-h-none">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Execution trace
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  stopAllPlayback();
                  setSelectedStepIdx((p) => Math.max(0, p - 1));
                }}
                disabled={clampedStepIdx <= 0 || result.steps.length === 0}
                aria-label="Previous trace line"
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={handleToggleTracePlay}
                disabled={result.steps.length <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-sky-400 disabled:opacity-40 cursor-pointer"
              >
                {isPlayingTrace ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {isPlayingTrace ? 'Pause' : 'Step All'}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllPlayback();
                  setSelectedStepIdx((p) => Math.min(result.steps.length - 1, p + 1));
                }}
                disabled={clampedStepIdx >= result.steps.length - 1 || result.steps.length === 0}
                aria-label="Next trace line"
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 min-h-[160px] max-h-[220px]">
            {result.steps.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Type a C/C++ expression like <code className="font-mono text-slate-700 dark:text-slate-300">13 &lt;&lt; 2</code> or pick a snippet above to trace its bits.
              </div>
            ) : (
              result.steps.map((step, idx) => {
                const isSelected = idx === clampedStepIdx;
                const hasUb = step.diagnostics.some((d) => d.level === 'ub');
                const hasCaution = step.diagnostics.some((d) => d.level === 'caution');
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      stopAllPlayback();
                      setSelectedStepIdx(idx);
                    }}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50 dark:bg-sky-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 w-6 shrink-0">
                        L{step.lineNumber}
                      </span>
                      <div className="min-w-0">
                        <div className={`font-mono text-xs truncate ${step.isSubStep ? 'pl-2 text-slate-600 dark:text-slate-400' : 'font-medium text-slate-900 dark:text-slate-100'}`}>
                          {step.isSubStep ? `↳ ${step.label}` : step.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {step.width}-bit {step.signedness} · {step.kind}
                          {hasUb && (
                            <span className="ml-1.5 font-semibold text-rose-700 dark:text-rose-400">
                              · UB
                            </span>
                          )}
                          {!hasUb && hasCaution && (
                            <span className="ml-1.5 font-medium text-amber-700 dark:text-amber-400">
                              · check rule
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {step.width <= 32
                        ? `0x${toHexString(step.after, step.width)}`
                        : `0x${toHexString(step.after, step.width).slice(0, 6)}…`}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Variables in Scope at Selected Step */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-2.5 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Variables at step {activeStep ? clampedStepIdx + 1 : 0}
            </div>
            {!activeStep || activeStep.variables.length === 0 ? (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                No variables declared yet.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-[92px] overflow-y-auto">
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {activeStep.variables.map((v) => (
                      <tr key={v.name}>
                        <td className="py-1 pr-2 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {v.name}
                        </td>
                        <td className="py-1 pr-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {v.typeLabel}
                        </td>
                        <td className="py-1 pr-2 text-sky-700 dark:text-sky-400 text-right whitespace-nowrap">
                          {v.displayText}
                        </td>
                        <td className="py-1 text-slate-600 dark:text-slate-400 text-right whitespace-nowrap">
                          {v.hexText}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Visual Bit Stage for Selected Code Step */}
      {activeStep && (
        <div className="space-y-4">
          {/* Active Line Explanation Strip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                  Line {activeStep.lineNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono truncate max-w-[360px] text-slate-800 dark:text-slate-200">
                  {activeStep.source || activeStep.label}
                </span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {activeStep.explanation}
              </p>
              {activeStep.diagnostics.length > 0 && (
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {activeStep.diagnostics.map((d, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5 text-xs">
                      {d.level === 'ub' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : d.level === 'caution' ? (
                        <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span
                        className={`font-semibold ${
                          d.level === 'ub'
                            ? 'text-rose-700 dark:text-rose-400'
                            : d.level === 'caution'
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {d.label}:
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">{d.detail}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {activeStep.shiftOp && activeStep.shiftAmount !== null && (
              <button
                type="button"
                onClick={() =>
                  onOpenInSandbox({
                    width: activeStep.width,
                    signedness: activeStep.signedness,
                    op: activeStep.shiftOp!,
                    value: activeStep.before,
                    shiftAmount: activeStep.shiftAmount!,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Edit bits in Sandbox
                <ExternalLink className="w-3 h-3 opacity-60" />
              </button>
            )}
          </div>

          {/* 1) Shift / Rotate visual stage with full step-by-step animation */}
          {shiftTimeline && activeBitSnap && activeStep.shiftOp && (
            <div className="space-y-4">
              <BitRegisterView
                label="Before shift"
                sublabel={`${activeStep.width}-bit ${activeStep.signedness}`}
                value={activeStep.before}
                width={activeStep.width}
                signedness={activeStep.signedness}
              />

              {/* Animated Playback Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:px-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                    {activeStep.shiftOp === 'shl' ? (
                      <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    ) : activeStep.shiftOp === 'shr' ? (
                      <ArrowRight className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    ) : activeStep.shiftOp === 'rotl' ? (
                      <RotateCcw className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <RotateCw className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    )}
                    <span>
                      {OP_META[activeStep.shiftOp].name} ({OP_META[activeStep.shiftOp].symbol})
                      {arithmeticSummary ? ` · ${arithmeticSummary.formula}` : ''}
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    Bit step <strong className="text-slate-900 dark:text-white">{safeBitStep}</strong> of {maxBitStep}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlayingBits(false);
                        setBitStep(0);
                        setAnimCounter((c) => c + 1);
                      }}
                      disabled={safeBitStep === 0}
                      aria-label="Reset bit shift animation"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlayingBits(false);
                        setBitStep((s) => Math.max(0, s - 1));
                        setAnimCounter((c) => c + 1);
                      }}
                      disabled={safeBitStep === 0}
                      className="px-2.5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleBitPlay}
                      disabled={maxBitStep === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-lg bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 text-xs font-medium disabled:opacity-40 cursor-pointer"
                    >
                      {isPlayingBits ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlayingBits ? 'Pause' : safeBitStep >= maxBitStep && maxBitStep > 0 ? 'Replay' : 'Animate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlayingBits(false);
                        setBitStep((s) => Math.min(maxBitStep, s + 1));
                        setAnimCounter((c) => c + 1);
                      }}
                      disabled={safeBitStep >= maxBitStep}
                      className="px-2.5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      Step
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlayingBits(false);
                        setBitStep(maxBitStep);
                        setAnimCounter((c) => c + 1);
                      }}
                      disabled={safeBitStep >= maxBitStep}
                      aria-label="Jump to final shifted result"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {maxBitStep > 0 && (
                    <input
                      type="range"
                      aria-label="Bit shift step scrubber"
                      min={0}
                      max={maxBitStep}
                      value={safeBitStep}
                      onChange={(e) => {
                        setIsPlayingBits(false);
                        setBitStep(Number(e.target.value));
                        setAnimCounter((c) => c + 1);
                      }}
                      className="flex-1 min-w-[140px] accent-sky-600 dark:accent-sky-400 cursor-pointer"
                    />
                  )}
                </div>
              </div>

              <BitRegisterView
                label={`After shift (${safeBitStep === maxBitStep ? 'result' : `step ${safeBitStep} of ${maxBitStep}`})`}
                sublabel={activeStep.targetVar ? `${activeStep.targetVar} = ${formatDecimalWithSeparators(activeBitSnap.value).slice(0, 20)}` : undefined}
                value={activeBitSnap.value}
                width={activeStep.width}
                signedness={activeStep.signedness}
                origins={activeBitSnap.origins}
                op={activeStep.shiftOp}
                dropped={activeBitSnap.dropped}
                animationKey={animCounter}
                stepEnteredBit={activeBitSnap.enteredBit}
                stepExitedBit={activeBitSnap.exitedBit}
                stepNumber={safeBitStep}
              />
            </div>
          )}

          {/* 2) Binary Bitwise Mask stage (&, |, ^) */}
          {activeStep.kind === 'bitwise' && activeStep.operandB !== null && (
            <div className="space-y-3">
              <BitRegisterView
                label="Operand A"
                sublabel={`${activeStep.width}-bit ${activeStep.signedness}`}
                value={activeStep.before}
                width={activeStep.width}
                signedness={activeStep.signedness}
              />
              <BitRegisterView
                label={`Operand B (operator ${activeStep.op})`}
                sublabel={
                  activeStep.op === '&'
                    ? 'AND keeps 1 only where both bits are 1'
                    : activeStep.op === '|'
                      ? 'OR sets 1 where either bit is 1'
                      : 'XOR sets 1 where bits differ'
                }
                value={activeStep.operandB}
                width={activeStep.width}
                signedness={activeStep.signedness}
              />
              <BitRegisterView
                label={activeStep.targetVar ? `Result → ${activeStep.targetVar}` : 'Result'}
                sublabel={`after ${activeStep.op}`}
                value={activeStep.after}
                width={activeStep.width}
                signedness={activeStep.signedness}
              />
            </div>
          )}

          {/* 3) Declaration / Assign / Unary NOT / Cast / Arithmetic */}
          {!shiftTimeline && activeStep.kind !== 'bitwise' && (
            <div className="space-y-3">
              {(activeStep.kind === 'unary' || activeStep.kind === 'assign' || activeStep.kind === 'arith') &&
                activeStep.before !== activeStep.after && (
                  <BitRegisterView
                    label="Before"
                    sublabel={`${activeStep.width}-bit ${activeStep.signedness}`}
                    value={activeStep.before}
                    width={activeStep.width}
                    signedness={activeStep.signedness}
                  />
                )}
              <BitRegisterView
                label={
                  activeStep.targetVar
                    ? `${activeStep.targetVar} (${activeStep.width}-bit ${activeStep.signedness})`
                    : `Value (${activeStep.width}-bit ${activeStep.signedness})`
                }
                sublabel={activeStep.kind === 'unary' ? 'After bitwise NOT (~)' : activeStep.kind}
                value={activeStep.after}
                width={activeStep.width}
                signedness={activeStep.signedness}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
