"use client";
import { FeedbackToast } from "./feedback-toast";

import { useEffect, useRef, useState } from "react";

import { Mic, Square, Trash2 } from "lucide-react";

import { Button } from "./ui/button";

import { en as s } from "@/lib/strings";

export function Recorder({ onChange }: { onChange: (b: Blob | null) => void }) {
  const [recording, setRecording] = useState(false),
    [audio, setAudio] = useState<string>(),
    [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    stream = useRef<MediaStream | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio);
    },
    [audio],
  );

  async function start() {
    setError("");
    try {
      if (!window.MediaRecorder || !MediaRecorder.isTypeSupported("audio/webm"))
        throw Error(s.notAvailable);
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      const r = new MediaRecorder(stream.current, { mimeType: "audio/webm" }),
        chunks: BlobPart[] = [];
      recorder.current = r;
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        if (timer.current) clearTimeout(timer.current);
        stream.current?.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "audio/webm" });
        if (blob.size > 5 * 1024 * 1024) {
          setError(s.largeRecording);
          return;
        }
        onChange(blob);
        setAudio(URL.createObjectURL(blob));
        setRecording(false);
      };
      r.start();
      setRecording(true);
      timer.current = setTimeout(
        () => r.state === "recording" && r.stop(),
        120000,
      );
    } catch (e) {
      setError(
        (e as Error).message === s.notAvailable ? s.notAvailable : s.permission,
      );
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-center">
        <Button
          type="button"
          variant="outline"
          onClick={() => (recording ? recorder.current?.stop() : start())}
        >
          {recording ? <Square size={18} /> : <Mic size={18} />}{" "}
          {recording ? s.stop : s.record}
        </Button>
        {recording && (
          <span role="status" className="text-red-700">
            {s.recording}
          </span>
        )}
        {audio && (
          <>
            <audio controls src={audio} />
            <Button
              variant="ghost"
              aria-label={s.remove}
              onClick={() => {
                setAudio(undefined);
                onChange(null);
              }}
            >
              <Trash2 size={18} />
            </Button>
          </>
        )}
      </div>
      {error && <FeedbackToast key={error} message={error} />}
    </div>
  );
}
