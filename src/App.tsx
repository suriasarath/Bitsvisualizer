import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Info,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sun,
} from 'lucide-react';
import {
  type BitWidth,
  type ShiftOp,
  type Signedness,
  BIT_WIDTHS,
  OP_META,
  analyzeStandardRules,
  buildShiftTimeline,
  computeArithmeticSummary,
  displayValue,
  formatDecimalWithSeparators,
  generateCodeSnippet,
  getTypeInfo,
  maskForWidth,
  normalizeUnsigned,
  parseIntegerInput,
  signBitMask,
  toBinaryString,
  toHexString,
  toOctalString,
  toggleBit,
} from './lib/bitwise';
import { type ShiftExample } from './data/examples';
import { CODE_PRESETS, type TraceStep } from './lib/codeRunner';
import { BitRegisterView } from './components/BitRegisterView';
import { CodeVisualizer } from './components/CodeVisualizer';
import { StepWalkthrough } from './components/StepWalkthrough';
import { ExamplesAndReference } from './components/ExamplesAndReference';

const INITIAL_WIDTH: BitWidth = 8;
const INITIAL_VALUE = 13n;
const INITIAL_SHIFT = 2;

export default function App() {
  const [workspaceMode, setWorkspaceMode] = useState<'code' | 'sandbox'>('code');
  const [editorCode, setEditorCode] = useState<string>(CODE_PRESETS[0].code);
  const [activeCodeStep, setActiveCodeStep] = useState<TraceStep | null>(null);
  const [width, setWidth] = useState<BitWidth>(INITIAL_WIDTH);
  const [signedness, setSignedness] = useState<Signedness>('unsigned');
  const [op, setOp] = useState<ShiftOp>('shl');
  const [value, setValue] = useState<bigint>(INITIAL_VALUE);
  const [rawInput, setRawInput] = useState<string>('13');
  const [inputError, setInputError] = useState<string | null>(null);
  const [shiftAmount, setShiftAmount] = useState<number>(INITIAL_SHIFT);
  const [currentStep, setCurrentStep] = useState<number>(INITIAL_SHIFT);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [quizHidden, setQuizHidden] = useState<boolean>(false);
  const [activeExampleId, setActiveExampleId] = useState<string | null>('u8-mul');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [animCounter, setAnimCounter] = useState<number>(0);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bitshift-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const playTimerRef = useRef<number | null>(null);
  const sandboxRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('bitshift-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [isDark]);

  // Derived bitwise timeline and snapshots
  const timeline = useMemo(
    () => buildShiftTimeline(value, op, shiftAmount, width, signedness),
    [value, op, shiftAmount, width, signedness]
  );

  const maxStep = timeline.length - 1;
  const safeStep = Math.min(currentStep, maxStep);
  const activeSnapshot = timeline[safeStep];
  const finalSnapshot = timeline[maxStep];

  const diagnostics = useMemo(
    () => analyzeStandardRules(value, op, shiftAmount, width, signedness),
    [value, op, shiftAmount, width, signedness]
  );

  const arithmetic = useMemo(
    () => computeArithmeticSummary(value, op, shiftAmount, width, signedness, finalSnapshot.value),
    [value, op, shiftAmount, width, signedness, finalSnapshot.value]
  );

  const codeSnippet = useMemo(
    () => generateCodeSnippet(value, op, shiftAmount, width, signedness, finalSnapshot.value),
    [value, op, shiftAmount, width, signedness, finalSnapshot.value]
  );

  const typeInfo = useMemo(() => getTypeInfo(width, signedness), [width, signedness]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (playTimerRef.current !== null) {
      window.clearInterval(playTimerRef.current);
      playTimerRef.current = null;
    }
  }, []);

  // Playback timer
  useEffect(() => {
    if (!isPlaying) {
      if (playTimerRef.current !== null) {
        window.clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
      return;
    }

    const intervalMs = maxStep > 24 ? 120 : maxStep > 8 ? 320 : 620;
    playTimerRef.current = window.setInterval(() => {
      setCurrentStep((prev) => {
        if (prev >= maxStep) {
          setIsPlaying(false);
          return maxStep;
        }
        setAnimCounter((c) => c + 1);
        return prev + 1;
      });
    }, intervalMs);

    return () => {
      if (playTimerRef.current !== null) {
        window.clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
  }, [isPlaying, maxStep]);

  const syncRawFromBigInt = useCallback(
    (uVal: bigint, targetWidth: BitWidth, targetSignedness: Signedness) => {
      const normalized = normalizeUnsigned(uVal, targetWidth);
      if (targetWidth >= 64) {
        setRawInput('0x' + toHexString(normalized, targetWidth).replace(/^0+(?=.)/, ''));
      } else {
        setRawInput(displayValue(normalized, targetWidth, targetSignedness).toString(10));
      }
      setInputError(null);
    },
    []
  );

  const handleWidthChange = (nextWidth: BitWidth) => {
    stopPlayback();
    const masked = normalizeUnsigned(value, nextWidth);
    const nextShift = Math.min(shiftAmount, nextWidth);
    setWidth(nextWidth);
    setValue(masked);
    setShiftAmount(nextShift);
    setCurrentStep(nextShift);
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
    syncRawFromBigInt(masked, nextWidth, signedness);
  };

  const handleSignednessChange = (nextSignedness: Signedness) => {
    stopPlayback();
    setSignedness(nextSignedness);
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
    syncRawFromBigInt(value, width, nextSignedness);
  };

  const handleOpChange = (nextOp: ShiftOp) => {
    stopPlayback();
    setOp(nextOp);
    setCurrentStep(Math.min(shiftAmount, width));
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
  };

  const handleRawInputChange = (nextRaw: string) => {
    setRawInput(nextRaw);
    setActiveExampleId(null);
    if (!nextRaw.trim()) {
      setInputError('Enter a number (decimal, 0x hex, 0b binary, or 0o octal).');
      return;
    }
    const parsed = parseIntegerInput(nextRaw, width);
    if (parsed.ok) {
      setValue(parsed.value);
      setInputError(null);
      setAnimCounter((c) => c + 1);
    } else {
      setInputError(parsed.error);
    }
  };

  const handleShiftAmountChange = (nextShift: number) => {
    stopPlayback();
    const clamped = Math.max(0, Math.min(width, Math.round(nextShift)));
    setShiftAmount(clamped);
    setCurrentStep(clamped);
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
  };

  const handleToggleBit = (bitIndex: number) => {
    stopPlayback();
    const next = toggleBit(value, bitIndex, width);
    setValue(next);
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
    syncRawFromBigInt(next, width, signedness);
  };

  const applyPreset = (preset: 'zero' | 'one' | 'msb' | 'alt' | 'invert' | 'allones' | 'random') => {
    stopPlayback();
    let next = value;
    const mask = maskForWidth(width);
    if (preset === 'zero') {
      next = 0n;
    } else if (preset === 'one') {
      next = 1n;
    } else if (preset === 'msb') {
      next = signBitMask(width);
    } else if (preset === 'alt') {
      const hexPattern = 'AA'.repeat(width / 8);
      next = BigInt('0x' + hexPattern) & mask;
    } else if (preset === 'invert') {
      next = (~value) & mask;
    } else if (preset === 'allones') {
      next = mask;
    } else if (preset === 'random') {
      let rand = 0n;
      for (let i = 0; i < width; i += 8) {
        rand = (rand << 8n) | BigInt(Math.floor(Math.random() * 256));
      }
      next = rand & mask;
    }
    setValue(next);
    setActiveExampleId(null);
    setAnimCounter((c) => c + 1);
    syncRawFromBigInt(next, width, signedness);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (maxStep === 0) return;
    if (quizHidden) setQuizHidden(false);
    if (safeStep >= maxStep) {
      setCurrentStep(0);
    }
    setIsPlaying(true);
  };

  const handleJumpToStep = (step: number) => {
    stopPlayback();
    const clamped = Math.max(0, Math.min(maxStep, step));
    setCurrentStep(clamped);
    setAnimCounter((c) => c + 1);
  };

  const handleOpenFromCode = useCallback(
    (params: {
      width: BitWidth;
      signedness: Signedness;
      op: ShiftOp;
      value: bigint;
      shiftAmount: number;
    }) => {
      stopPlayback();
      setWidth(params.width);
      setSignedness(params.signedness);
      setOp(params.op);
      setValue(params.value);
      setShiftAmount(params.shiftAmount);
      setCurrentStep(Math.min(params.shiftAmount, params.width));
      setQuizHidden(false);
      setActiveExampleId(null);
      setAnimCounter((c) => c + 1);
      syncRawFromBigInt(params.value, params.width, params.signedness);
      setWorkspaceMode('sandbox');
      sandboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [stopPlayback, syncRawFromBigInt]
  );

  const handleLoadExample = (example: ShiftExample) => {
    stopPlayback();
    const parsed = parseIntegerInput(example.valueInput, example.width);
    const nextVal = parsed.ok ? parsed.value : 0n;
    const typeLabel = getTypeInfo(example.width, example.signedness).cppType;
    const opSym = OP_META[example.op].symbol;
    const generatedCode = OP_META[example.op].isRotate
      ? `// ${example.title}\n#include <bit>\n${typeLabel} x = ${example.valueInput};\n${typeLabel} result = std::${example.op}(x, ${example.shiftAmount});`
      : `// ${example.title}\n${typeLabel} x = ${example.valueInput};\n${typeLabel} result = x ${opSym} ${example.shiftAmount};`;

    setEditorCode(generatedCode);
    setWidth(example.width);
    setSignedness(example.signedness);
    setOp(example.op);
    setValue(nextVal);
    setRawInput(example.valueInput);
    setInputError(null);
    setShiftAmount(example.shiftAmount);
    setCurrentStep(Math.min(example.shiftAmount, example.width));
    setQuizHidden(false);
    setActiveExampleId(example.id);
    setAnimCounter((c) => c + 1);
    sandboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyCode = async () => {
    try {
      const textToCopy = workspaceMode === 'code' ? editorCode : codeSnippet;
      await navigator.clipboard.writeText(textToCopy);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback: silent no-op if clipboard API is unavailable
    }
  };

  const beforeDisplay = displayValue(value, width, signedness);
  const currentDisplay = displayValue(activeSnapshot.value, width, signedness);
  const beforeHex = '0x' + toHexString(value, width);
  const currentHex = '0x' + toHexString(activeSnapshot.value, width);
  const currentBin = toBinaryString(activeSnapshot.value, width);
  const currentOct = '0o' + toOctalString(activeSnapshot.value, width);

  const flowDescription =
    op === 'shl'
      ? `Logical left shift · fills LSB with 0`
      : op === 'shr'
        ? signedness === 'signed'
          ? `Arithmetic right shift · fills MSB with sign bit (${(value & signBitMask(width)) !== 0n ? '1' : '0'})`
          : `Logical right shift · fills MSB with 0`
        : op === 'rotl'
          ? `Circular rotate left · MSB wraps to LSB`
          : `Circular rotate right · LSB wraps to MSB`;

  const activeHexCompact =
    width <= 32 ? currentHex : `${currentHex.slice(0, 12)}…${currentHex.slice(-8)}`;
  const activeDecCompact = (() => {
    const s = formatDecimalWithSeparators(currentDisplay);
    return s.length > 26 ? `${s.slice(0, 16)}…${s.slice(-6)}` : s;
  })();
  const beforeDecCompact = (() => {
    const s = formatDecimalWithSeparators(beforeDisplay);
    return s.length > 26 ? `${s.slice(0, 16)}…${s.slice(-6)}` : s;
  })();
  const beforeHexCompact =
    width <= 32 ? beforeHex : `${beforeHex.slice(0, 12)}…${beforeHex.slice(-8)}`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          <a
            href="#sandbox"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            BitShift Lab
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a
              href="#sandbox"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Sandbox
            </a>
            <a
              href="#walkthrough"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Walkthrough
            </a>
            <a
              href="#examples"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Examples
            </a>
            <a
              href="#reference"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Reference
            </a>
          </nav>

          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCode ? 'Copied Code' : 'Copy C/C++'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-16 sm:space-y-20">
        {/* Sandbox Section */}
        <section id="sandbox" ref={sandboxRef} className="scroll-mt-20 space-y-6">
          {/* Compact Intro Heading + Mode Switch */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Bitwise shift visualizer for C and C++
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Write C/C++ code to trace every bit live, or toggle bits directly from 8-bit through 256-bit registers.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                role="tablist"
                aria-label="Workspace mode"
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceMode === 'code'}
                  onClick={() => setWorkspaceMode('code')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    workspaceMode === 'code'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Code Editor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceMode === 'sandbox'}
                  onClick={() => setWorkspaceMode('sandbox')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    workspaceMode === 'sandbox'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Manual Sandbox
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {workspaceMode === 'code' ? (
            <CodeVisualizer
              code={editorCode}
              onCodeChange={setEditorCode}
              onOpenInSandbox={handleOpenFromCode}
              onActiveShiftChange={setActiveCodeStep}
            />
          ) : (
            <>
          {/* Workspace Control Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:p-3">
            {/* Bit width selector */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Bit width"
                className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 overflow-x-auto"
              >
                {BIT_WIDTHS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => handleWidthChange(w)}
                    className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      width === w
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>

              {/* Operator selector */}
              <div
                role="group"
                aria-label="Shift operator"
                className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 overflow-x-auto"
              >
                {(['shl', 'shr', 'rotl', 'rotr'] as ShiftOp[]).map((candidate) => (
                  <button
                    key={candidate}
                    type="button"
                    onClick={() => handleOpChange(candidate)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      op === candidate
                        ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {OP_META[candidate].shortLabel}
                  </button>
                ))}
              </div>

              {/* Signedness selector */}
              <div
                role="group"
                aria-label="Signedness"
                className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-950"
              >
                {(['unsigned', 'signed'] as Signedness[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleSignednessChange(mode)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                      signedness === mode
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Right utility actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setQuizHidden((h) => !h)}
                aria-pressed={quizHidden}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  quizHidden
                    ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-500/70'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {quizHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {quizHidden ? 'Show Result' : 'Hide Result'}
              </button>
            </div>
          </div>

          {/* Two-Zone Sandbox Grid: Left Interactive Stage (~68%), Right Control Deck (~32%) */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
            {/* Interactive Bit-Lane Stage */}
            <div className="space-y-4 min-w-0">
              {/* Before Register */}
              <div className="space-y-2.5">
                <BitRegisterView
                  label="Input register (before shift)"
                  sublabel="Click any bit to flip 0 / 1"
                  value={value}
                  width={width}
                  signedness={signedness}
                  interactive
                  onToggleBit={handleToggleBit}
                />

                {/* Bit quick-actions bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Quick fill:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'zero', label: '0' },
                      { id: 'one', label: '1' },
                      { id: 'msb', label: 'MSB' },
                      { id: 'alt', label: '0xAA…' },
                      { id: 'invert', label: '~x' },
                      { id: 'allones', label: 'All 1s' },
                      { id: 'random', label: 'Random' },
                    ].map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          applyPreset(
                            preset.id as
                              | 'zero'
                              | 'one'
                              | 'msb'
                              | 'alt'
                              | 'invert'
                              | 'allones'
                              | 'random'
                          )
                        }
                        className="px-2.5 py-1 text-xs font-mono font-medium rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Step-by-Step Playback Control Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:px-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                    {op === 'shl' ? (
                      <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : op === 'shr' ? (
                      <ArrowRight className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : op === 'rotl' ? (
                      <RotateCcw className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    ) : (
                      <RotateCw className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    )}
                    <span>{flowDescription}</span>
                  </div>

                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                    Step <span className="font-semibold text-slate-900 dark:text-white">{safeStep}</span> of {maxStep}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(0)}
                      disabled={safeStep === 0}
                      title="Reset to step 0"
                      aria-label="Reset to step 0"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(safeStep - 1)}
                      disabled={safeStep === 0}
                      title="Previous shift step"
                      aria-label="Previous shift step"
                      className="px-3 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      disabled={maxStep === 0}
                      className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlaying ? 'Pause' : safeStep >= maxStep && maxStep > 0 ? 'Replay' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(safeStep + 1)}
                      disabled={safeStep >= maxStep}
                      title="Next shift step"
                      aria-label="Next shift step"
                      className="px-3 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap"
                    >
                      Step
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(maxStep)}
                      disabled={safeStep >= maxStep}
                      title="Jump to final result"
                      aria-label="Jump to final result"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  {maxStep > 0 && (
                    <div className="flex-1 min-w-[140px] flex items-center gap-2">
                      <label htmlFor="step-scrubber" className="sr-only">
                        Playback step scrubber
                      </label>
                      <input
                        id="step-scrubber"
                        type="range"
                        min={0}
                        max={maxStep}
                        value={safeStep}
                        onChange={(e) => handleJumpToStep(Number(e.target.value))}
                        className="w-full accent-sky-600 dark:accent-sky-400 cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* After (Output) Register */}
              <BitRegisterView
                label={`Output register (${safeStep === maxStep ? 'final' : `after ${safeStep} of ${maxStep}`})`}
                sublabel={
                  OP_META[op].isRotate
                    ? `std::${op}(x, ${safeStep})`
                    : `${typeInfo.cType}(x ${OP_META[op].symbol} ${safeStep})`
                }
                value={activeSnapshot.value}
                width={width}
                signedness={signedness}
                origins={activeSnapshot.origins}
                op={op}
                dropped={activeSnapshot.dropped}
                animationKey={animCounter}
                hidden={quizHidden}
                onReveal={() => setQuizHidden(false)}
                stepEnteredBit={activeSnapshot.enteredBit}
                stepExitedBit={activeSnapshot.exitedBit}
                stepNumber={safeStep}
              />

              {/* Clean unboxed Legend (no hue-only signaling, no pill enclosures) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-sky-600 text-white font-mono text-[10px] font-semibold">
                    1
                  </span>
                  Original 1
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded border border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 font-mono text-[9px] font-semibold">
                    IN
                  </span>
                  Zero fill
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded border border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 font-mono text-[9px] font-semibold">
                    S
                  </span>
                  Sign bit / fill
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded border border-indigo-400 bg-indigo-100 text-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-200 font-mono text-[9px] font-semibold">
                    W
                  </span>
                  Wrapped bit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded border border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 font-mono text-[10px] font-semibold">
                    ×
                  </span>
                  Exited (OUT)
                </span>
              </div>
            </div>

            {/* Right Control & Concept Deck */}
            <aside className="space-y-4">
              {/* Operand & Shift Count Controls */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
                {/* Integer Input */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="value-input"
                      className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      Input value (x)
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      dec · 0x · 0b · 0o
                    </span>
                  </div>
                  <input
                    id="value-input"
                    type="text"
                    value={rawInput}
                    onChange={(e) => handleRawInputChange(e.target.value)}
                    spellCheck={false}
                    className={`w-full rounded-lg border px-3 py-2 font-mono text-sm tabular-nums bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                      inputError
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-sky-500'
                    }`}
                  />
                  {inputError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{inputError}</p>
                  )}
                </div>

                {/* Shift Amount Control */}
                <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="shift-amount-slider"
                      className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      Shift count (k)
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleShiftAmountChange(shiftAmount - 1)}
                        disabled={shiftAmount <= 0}
                        aria-label="Decrease shift count"
                        className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        aria-label="Shift count numeric value"
                        min={0}
                        max={width}
                        value={shiftAmount}
                        onChange={(e) => handleShiftAmountChange(Number(e.target.value))}
                        className="w-14 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center font-mono text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleShiftAmountChange(shiftAmount + 1)}
                        disabled={shiftAmount >= width}
                        aria-label="Increase shift count"
                        className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    id="shift-amount-slider"
                    type="range"
                    min={0}
                    max={width}
                    value={shiftAmount}
                    onChange={(e) => handleShiftAmountChange(Number(e.target.value))}
                    className="w-full accent-sky-600 dark:accent-sky-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    <span>0</span>
                    <span>{width / 4}</span>
                    <span>{width / 2}</span>
                    <span>{(width * 3) / 4}</span>
                    <span className={!OP_META[op].isRotate && shiftAmount >= width ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                      {width}{!OP_META[op].isRotate ? ' (UB)' : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* Multi-Base Conversion Readout */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Value readouts ({signedness})
                </h3>

                {quizHidden ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    Output readouts are hidden while Quiz Mode is active. Input x ={' '}
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {beforeDecCompact}
                    </span>{' '}
                    ({beforeHexCompact}).
                  </p>
                ) : (
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    <div className="py-2 flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Input (dec)</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 text-right truncate">
                        {beforeDecCompact}
                      </dd>
                    </div>
                    <div className="py-2 flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Output (dec)</dt>
                      <dd className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400 text-right truncate">
                        {activeDecCompact}
                      </dd>
                    </div>
                    <div className="py-2 flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Output (hex)</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 text-right truncate">
                        {activeHexCompact}
                      </dd>
                    </div>
                    <div className="py-2 flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Output (bin)</dt>
                      <dd className="font-mono tabular-nums text-slate-600 dark:text-slate-400 text-right truncate">
                        {width <= 16
                          ? '0b' + currentBin
                          : `0b${currentBin.slice(0, 6)}…${currentBin.slice(-6)}`}
                      </dd>
                    </div>
                    <div className="py-2 flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Output (oct)</dt>
                      <dd className="font-mono tabular-nums text-slate-600 dark:text-slate-400 text-right truncate">
                        {currentOct.length > 20 ? `${currentOct.slice(0, 12)}…${currentOct.slice(-6)}` : currentOct}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {/* Arithmetic Equivalence & C/C++ Diagnostics */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Arithmetic equivalence
                  </h3>
                  <p className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                    {arithmetic.formula}
                  </p>
                  {!quizHidden && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {arithmetic.note}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    C / C++ standard behavior
                  </h3>
                  <ul className="space-y-2">
                    {diagnostics.map((d, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed">
                        {d.level === 'ub' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        ) : d.level === 'caution' ? (
                          <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <div>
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
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-400">{d.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Live C/C++ Code Snippet */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    C++ equivalent
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="p-4 text-[11px] leading-relaxed font-mono tabular-nums text-slate-800 dark:text-slate-200 overflow-x-auto">
                  {quizHidden
                    ? codeSnippet.replace(/\/\/.*/g, '// (hidden)')
                    : codeSnippet}
                </pre>
              </div>
            </aside>
          </div>
            </>
          )}
        </section>

        {/* Dynamic Step-by-Step Calculation Walkthrough */}
        {workspaceMode === 'sandbox' && !quizHidden && (
          <StepWalkthrough
            initialUnsigned={value}
            finalUnsigned={finalSnapshot.value}
            width={width}
            signedness={signedness}
            op={op}
            shiftAmount={shiftAmount}
            timeline={timeline}
            currentStep={safeStep}
            onJumpToStep={handleJumpToStep}
            arithmetic={arithmetic}
          />
        )}
        {workspaceMode === 'code' &&
          activeCodeStep &&
          activeCodeStep.shiftOp &&
          activeCodeStep.shiftAmount !== null && (
            <StepWalkthrough
              initialUnsigned={activeCodeStep.before}
              finalUnsigned={activeCodeStep.after}
              width={activeCodeStep.width}
              signedness={activeCodeStep.signedness}
              op={activeCodeStep.shiftOp}
              shiftAmount={activeCodeStep.shiftAmount}
              timeline={buildShiftTimeline(
                activeCodeStep.before,
                activeCodeStep.shiftOp,
                activeCodeStep.shiftAmount,
                activeCodeStep.width,
                activeCodeStep.signedness
              )}
              currentStep={Math.min(activeCodeStep.shiftAmount, activeCodeStep.width)}
              onJumpToStep={(step) =>
                handleOpenFromCode({
                  width: activeCodeStep.width,
                  signedness: activeCodeStep.signedness,
                  op: activeCodeStep.shiftOp!,
                  value: activeCodeStep.before,
                  shiftAmount: step,
                })
              }
              arithmetic={computeArithmeticSummary(
                activeCodeStep.before,
                activeCodeStep.shiftOp,
                activeCodeStep.shiftAmount,
                activeCodeStep.width,
                activeCodeStep.signedness,
                activeCodeStep.after
              )}
            />
          )}

        {/* Curated Examples & C/C++ Reference */}
        <ExamplesAndReference
          onLoadExample={handleLoadExample}
          activeExampleId={activeExampleId}
        />
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>BitShift Lab · Arbitrary-width C and C++ bitwise shift explorer (8–256 bits)</span>
          <div className="flex items-center gap-4">
            <a href="#sandbox" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Sandbox
            </a>
            <a href="#examples" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Examples
            </a>
            <a href="#reference" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Reference
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
