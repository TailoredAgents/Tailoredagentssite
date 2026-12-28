'use client';
import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dictationWav, DICTATION_RATE, type DictationResult } from '@/lib/assistant/dictation-contract';
export function AssistantDictation({
  disabled,
  onUse,
}: {
  disabled: boolean;
  onUse: (text: string) => boolean;
}) {
  const [available, setAvailable] = useState(false),
    [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [clip, setClip] = useState<Blob | null>(null),
    [clipURL, setClipURL] = useState(''),
    [transcript, setTranscript] = useState(''),
    [receipt, setReceipt] = useState<DictationResult | null>(null),
    [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setInterval> | null>(null),
    requestId = useRef<string | null>(null),
    alive = useRef(true),
    generation = useRef(0);
  const [pending, setPending] = useState(false);
  const preview = useRef<HTMLAudioElement>(null);
  const requesting = useRef(false),
    uploading = useRef(false);

  function release() {
    const capture = recorder.current;
    recorder.current = null;
    if (capture?.state === 'recording') capture.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }
  function stop() {
    release();
    setRecording(false);
  }
  function interrupt(reason: string) {
    preview.current?.pause();
    if (!requesting.current && !recorder.current) return;
    generation.current++;
    requesting.current = false;
    stop();
    setPending(false);
    setError(reason);
  }
  useEffect(() => {
    alive.current = true;
    const devices = navigator.mediaDevices;
    setAvailable(
      !!devices?.getUserMedia && typeof MediaRecorder !== 'undefined' && typeof AudioContext !== 'undefined',
    );
    const hidden = () => {
      if (document.hidden)
        interrupt('Recording cancelled when you left Vision. Record again or type instead.');
    };
    const route = () =>
      interrupt('Audio device changed. Recording cancelled. Check your microphone and try again.');
    const leave = () => interrupt('Recording cancelled. You can start a new voice note.');
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    devices?.addEventListener('devicechange', route);
    return () => {
      alive.current = false;
      generation.current++;
      requesting.current = false;
      release();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
      devices?.removeEventListener('devicechange', route);
    };
  }, []);
  useEffect(() => {
    if (!clip) {
      setClipURL('');
      return;
    }
    const url = URL.createObjectURL(clip);
    setClipURL(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  useEffect(() => {
    if (disabled) interrupt('Recording cancelled. Check your connection or type instead.');
  }, [disabled]);
  async function discard() {
    generation.current++;
    preview.current?.pause();
    stop();
    setClip(null);
    setTranscript('');
    setReceipt(null);
    setError('');
    const id = requestId.current;
    requestId.current = null;
    if (id)
      try {
        await fetch('/api/assistant/dictation?id=' + id, { method: 'DELETE' });
      } catch {
        /* The transcript also expires server-side. */
      }
  }
  async function start() {
    if (disabled || requesting.current || recorder.current || document.hidden) return;
    requesting.current = true;
    setPending(true);
    setError('');
    const current = ++generation.current;
    const active = () => alive.current && current === generation.current;
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!active() || document.hidden) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const mime = ['audio/webm;codecs=opus', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const capture = new MediaRecorder(media, mime ? { mimeType: mime } : undefined),
        chunks: Blob[] = [];
      recorder.current = capture;
      const lost = () => {
        if (active() && capture === recorder.current)
          interrupt('Your microphone disconnected. Record again or type instead.');
      };
      for (const track of media.getAudioTracks()) {
        track.addEventListener('ended', lost, { once: true });
        track.addEventListener('mute', lost, { once: true });
      }
      capture.ondataavailable = (e) => {
        if (active() && e.data.size) chunks.push(e.data);
      };
      capture.onerror = lost;
      capture.onstop = () => {
        if (!active()) return;
        if (capture === recorder.current) {
          lost();
          return;
        }
        if (chunks.length) setClip(new Blob(chunks, { type: capture.mimeType }));
        else setError('I didn’t catch any audio. Try again or type instead.');
      };
      capture.start(1000);
      setElapsed(0);
      setRecording(true);
      const started = Date.now();
      timer.current = setInterval(() => {
        const seconds = Math.floor((Date.now() - started) / 1000);
        setElapsed(seconds);
        if (seconds >= 119) stop();
      }, 250);
    } catch {
      if (active()) {
        stop();
        setError('Microphone access was unavailable. Allow it in your browser or type your message.');
      }
    } finally {
      if (active()) {
        requesting.current = false;
        setPending(false);
      }
    }
  }
  async function readResponse(response: Response) {
    const value = await response.json();
    if (!response.ok) throw new Error(value.error_description ?? 'The voice note could not be transcribed.');
    setReceipt(value);
    if (value.status === 'completed') setTranscript(value.transcript ?? '');
    else
      setError(
        'The transcript is not confirmed. Check its saved status; it will not be sent again automatically.',
      );
  }
  async function transcribe() {
    if (!clip || disabled || uploading.current) return;
    preview.current?.pause();
    uploading.current = true;
    const active = generation.current;
    setBusy(true);
    setError('');
    try {
      if (requestId.current) {
        await readResponse(
          await fetch('/api/assistant/dictation?id=' + requestId.current, { cache: 'no-store' }),
        );
        return;
      }
      const audio = new AudioContext();
      let decoded: AudioBuffer;
      try {
        decoded = await audio.decodeAudioData(await clip.arrayBuffer());
      } finally {
        await audio.close();
      }
      if (!decoded.duration || decoded.duration > 120)
        throw Error('Keep voice notes under two minutes. Record a shorter clip.');
      const length = Math.round(decoded.duration * DICTATION_RATE),
        offline = new OfflineAudioContext(1, length, DICTATION_RATE),
        source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start();
      const rendered = await offline.startRendering(),
        wav = dictationWav(rendered.getChannelData(0));
      if (!alive.current || active !== generation.current || document.hidden) return;
      requestId.current = crypto.randomUUID();
      await readResponse(
        await fetch('/api/assistant/dictation?id=' + requestId.current, {
          method: 'POST',
          headers: { 'content-type': 'audio/wav' },
          body: new Uint8Array(wav),
        }),
      );
    } catch (e) {
      setError(
        e instanceof TypeError && requestId.current
          ? 'The connection dropped. Check the saved transcript before recording again.'
          : e instanceof Error
            ? e.message
            : 'The voice note could not finish.',
      );
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }
  return (
    <details
      className="assistant-dictation"
      onToggle={(e) => {
        if (!e.currentTarget.open) interrupt('Recording cancelled.');
      }}
    >
      <summary title="Voice note">
        <Mic size={19} aria-hidden="true" />
        <span>Voice note</span>
      </summary>
      <p>
        Record up to two minutes. Only Transcribe sends your audio to OpenAI. TA keeps a text preview for up
        to 24 hours or until you discard it.
      </p>
      {!available && <p>This browser cannot record here. You can use your keyboard’s dictation or type.</p>}
      {error && <p role="alert">{error}</p>}
      {recording && <p role="status">Recording · {elapsed}s / 120s</p>}
      {!clip && !recording && !pending && (
        <button
          type="button"
          className="dashboard-secondary-button"
          disabled={!available || disabled || busy}
          onClick={() => void start()}
        >
          Record voice note
        </button>
      )}
      {pending && <p role="status">Waiting for microphone access…</p>}
      {(recording || pending) && (
        <button
          type="button"
          className="dashboard-secondary-button"
          onClick={() => interrupt('Recording cancelled.')}
        >
          Cancel recording
        </button>
      )}
      {recording && (
        <button type="button" className="dashboard-secondary-button" onClick={stop}>
          Stop recording
        </button>
      )}
      {clip && (
        <>
          <audio ref={preview} controls aria-label="Private recording preview" src={clipURL || undefined} />
          <div className="assistant-controls">
            <button
              type="button"
              className="dashboard-secondary-button"
              disabled={busy || disabled || receipt?.status === 'completed'}
              onClick={() => void transcribe()}
            >
              {busy
                ? 'Transcribing…'
                : requestId.current
                  ? 'Check transcript status'
                  : 'Transcribe voice note'}
            </button>
            <button
              type="button"
              className="dashboard-secondary-button"
              disabled={busy}
              onClick={() => void discard()}
            >
              Discard voice note
            </button>
          </div>
        </>
      )}
      {receipt?.status === 'completed' && (
        <>
          <label>
            Review voice-note text
            <textarea
              aria-label="Review voice-note text"
              rows={4}
              maxLength={8000}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
            />
          </label>
          <p>Check names and remove background speech. You can edit your draft before sending.</p>
          <button
            type="button"
            className="dashboard-secondary-button"
            disabled={disabled || !transcript.trim()}
            onClick={() => {
              if (onUse(transcript.trim())) void discard();
              else
                setError('The combined message exceeds 8,000 characters. Shorten the text before using it.');
            }}
          >
            Use text in message
          </button>
        </>
      )}
    </details>
  );
}
