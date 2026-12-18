"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { io, Socket } from "socket.io-client";
import Editor from "@monaco-editor/react";
import { supabase } from "@/lib/supabase";

function SessionContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const socketRef = useRef<Socket | null>(null);
  const codeRef = useRef("// Start coding...");
  const langRef = useRef("javascript");
  const timer = useRef<any>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [status, setStatus] = useState("Connecting...");
  const [peerHere, setPeerHere] = useState(false);
  const [role, setRole] = useState("");
  const [userId, setUserId] = useState("");
  const [code, setCode] = useState(codeRef.current);
  const [language, setLanguage] = useState("javascript");
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [ended, setEnded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let socket: Socket | undefined;
    let cancelled = false;
    let pc: RTCPeerConnection | null = null;
    let pendingCandidates: RTCIceCandidateInit[] = [];

    // Ask for camera + mic. If that fails (e.g. camera busy), fall back to mic only, then nothing.
    async function getMedia() {
      try {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {}
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {}
      return null;
    }

    // Build a fresh peer connection (the "phone line" to the other browser)
    function createPeerConnection() {
      pc?.close();
      pendingCandidates = [];
      const conn = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pc = conn;

      const stream = localStreamRef.current;
      if (stream) stream.getTracks().forEach((t) => conn.addTrack(t, stream));
      // If we have no camera/mic, we can still RECEIVE the other person's
      if (!stream || stream.getVideoTracks().length === 0)
        conn.addTransceiver("video", { direction: "recvonly" });
      if (!stream || stream.getAudioTracks().length === 0)
        conn.addTransceiver("audio", { direction: "recvonly" });

      // each network route we discover gets sent to the other person
      conn.onicecandidate = (e) => {
        if (e.candidate)
          socket?.emit("signal", {
            roomId: id,
            data: { type: "candidate", candidate: e.candidate.toJSON() },
          });
      };
      // when their video arrives, show it (and we know they are here)
      conn.ontrack = (e) => {
        setPeerHere(true);
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
      };
      return conn;
    }

    // Person already in the room calls the newcomer
    async function callPeer() {
      const conn = createPeerConnection();
      const offer = await conn.createOffer();
      await conn.setLocalDescription(offer);
      socket?.emit("signal", { roomId: id, data: { type: "offer", sdp: offer.sdp } });
    }

    async function flushCandidates() {
      for (const c of pendingCandidates) await pc?.addIceCandidate(c);
      pendingCandidates = [];
    }

    // Handles every setup message from the other person
    async function handleSignal(data: any) {
      if (data.type === "offer") {
        setPeerHere(true); // they are calling us, so they are here
        const conn = createPeerConnection();
        await conn.setRemoteDescription({ type: "offer", sdp: data.sdp });
        await flushCandidates();
        const answer = await conn.createAnswer();
        await conn.setLocalDescription(answer);
        socket?.emit("signal", { roomId: id, data: { type: "answer", sdp: answer.sdp } });
      } else if (data.type === "answer") {
        await pc?.setRemoteDescription({ type: "answer", sdp: data.sdp });
        await flushCandidates();
      } else if (data.type === "candidate") {
        // routes can arrive before the offer/answer is processed, so hold them until ready
        if (pc && pc.remoteDescription) await pc.addIceCandidate(data.candidate);
        else pendingCandidates.push(data.candidate);
      }
    }

    function closeCall() {
      pc?.close();
      pc = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    }

    async function start() {
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!session) return router.push("/");
      setUserId(session.user.id);

      const { data: p } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();
      if (cancelled) return;
      setRole(p?.role ?? "");

      // get camera BEFORE joining, so we're ready the moment the other person arrives
      const stream = await getMedia();
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      localStreamRef.current = stream;
      if (localVideoRef.current && stream) localVideoRef.current.srcObject = stream;

      socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4000", {
        auth: { token: session.access_token },
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        setStatus("Connected");
        socket!.emit("join", id);
      });
      socket.on("connect_error", () => setStatus("Could not connect to server"));
      socket.on("error-msg", (m: string) => setStatus(m));
      socket.on("history", (h: any[]) => setMessages(h));
      socket.on("chat", (m: any) =>
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m]
        )
      );
      socket.on("ended", () => {
        setStatus("Session ended");
        closeCall();
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        socket?.disconnect();
        setEnded(true);
      });
      socket.on("peer-left", () => {
        setPeerHere(false);
        closeCall();
      });
      socket.on("peer-present", () => setPeerHere(true));
      socket.on("peer-joined", () => {
        setPeerHere(true);
        socket!.emit("code", {
          roomId: id,
          code: { value: codeRef.current, language: langRef.current },
        });
        callPeer().catch(console.error);
      });
      socket.on("signal", (data: any) => {
        handleSignal(data).catch(console.error);
      });
      socket.on("code", (c: { value: string; language: string }) => {
        codeRef.current = c.value;
        langRef.current = c.language;
        setCode(c.value);
        setLanguage(c.language);
      });
    }

    start();

    return () => {
      cancelled = true;
      closeCall();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      socket?.disconnect();
    };
  }, [id, router]);

  // runs on every keystroke, but only SENDS at most once per 150ms
  function sendCode(value: string, lang: string) {
    codeRef.current = value;
    langRef.current = lang;
    if (timer.current) return;
    timer.current = setTimeout(() => {
      socketRef.current?.emit("code", {
        roomId: id,
        code: { value: codeRef.current, language: langRef.current },
      });
      timer.current = null;
    }, 150);
  }

  function onEditorChange(value: string | undefined) {
    const v = value ?? "";
    if (v === codeRef.current) return;
    setCode(v);
    sendCode(v, langRef.current);
  }

  function changeLanguage(lang: string) {
    setLanguage(lang);
    sendCode(codeRef.current, lang);
  }

  function sendChat() {
    if (!text.trim()) return;
    socketRef.current?.emit("chat", { roomId: id, content: text });
    setText("");
  }

  function copyLink() {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function endSession() {
    socketRef.current?.emit("end", id);
  }

  // turning a track off keeps the connection alive, it just sends black/silence
  function toggleMic() {
    const next = !micOn;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  }

  function toggleCam() {
    const next = !camOn;
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
  }

  if (ended)
    return (
      <main className="h-screen flex flex-col items-center justify-center gap-4">
        <h1 className="text-2xl font-bold">Session ended</h1>
        <button
          onClick={() => router.push("/dashboard")}
          className="bg-blue-600 text-white px-4 py-2 rounded"
        >
          Back to dashboard
        </button>
      </main>
    );

  return (
    <main className="h-screen flex flex-col">
      <header className="p-3 border-b flex items-center gap-4 text-sm">
        <b>Session</b>
        <span>Status: {status}</span>
        <span>Other person: {peerHere ? "Here" : "Not here"}</span>
        {role === "mentor" && (
          <button onClick={copyLink} className="border rounded px-2 py-1">
            {copied ? "Copied!" : "Copy invite link"}
          </button>
        )}
        <select
          value={language}
          onChange={(e) => changeLanguage(e.target.value)}
          className="border rounded p-1"
        >
          <option value="javascript">JavaScript</option>
          <option value="typescript">TypeScript</option>
          <option value="python">Python</option>
          <option value="java">Java</option>
          <option value="cpp">C++</option>
        </select>
        {role === "mentor" && (
          <button
            onClick={endSession}
            className="ml-auto bg-red-600 text-white px-3 py-1 rounded"
          >
            End session
          </button>
        )}
      </header>

      <div className="flex flex-1 min-h-0">
        <div className="flex-1">
          <Editor
            height="100%"
            theme="vs-dark"
            language={language}
            value={code}
            onChange={onEditorChange}
          />
        </div>

        <aside className="w-80 border-l flex flex-col">
          <div className="p-2 border-b space-y-2">
            <div className="relative">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full aspect-video bg-black rounded"
              />
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="absolute bottom-1 right-1 w-24 aspect-video bg-gray-800 rounded border border-white"
              />
            </div>
            <div className="flex gap-2 text-sm">
              <button
                onClick={toggleMic}
                className="flex-1 border rounded py-1"
              >
                {micOn ? "Mute mic" : "Unmute mic"}
              </button>
              <button
                onClick={toggleCam}
                className="flex-1 border rounded py-1"
              >
                {camOn ? "Camera off" : "Camera on"}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
            {messages.map((m) => (
              <div key={m.id} className={m.sender_id === userId ? "text-right" : ""}>
                <div className="inline-block bg-gray-200 rounded px-2 py-1 text-sm">
                  {m.content}
                </div>
                <div className="text-xs text-gray-400">
                  {new Date(m.created_at).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
          <div className="p-2 border-t flex gap-2">
            <input
              className="border rounded p-2 flex-1 text-sm"
              value={text}
              placeholder="Type a message"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendChat()}
            />
            <button onClick={sendChat} className="bg-blue-600 text-white px-3 rounded">
              Send
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={<p className="p-8">Loading...</p>}>
      <SessionContent />
    </Suspense>
  );
}