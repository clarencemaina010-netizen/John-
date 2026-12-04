import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import FootballViewport, { ActiveShotRequest } from './components/FootballViewport';
import { soundEngine } from './game/sound';
import {
  CameraPreset,
  GameMode,
  GamePhase,
  ShotOutcome,
  SpinDir,
  TurnHistoryItem,
  ZONE_KEYS,
  ZONES,
  ZoneKey,
} from './game/types';

function renderZoneIcon(key: ZoneKey) {
  switch (key) {
    case 'TL':
      return <ArrowUpLeft className="h-3.5 w-3.5 shrink-0" />;
    case 'TC':
      return <ArrowUp className="h-3.5 w-3.5 shrink-0" />;
    case 'TR':
      return <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />;
    case 'BL':
      return <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />;
    case 'BC':
      return <ArrowDown className="h-3.5 w-3.5 shrink-0" />;
    case 'BR':
      return <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />;
  }
}

export default function App() {
  const [mode, setMode] = useState<GameMode>('shootout');
  const [phase, setPhase] = useState<GamePhase>('SHOOT');
  const [turnCount, setTurnCount] = useState(1);
  const [minute, setMinute] = useState(0);
  const [youScore, setYouScore] = useState(0);
  const [cpuScore, setCpuScore] = useState(0);
  const [spinDir, setSpinDir] = useState<SpinDir>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('striker');
  const [banner, setBanner] = useState('Tap a goal zone to SHOOT (or tap the pitch)');
  const [selectedZone, setSelectedZone] = useState<ZoneKey | null>(null);
  const [hoveredZone, setHoveredZone] = useState<ZoneKey | null>(null);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [muted, setMuted] = useState(false);
  const [shotRequest, setShotRequest] = useState<ActiveShotRequest | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [history, setHistory] = useState<TurnHistoryItem[]>([]);
  const [lastOutcomeType, setLastOutcomeType] = useState<'neutral' | 'goal' | 'save' | 'concede'>('neutral');

  const requestIdRef = useRef(0);
  const turnTimerRef = useRef<number | null>(null);

  // Refs for fresh state inside callbacks
  const stateRef = useRef({
    mode,
    phase,
    turnCount,
    minute,
    youScore,
    cpuScore,
    spinDir,
  });
  stateRef.current = { mode, phase, turnCount, minute, youScore, cpuScore, spinDir };

  const clearPendingTimer = useCallback(() => {
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingTimer();
  }, [clearPendingTimer]);

  const resetGame = useCallback(
    (nextMode?: GameMode) => {
      clearPendingTimer();
      if (nextMode) setMode(nextMode);
      setPhase('SHOOT');
      setTurnCount(1);
      setMinute(0);
      setYouScore(0);
      setCpuScore(0);
      setSelectedZone(null);
      setShotRequest(null);
      setHistory([]);
      setLastOutcomeType('neutral');
      setBanner('Pick a goal zone to SHOOT');
      setResetSignal((n) => n + 1);
    },
    [clearPendingTimer],
  );

  const handleModeSwitch = useCallback(
    (newMode: GameMode) => {
      if (newMode === stateRef.current.mode) return;
      resetGame(newMode);
    },
    [resetGame],
  );

  const triggerAction = useCallback((zone: ZoneKey) => {
    const cur = stateRef.current;
    if (cur.phase !== 'SHOOT' && cur.phase !== 'SAVE') return;

    const phaseAtTrigger = cur.phase;
    requestIdRef.current += 1;
    setSelectedZone(zone);
    setPhase('ANIMATING');
    setLastOutcomeType('neutral');
    setBanner(
      phaseAtTrigger === 'SHOOT' ? 'Strike on its way...' : 'CPU strike incoming — diving...',
    );

    setShotRequest({
      id: requestIdRef.current,
      zone,
      spin: cur.spinDir,
      phaseAtTrigger,
    });
  }, []);

  const handleShotResolved = useCallback(
    (outcome: ShotOutcome) => {
      const cur = stateRef.current;
      const nextYou = outcome.isUserShot && outcome.scored ? cur.youScore + 1 : cur.youScore;
      const nextCpu = !outcome.isUserShot && outcome.scored ? cur.cpuScore + 1 : cur.cpuScore;

      setYouScore(nextYou);
      setCpuScore(nextCpu);
      setHistory((prev) => [...prev, { isUser: outcome.isUserShot, scored: outcome.scored }]);
      setBanner(outcome.text);

      if (outcome.isUserShot) {
        setLastOutcomeType(outcome.scored ? 'goal' : 'save');
      } else {
        setLastOutcomeType(outcome.scored ? 'concede' : 'goal');
      }

      clearPendingTimer();

      if (cur.mode === 'shootout') {
        const nextTurn = cur.turnCount + 1;
        setTurnCount(nextTurn);

        // End after 5 pairs (10 kicks) if not tied, or after an even sudden-death pair if not tied
        const regulationComplete = nextTurn > 10 && nextTurn % 2 === 1 && nextYou !== nextCpu;
        if (regulationComplete) {
          turnTimerRef.current = window.setTimeout(() => {
            setPhase('OVER');
            soundEngine.playWhistle(true);
            setBanner(
              nextYou > nextCpu
                ? `FULL TIME: YOU WIN ${nextYou}–${nextCpu}`
                : `FULL TIME: CPU WINS ${nextCpu}–${nextYou}`,
            );
          }, 950);
          return;
        }

        const nextPhase: GamePhase = nextTurn % 2 === 1 ? 'SHOOT' : 'SAVE';
        turnTimerRef.current = window.setTimeout(() => {
          setSelectedZone(null);
          setResetSignal((n) => n + 1);
          setPhase(nextPhase);
          setLastOutcomeType('neutral');
          setBanner(
            nextPhase === 'SHOOT'
              ? 'Your turn: Pick a goal zone to SHOOT'
              : 'Your turn: Pick a zone to DIVE',
          );
        }, 1050);
      } else {
        const nextMinute = cur.minute + 15;
        setMinute(nextMinute);

        if (nextMinute >= 90) {
          turnTimerRef.current = window.setTimeout(() => {
            setPhase('OVER');
            soundEngine.playWhistle(true);
            const res =
              nextYou > nextCpu
                ? 'YOU WIN THE MATCH!'
                : nextYou < nextCpu
                  ? 'CPU WINS THE MATCH!'
                  : 'MATCH DRAWN!';
            setBanner(`90' FULL TIME: ${res} (${nextYou}–${nextCpu})`);
          }, 950);
          return;
        }

        const nextPhase: GamePhase = outcome.isUserShot ? 'SAVE' : 'SHOOT';
        turnTimerRef.current = window.setTimeout(() => {
          setSelectedZone(null);
          setResetSignal((n) => n + 1);
          setPhase(nextPhase);
          setLastOutcomeType('neutral');
          setBanner(
            nextPhase === 'SHOOT'
              ? 'Your turn: Pick a goal zone to SHOOT'
              : 'Your turn: Pick a zone to DIVE',
          );
        }, 1050);
      }
    },
    [clearPendingTimer],
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  // Keyboard shortcuts: Q/W/E/A/S/D for goal zones, 1/2/3 for curl, H for HUD dock, R for reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === 'q') triggerAction('TL');
      else if (k === 'w') triggerAction('TC');
      else if (k === 'e') triggerAction('TR');
      else if (k === 'a') triggerAction('BL');
      else if (k === 's') triggerAction('BC');
      else if (k === 'd') triggerAction('BR');
      else if (k === '1') setSpinDir(-1);
      else if (k === '2') setSpinDir(0);
      else if (k === '3') setSpinDir(1);
      else if (k === 'h') setControlsOpen((o) => !o);
      else if (k === 'r') resetGame();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerAction, resetGame]);

  const roundLabel =
    mode === 'shootout'
      ? turnCount > 10
        ? `SD Rnd ${Math.ceil(turnCount / 2)}`
        : `Rnd ${Math.min(5, Math.ceil(turnCount / 2))}/5`
      : `${Math.min(90, minute)}'`;

  const bannerAccent =
    lastOutcomeType === 'goal'
      ? 'border-emerald-400/70 text-emerald-200'
      : lastOutcomeType === 'concede'
        ? 'border-rose-400/70 text-rose-200'
        : lastOutcomeType === 'save'
          ? 'border-amber-400/70 text-amber-200'
          : 'border-white/15 text-slate-100';

  const canAct = phase === 'SHOOT' || phase === 'SAVE';

  const userTurns = history.filter((h) => h.isUser);
  const cpuTurns = history.filter((h) => !h.isUser);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#06101b] text-slate-50">
      {/* Full-Bleed 3D WebGL Stadium Viewport */}
      <div className="absolute inset-0">
        <FootballViewport
          phase={phase}
          cameraPreset={cameraPreset}
          shotRequest={shotRequest}
          resetSignal={resetSignal}
          onZoneTap={triggerAction}
          onShotResolved={handleShotResolved}
          onHoverZoneChange={setHoveredZone}
        />
      </div>

      {/* Top Broadcast Header (Compact, solid-translucent, zero backdrop-blur) */}
      <header className="pointer-events-auto relative z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-[#08111d]/92 px-3 py-2 sm:px-5">
        {/* Left: Mode Switcher */}
        <div
          className="flex shrink-0 items-center rounded-lg border border-slate-700/80 bg-[#0d192b] p-0.5"
          role="group"
          aria-label="Game Mode"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch('shootout')}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              mode === 'shootout'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Shootout
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('match')}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              mode === 'match'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            90&apos; Match
          </button>
        </div>

        {/* Center: Unboxed Scoreboard & Clock */}
        <div className="flex min-w-0 items-center gap-2.5 text-sm sm:gap-3.5">
          <span className="font-mono-num whitespace-nowrap text-xs font-semibold text-slate-400 sm:text-sm">
            {roundLabel}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-display text-sm font-bold tracking-wide text-slate-200 sm:text-base">
              YOU
            </span>
            <span className="font-mono-num text-base font-bold text-emerald-400 sm:text-lg">
              {youScore}
            </span>
            <span className="text-slate-500">–</span>
            <span className="font-mono-num text-base font-bold text-sky-400 sm:text-lg">
              {cpuScore}
            </span>
            <span className="font-display text-sm font-bold tracking-wide text-slate-200 sm:text-base">
              CPU
            </span>
          </div>
        </div>

        {/* Right: Audio & New Game */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute stadium audio' : 'Mute stadium audio'}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-700/80 bg-[#0f1d31] text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => resetGame()}
            className="flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700/80 bg-[#0f1d31] px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New Game</span>
          </button>
        </div>
      </header>

      {/* Commentary & Shootout Tally Strip (Non-intrusive, zero pill clutter) */}
      <div className="pointer-events-none relative z-10 mt-2.5 flex flex-col items-center gap-1.5 px-3">
        <div
          className={`max-w-xl rounded-lg border bg-[#08111d]/90 px-4 py-1.5 text-center text-xs font-semibold tracking-wide transition-colors sm:text-sm ${bannerAccent}`}
          aria-live="polite"
        >
          {banner}
        </div>

        {mode === 'shootout' && (
          <div className="flex items-center gap-4 rounded-md border border-white/10 bg-[#08111d]/85 px-3 py-1 text-[11px] font-medium text-slate-400">
            <div className="flex items-center gap-1">
              <span className="mr-1 text-slate-300">YOU</span>
              {Array.from({ length: Math.max(5, userTurns.length) }).map((_, i) => {
                const item = userTurns[i];
                const colorClass = !item
                  ? 'border border-slate-600 bg-transparent'
                  : item.scored
                    ? 'bg-emerald-400'
                    : 'bg-rose-500';
                return <span key={`u-${i}`} className={`h-2 w-2 rounded-xs ${colorClass}`} />;
              })}
            </div>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <div className="flex items-center gap-1">
              <span className="mr-1 text-slate-300">CPU</span>
              {Array.from({ length: Math.max(5, cpuTurns.length) }).map((_, i) => {
                const item = cpuTurns[i];
                const colorClass = !item
                  ? 'border border-slate-600 bg-transparent'
                  : item.scored
                    ? 'bg-sky-400'
                    : 'bg-slate-500';
                return <span key={`c-${i}`} className={`h-2 w-2 rounded-xs ${colorClass}`} />;
              })}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-10 flex flex-col items-center px-3 pb-3 transition-transform duration-200 ease-out ${
          controlsOpen ? 'translate-y-0' : 'translate-y-[calc(100%-36px)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setControlsOpen((o) => !o)}
          className="pointer-events-auto mb-1.5 flex cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-[#08111d]/92 px-3 py-1 text-[11px] font-semibold text-slate-300 transition-colors hover:text-white"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          )}
        </button>

        <div className="pointer-events-auto w-full max-w-[680px] rounded-xl border border-white/12 bg-[#08111d]/92 p-3 shadow-2xl">
          {phase === 'OVER' ? (
            <div className="flex flex-col items-center justify-between gap-3 py-1 sm:flex-row">
              <div>
                <p className="font-display text-lg font-bold text-white">
                  {youScore > cpuScore
                    ? 'Victory at Full Time'
                    : youScore < cpuScore
                      ? 'CPU Claims the Match'
                      : 'Honors Even at Full Time'}
                </p>
                <p className="text-xs text-slate-400">
                  Final Score: YOU {youScore} – {cpuScore} CPU
                </p>
              </div>
              <button
                type="button"
                onClick={() => resetGame()}
                className="cursor-pointer whitespace-nowrap rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-500"
              >
                Play Again
              </button>
            </div>
          ) : (
            <>
              {/* 3x2 Goal Target Grid */}
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {ZONE_KEYS.map((key) => {
                  const zone = ZONES[key];
                  const isHighlighted = selectedZone === key || (canAct && hoveredZone === key);
                  const activeBg =
                    phase === 'SAVE'
                      ? 'border-sky-400 bg-sky-600 text-white'
                      : 'border-emerald-400 bg-emerald-600 text-white';

                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!canAct}
                      onClick={() => triggerAction(key)}
                      className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-bold transition-colors sm:text-sm ${
                        isHighlighted
                          ? activeBg
                          : canAct
                            ? 'border-slate-700/90 bg-[#112036] text-slate-100 hover:border-emerald-400/60 hover:bg-[#172b47]'
                            : 'cursor-not-allowed border-slate-800 bg-[#0d1726] text-slate-500'
                      }`}
                    >
                      {renderZoneIcon(key)}
                      <span className="whitespace-nowrap">{zone.shortLabel}</span>
                      <span className="hidden text-[10px] font-medium opacity-60 sm:inline">
                        {zone.hotkey}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Curl & Camera Controls */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-400">Curl:</span>
                  <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#0d192b] p-0.5">
                    {(
                      [
                        { dir: -1 as SpinDir, label: 'Left' },
                        { dir: 0 as SpinDir, label: 'Straight' },
                        { dir: 1 as SpinDir, label: 'Right' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSpinDir(opt.dir)}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          spinDir === opt.dir
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-400">View:</span>
                  <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#0d192b] p-0.5">
                    {(
                      [
                        { id: 'striker' as CameraPreset, label: 'Striker' },
                        { id: 'broadcast' as CameraPreset, label: 'Broadcast' },
                        { id: 'keeper' as CameraPreset, label: 'Keeper' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => setCameraPreset(cam.id)}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          cameraPreset === cam.id
                            ? 'bg-slate-200 text-slate-900'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
