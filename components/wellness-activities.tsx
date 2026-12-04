"use client";
import { FeedbackToast } from "./feedback-toast";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  CloudRain,
  Ear,
  Hand,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  Waves,
  Wind,
  X,
} from "lucide-react";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "./ui/dialog";
import { activityStrings as s } from "@/lib/activity-strings";
import {
  breathingPhase,
  clock,
  durations,
  relaxationPhase,
  type Activity,
} from "@/lib/activities";
import { CalmAudio, type Soundscape } from "@/lib/soundscapes";

const choices: { id: Activity; icon: typeof Wind; color: string }[] = [
  { id: "breathing", icon: Wind, color: "bg-[#e8efdf]" },
  { id: "listening", icon: AudioLines, color: "bg-[#ece7f2]" },
  { id: "grounding", icon: Ear, color: "bg-[#f6e8dc]" },
  { id: "relaxation", icon: Hand, color: "bg-[#e5edef]" },
];
const soundIcons = {
  rain: CloudRain,
  ocean: Waves,
  stream: AudioLines,
  wind: Wind,
};

export function WellnessActivities() {
  const [active, setActive] = useState<Activity | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  return (
    <Dialog
      open={active !== null}
      onOpenChange={(open) => {
        if (!open) setActive(null);
      }}
    >
      <section
        className="max-w-7xl mx-auto px-6 md:px-12 py-16 md:py-20"
        aria-labelledby="activities-title"
      >
        <div className="max-w-2xl mb-9">
          <p className="text-xs tracking-[.16em] text-[#6d7c62] mb-4">
            {s.eyebrow}
          </p>
          <h2 id="activities-title" className="text-4xl md:text-5xl mb-5">
            {s.title}
          </h2>
          <p className="text-[#64715f] leading-7">{s.intro}</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {choices.map(({ id, icon: Icon, color }) => (
            <button
              type="button"
              key={id}
              aria-haspopup="dialog"
              onClick={(event) => {
                opener.current = event.currentTarget;
                setActive(id);
              }}
              className={`group text-left rounded-[28px] p-6 border transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 ${active === id ? "border-[#647b55] bg-[#f2f5ec]" : "border-[#e2e6dc] bg-white hover:bg-[#f5f6f0]"}`}
            >
              <span className={`inline-flex p-3.5 rounded-2xl mb-6 ${color}`}>
                <Icon size={26} strokeWidth={1.5} />
              </span>
              <span className="block text-xs tracking-widest text-[#728069] mb-3">
                {s.cards[id].tag}
              </span>
              <h3 className="text-2xl mb-3">{s.cards[id].title}</h3>
              <p className="text-sm leading-6 text-[#64715f] min-h-18">
                {s.cards[id].description}
              </p>
              <span className="flex justify-between items-center gap-2 mt-6 text-sm">
                <span>{s.cards[id].duration}</span>
                <span className="rounded-full bg-[#f0f3eb] p-2">
                  <Play size={17} aria-label={s.open} />
                </span>
              </span>
            </button>
          ))}
        </div>
        {active && (
          <ActivitySession
            key={active}
            activity={active}
            restoreFocus={() => opener.current?.focus({ preventScroll: true })}
          />
        )}
        <details className="mt-6 text-sm text-[#64715f]">
          <summary className="cursor-pointer py-3 w-fit underline underline-offset-4">
            {s.sources}
          </summary>
          <p className="max-w-3xl leading-6 my-3">{s.sourceIntro}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {[
              [
                s.nhs,
                "https://www.southtees.nhs.uk/resources/brief-techniques-to-manage-anxiety/",
              ],
              [
                s.va,
                "https://veteranshealthlibrary.va.gov/Encyclopedia/3,84803",
              ],
              [
                s.nih,
                "https://www.nccih.nih.gov/health/relaxation-techniques-what-you-need-to-know",
              ],
            ].map(([label, url]) => (
              <a
                className="underline underline-offset-4"
                href={url}
                key={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label}
              </a>
            ))}
          </div>
          <p className="mt-4 leading-6">{s.soundCredit}</p>
          <p className="mt-3 leading-6">{s.safety}</p>
        </details>
      </section>
    </Dialog>
  );
}

function ActivitySession({
  activity,
  restoreFocus,
}: {
  activity: Activity;
  restoreFocus: () => void;
}) {
  const [running, setRunning] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [step, setStep] = useState(0),
    [finishedGrounding, setFinishedGrounding] = useState(false),
    [sound, setSound] = useState<Soundscape>("rain"),
    [volume, setVolume] = useState(0.35),
    [count, setCount] = useState(4),
    [error, setError] = useState(""),
    [starting, setStarting] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const audio = useRef<CalmAudio | null>(null),
    started = useRef(0),
    accumulated = useRef(0),
    heading = useRef<HTMLHeadingElement>(null);
  const grounding = activity === "grounding";
  const duration =
    activity === "breathing" ? count * 4 * 8 : durations[activity];
  const done = grounding ? finishedGrounding : elapsed >= duration;
  const breath = breathingPhase(elapsed, count),
    muscle = relaxationPhase(elapsed);
  useEffect(() => {
    return () => {
      void audio.current?.close();
    };
  }, []);
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const next = Math.min(
        duration,
        accumulated.current + (performance.now() - started.current) / 1000,
      );
      setElapsed(next);
      if (next >= duration) {
        setRunning(false);
        void audio.current?.close();
        audio.current = null;
      }
    };
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [running, duration]);
  async function toggle() {
    if (running) {
      accumulated.current = Math.min(
        duration,
        accumulated.current + (performance.now() - started.current) / 1000,
      );
      setElapsed(accumulated.current);
      setRunning(false);
      await audio.current?.pause();
      return;
    }
    setError("");
    setStarting(true);
    try {
      if (activity === "listening") {
        if (!audio.current) {
          audio.current = new CalmAudio(sound, volume);
          audio.current.stopAfter(duration - elapsed);
        }
        await audio.current.resume();
      }
      started.current = performance.now();
      setRunning(true);
    } catch {
      setError(s.audioError);
      void audio.current?.close();
      audio.current = null;
    } finally {
      setStarting(false);
    }
  }
  function reset() {
    setRunning(false);
    setElapsed(0);
    setStep(0);
    setFinishedGrounding(false);
    setResetKey((k) => k + 1);
    accumulated.current = 0;
    void audio.current?.close();
    audio.current = null;
    setError("");
  }
  const hint = s.shortHints[activity];
  return (
    <DialogContent
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        heading.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
    >
      <DialogHeader>
        <div>
          <p className="text-xs tracking-widest text-[#6d7c62] mb-1">
            {s.cards[activity].tag}
          </p>
          <DialogTitle
            tabIndex={-1}
            ref={heading}
            className="text-xl sm:text-2xl leading-tight focus:outline-none"
          >
            {s.cards[activity].title}
          </DialogTitle>
        </div>
        <DialogClose asChild>
          <Button
            size="sm"
            variant="ghost"
            className="h-9 min-h-9 w-9 shrink-0 p-0"
            aria-label={s.close}
          >
            <X size={18} />
          </Button>
        </DialogClose>
      </DialogHeader>
      <div className="activity-session-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3 sm:px-6">
        <DialogDescription className="text-[#586950] text-sm leading-5">
          {hint}
        </DialogDescription>
        {done ? (
          <div className="py-4 text-center" role="status">
            <Check size={38} className="mx-auto mb-3" />
            <h3 className="text-xl sm:text-2xl mb-2">{s.done}</h3>
            <p className="max-w-lg mx-auto leading-7 text-[#586950]">
              {s.doneBody}
            </p>
          </div>
        ) : (
          <>
            {activity === "listening" && (
              <>
                <fieldset className="my-3" disabled={running || starting}>
                  <legend className="mb-2 text-sm font-medium">
                    {s.soundChoice}
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(s.sounds) as Soundscape[]).map((id) => {
                      const Icon = soundIcons[id];
                      return (
                        <label
                          key={id}
                          className={`flex flex-row items-center justify-center gap-2 rounded-xl px-2 py-2 min-h-10 cursor-pointer border has-focus-visible:outline-2 has-disabled:cursor-default has-disabled:opacity-65 ${sound === id ? "bg-white border-[#718865]" : "border-[#dce3d5]"}`}
                        >
                          <input
                            type="radio"
                            name="soundscape"
                            value={id}
                            checked={sound === id}
                            onChange={() => {
                              void audio.current?.close();
                              audio.current = null;
                              setSound(id);
                            }}
                            className="sr-only"
                          />
                          <Icon size={18} strokeWidth={1.5} />
                          <span className="text-sm text-center">
                            {s.sounds[id]}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <label className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 text-sm">
                  <Volume2 size={20} />
                  <span>{s.volume}</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={volume}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setVolume(value);
                      audio.current?.setVolume(value);
                    }}
                    className="h-6 min-w-0 w-full accent-[#395b49]"
                  />
                </label>
              </>
            )}
            {activity === "breathing" && (
              <fieldset
                disabled={running || elapsed > 0}
                className="flex flex-wrap gap-2 mt-3"
              >
                <legend className="text-sm mb-2">{s.countLabel}</legend>
                {[4, 2].map((n) => (
                  <label
                    key={n}
                    className="inline-flex min-h-9 items-center gap-2 text-sm rounded-lg bg-white border border-[#d8e0d0] px-3 py-1.5"
                  >
                    <input
                      className="size-4 shrink-0 p-0 accent-[#395b49]"
                      type="radio"
                      name="breathing-count"
                      checked={count === n}
                      onChange={() => setCount(n)}
                    />
                    {n === 4 ? s.fourCount : s.twoCount}
                  </label>
                ))}
              </fieldset>
            )}
            {grounding ? (
              <div className="activity-session-visual text-center py-3">
                <p className="text-sm text-[#687a5e] mb-2">
                  {s.step} {step + 1} {s.of} 5
                </p>
                <div
                  className="grid place-items-center size-16 mx-auto rounded-full bg-[#e1e9d6] text-3xl mb-3"
                  aria-hidden="true"
                >
                  {s.groundingSteps[step].count}
                </div>
                <div aria-live="polite" aria-atomic="true">
                  <h3 className="text-xl sm:text-2xl mb-2">
                    {s.groundingSteps[step].title}
                  </h3>
                  <p className="max-w-lg mx-auto text-sm leading-5">
                    {s.groundingSteps[step].body}
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="activity-session-visual text-center py-3">
                  {activity === "breathing" ? (
                    <>
                      <div
                        key={`${resetKey}-${count}`}
                        className="breathing-orb breathing-active mx-auto size-24 sm:size-28 rounded-full border border-[#a8ba94] bg-[#dfe9d3] grid place-items-center"
                        style={{
                          animationDuration: `${count * 4}s`,
                          animationPlayState: running ? "running" : "paused",
                        }}
                      >
                        <span
                          className="activity-count text-4xl"
                          aria-hidden="true"
                        >
                          {breath.remaining}
                        </span>
                      </div>
                      <p
                        className="text-xl serif mt-2"
                        aria-live="polite"
                        aria-atomic="true"
                      >
                        {running
                          ? s.phases[breath.phase]
                          : elapsed > 0
                            ? s.paused
                            : s.ready}
                      </p>
                      <p className="text-sm mt-1 text-[#687a5e]">
                        {s.cycle} {Math.min(8, breath.cycle)} {s.of} 8
                      </p>
                    </>
                  ) : activity === "listening" ? (
                    <>
                      <div
                        className="sound-visual flex justify-center items-center gap-2 h-12"
                        aria-hidden="true"
                      >
                        {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                          <span
                            key={n}
                            className={`sound-bar w-2 rounded-full bg-[#96a785] ${running ? "sound-active" : ""}`}
                            style={{
                              height: `${12 + (3 - Math.abs(3 - n)) * 9}px`,
                              animationDelay: `${n * 0.16}s`,
                            }}
                          />
                        ))}
                      </div>
                      <h3 className="text-xl mt-2">{s.sounds[sound]}</h3>
                      <p className="text-sm text-[#687a5e] mt-1">
                        {running
                          ? s.soundFocus
                          : elapsed > 0
                            ? s.soundPaused
                            : s.ready}
                      </p>
                    </>
                  ) : (
                    <div aria-live="polite" aria-atomic="true">
                      <Hand
                        size={32}
                        strokeWidth={1.2}
                        className="mx-auto mb-3"
                      />
                      <p className="text-sm mb-1 text-[#687a5e]">
                        {s.muscleGroups[muscle.group]}
                      </p>
                      <h3 className="text-xl sm:text-2xl mb-2">
                        {!running
                          ? elapsed > 0
                            ? s.paused
                            : s.ready
                          : muscle.group === 3
                            ? s.rest
                            : muscle.tense
                              ? s.tense
                              : s.release}
                      </h3>
                      <p className="max-w-lg mx-auto text-sm leading-5">
                        {muscle.group === 3 || muscle.tense
                          ? s.muscleInstructions[muscle.group]
                          : s.releaseInstructions[muscle.group]}
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
        {error && <FeedbackToast key={error} message={error} />}
        <p className="text-xs text-[#64715f] leading-4 mt-2">{s.shortSafety}</p>
      </div>
      <DialogFooter>
        {done ? (
          <div className="flex justify-center">
            <Button
              size="sm"
              className="h-9 min-h-9 rounded-lg text-sm"
              onClick={reset}
            >
              <RotateCcw size={16} />
              {s.restart}
            </Button>
          </div>
        ) : grounding ? (
          <div className="flex justify-center gap-2">
            <Button
              size="sm"
              className="h-9 min-h-9 min-w-24 rounded-lg px-3 py-2 text-sm"
              variant="outline"
              disabled={step === 0}
              onClick={() => setStep((n) => n - 1)}
            >
              {s.back}
            </Button>
            <Button
              size="sm"
              className="h-9 min-h-9 min-w-24 rounded-lg px-3 py-2 text-sm"
              onClick={() =>
                step === 4 ? setFinishedGrounding(true) : setStep((n) => n + 1)
              }
            >
              {step === 4 ? s.finish : s.next}
            </Button>
          </div>
        ) : (
          <div className="max-w-md mx-auto w-full">
            <div className="flex justify-between text-sm text-[#687a5e] mb-1">
              <span>{s.remaining}</span>
              <span className="tabular-nums">{clock(duration - elapsed)}</span>
            </div>
            <progress
              aria-label={s.progress}
              max={duration}
              value={elapsed}
              className="activity-progress w-full h-2 rounded-full overflow-hidden"
            />
            <div className="flex justify-center gap-2 mt-2">
              <Button
                size="sm"
                className="h-9 min-h-9 min-w-24 rounded-lg px-3 py-2 text-sm"
                disabled={starting}
                onClick={() => void toggle()}
              >
                {running ? <Pause size={16} /> : <Play size={16} />}{" "}
                {running ? s.pause : elapsed > 0 ? s.resume : s.start}
              </Button>
              <Button
                size="sm"
                className="h-9 min-h-9 min-w-24 rounded-lg px-3 py-2 text-sm"
                variant="outline"
                onClick={reset}
                disabled={starting}
              >
                <RotateCcw size={16} />
                {s.restart}
              </Button>
            </div>
          </div>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
