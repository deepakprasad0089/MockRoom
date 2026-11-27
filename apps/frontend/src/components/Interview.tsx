import { useNavigate, useParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";

export function Interview() {
  const { interviewId } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState("Connecting...");
  const [ready, setReady] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const microphoneRef = useRef<MediaStream | null>(null);
  const inputContextRef = useRef<AudioContext | null>(null);
  const outputContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackTimeRef = useRef(0);
  const activePlaybackRef = useRef(0);
  const userSpeakingRef = useRef(false);
  const startedRef = useRef(false);
  const endingRef = useRef(false);

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    const connectTimer = window.setTimeout(() => {
      if (!active || !interviewId) return;

      socket = new WebSocket(
        `ws://localhost:3001/ws/interview?interviewId=${encodeURIComponent(interviewId)}`
      );
      socketRef.current = socket;

      socket.onopen = () => {
        if (active) setStatus("Connected; preparing interview...");
      };

      socket.onmessage = (event) => {
        if (!active) return;
        const message = JSON.parse(event.data as string) as {
          type?: string;
          message?: string;
          data?: string;
          mimeType?: string;
        };

        if (message.type === "status") {
          setReady(true);
          setStatus(message.message ?? "Ready");
        } else if (message.type === "error") {
          setStatus(message.message ?? "Interview setup failed");
        } else if (message.type === "audio" && message.data) {
          const binary = atob(message.data);
          const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
          const view = new DataView(bytes.buffer);
          const sampleCount = Math.floor(bytes.byteLength / 2);
          const sampleRate = Number(
            /rate=(\d+)/.exec(message.mimeType ?? "")?.[1] ?? 24000
          );
          const context = outputContextRef.current;

          if (!context) return;

          const buffer = context.createBuffer(1, sampleCount, sampleRate);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < sampleCount; i++) {
            samples[i] = view.getInt16(i * 2, true) / 32768;
          }

          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          const startAt = Math.max(context.currentTime, playbackTimeRef.current);
          activePlaybackRef.current += 1;
          setAiSpeaking(true);
          source.onended = () => {
            activePlaybackRef.current = Math.max(
              0,
              activePlaybackRef.current - 1
            );
            if (activePlaybackRef.current === 0) setAiSpeaking(false);
          };
          source.start(startAt);
          playbackTimeRef.current = startAt + buffer.duration;
        }
      };

      socket.onerror = () => {
        if (active) setStatus("WebSocket connection failed");
      };

      socket.onclose = (event) => {
        if (!active) return;
        setReady(false);
        setStatus(event.reason || "Disconnected");
        if (endingRef.current && interviewId) {
          navigate(`/result/${encodeURIComponent(interviewId)}`);
        }
      };
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(connectTimer);
      socket?.close();
      if (socketRef.current === socket) socketRef.current = null;
      microphoneRef.current?.getTracks().forEach((track) => track.stop());
      processorRef.current?.disconnect();
      sourceRef.current?.disconnect();
      activePlaybackRef.current = 0;
      setAiSpeaking(false);
      setUserSpeaking(false);
      void inputContextRef.current?.close();
      void outputContextRef.current?.close();
    };
  }, [interviewId, navigate]);

  async function startMicrophone() {
    const socket = socketRef.current;
    if (!ready || !socket || socket.readyState !== WebSocket.OPEN) return;

    try {
      const outputContext =
        outputContextRef.current ?? new AudioContext();
      outputContextRef.current = outputContext;
      await outputContext.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      microphoneRef.current = stream;

      const inputContext = new AudioContext({ sampleRate: 16000 });
      inputContextRef.current = inputContext;
      const source = inputContext.createMediaStreamSource(stream);
      sourceRef.current = source;
      const processor = inputContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      const mute = inputContext.createGain();
      mute.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        const input = event.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);
        let energy = 0;
        for (let i = 0; i < input.length; i++) {
          const sample = Math.max(-1, Math.min(1, input[i] ?? 0));
          energy += sample * sample;
          pcm[i] = sample < 0 ? sample * 32768 : sample * 32767;
        }
        const speaking = Math.sqrt(energy / input.length) > 0.025;
        if (speaking !== userSpeakingRef.current) {
          userSpeakingRef.current = speaking;
          setUserSpeaking(speaking);
        }

        const binary = Array.from(new Uint8Array(pcm.buffer), (byte) =>
          String.fromCharCode(byte)
        ).join("");
        socket.send(
          JSON.stringify({
            type: "audio",
            data: btoa(binary),
            mimeType: `audio/pcm;rate=${inputContext.sampleRate}`,
          })
        );
      };

      source.connect(processor);
      processor.connect(mute);
      mute.connect(inputContext.destination);
      if (!startedRef.current) {
        socket.send(JSON.stringify({ type: "start" }));
        startedRef.current = true;
      }
      setMicEnabled(true);
      userSpeakingRef.current = false;
      setUserSpeaking(false);
      setStatus("Interview in progress");
    } catch (error) {
      microphoneRef.current?.getTracks().forEach((track) => track.stop());
      microphoneRef.current = null;
      processorRef.current?.disconnect();
      processorRef.current = null;
      sourceRef.current?.disconnect();
      sourceRef.current = null;
      void inputContextRef.current?.close();
      inputContextRef.current = null;
      console.error("Could not start microphone:", error);
      setStatus("Microphone permission failed");
    }
  }

  function stopMicrophone() {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "audioStreamEnd" }));
    }
    microphoneRef.current?.getTracks().forEach((track) => track.stop());
    microphoneRef.current = null;
    processorRef.current?.disconnect();
    processorRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    void inputContextRef.current?.close();
    inputContextRef.current = null;
    userSpeakingRef.current = false;
    setUserSpeaking(false);
    setMicEnabled(false);
  }

  function endInterview() {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || endingRef.current) {
      return;
    }

    endingRef.current = true;
    stopMicrophone();
    socket.send(JSON.stringify({ type: "finish" }));
    setStatus("Finishing interview and preparing your evaluation...");
  }

  return (
    <main className="min-h-screen w-full bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col">
        <header className="flex items-center justify-between border-b border-white/10 pb-5">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-cyan-300">
              AI Mock Interview
            </p>
            <h1 className="mt-1 text-2xl font-semibold">Live session</h1>
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
            {ready ? "CONNECTED" : "CONNECTING"}
          </span>
        </header>

        <section className="flex flex-1 flex-col items-center justify-center py-10">
          <p className="mb-12 max-w-lg text-center text-slate-300">
            {status}
          </p>
          <div className="grid w-full max-w-2xl grid-cols-1 gap-10 sm:grid-cols-2">
            <div className="flex flex-col items-center gap-5">
              <div className="relative grid h-48 w-48 place-items-center">
                {aiSpeaking && (
                  <span className="absolute inset-2 rounded-full bg-cyan-400/20 voice-speaking" />
                )}
                <div
                  className={`relative grid h-36 w-36 place-items-center overflow-hidden rounded-full border border-cyan-100/30 bg-gradient-to-br from-cyan-300 via-blue-500 to-violet-700 shadow-[0_0_70px_rgba(34,211,238,0.28)] transition-transform duration-300 ${
                    aiSpeaking ? "voice-speaking scale-105" : ""
                  }`}
                  aria-label="AI interviewer orb"
                >
                  <span className="absolute -left-3 top-5 h-24 w-24 rounded-full bg-white/30 blur-2xl" />
                  <span className="absolute bottom-3 right-2 h-16 w-16 rounded-full bg-fuchsia-300/50 blur-xl" />
                  <span className="relative h-12 w-12 rounded-full border border-white/50 bg-white/20 shadow-[0_0_30px_rgba(255,255,255,0.6)] backdrop-blur-sm" />
                </div>
              </div>
              <div className="text-center">
                <p className="font-semibold">AI Interviewer</p>
                <p className="mt-1 text-sm text-slate-400">
                  {aiSpeaking ? "Speaking..." : "Listening"}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center gap-5">
              <div className="relative grid h-48 w-48 place-items-center">
                {userSpeaking && (
                  <span className="absolute inset-2 rounded-full bg-emerald-400/20 voice-speaking" />
                )}
                <div
                  className={`grid h-36 w-36 place-items-center rounded-full border border-white/15 bg-slate-800 text-4xl text-slate-200 shadow-xl transition-transform duration-200 ${
                    userSpeaking
                      ? "voice-speaking scale-105 border-emerald-300/60"
                      : ""
                  }`}
                  aria-label="Your microphone avatar"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-14 w-14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm0 0v5m-4 0h8m-11-8a7 7 0 0 0 14 0"
                    />
                  </svg>
                </div>
              </div>
              <div className="text-center">
                <p className="font-semibold">You</p>
                <p className="mt-1 text-sm text-slate-400">
                  {userSpeaking
                    ? "Speaking..."
                    : micEnabled
                      ? "Microphone on"
                      : "Microphone off"}
                </p>
              </div>
            </div>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-3 border-t border-white/10 pt-5">
          {!micEnabled ? (
            <button
              className="rounded-full bg-cyan-300 px-6 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={startMicrophone}
              disabled={!ready}
            >
              Start interview
            </button>
          ) : (
            <button
              className="rounded-full border border-white/20 bg-white/10 px-6 py-3 font-semibold transition hover:bg-white/15"
              onClick={stopMicrophone}
            >
              Mute microphone
            </button>
          )}
          <button
            className="rounded-full bg-rose-500 px-6 py-3 font-semibold text-white transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={endInterview}
            disabled={!ready || endingRef.current}
          >
            End interview
          </button>
        </footer>
      </div>
    </main>
  );
}
