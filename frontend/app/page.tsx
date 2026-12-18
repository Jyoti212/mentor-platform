"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("student");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    if (mode === "signup") {
      // 1. create the login account
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) return setError(error.message);
      // 2. save name + role in our profiles table
      if (data.user) {
        const { error: pErr } = await supabase
          .from("profiles")
          .insert({ id: data.user.id, name, role });
        if (pErr) return setError(pErr.message);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return setError(error.message);
    }
    router.push("/dashboard");
  }

  const inputStyle =
    "border border-gray-300 p-2 w-full rounded bg-white text-black placeholder-gray-500";

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white text-black p-8 rounded-lg shadow w-96 space-y-3">
        <h1 className="text-2xl font-bold text-black">
          {mode === "login" ? "Log in" : "Sign up"}
        </h1>
        {mode === "signup" && (
          <>
            <input
              className={inputStyle}
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select
              className={inputStyle}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="student">Student</option>
              <option value="mentor">Mentor</option>
            </select>
          </>
        )}
        <input
          className={inputStyle}
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className={inputStyle}
          type="password"
          placeholder="Password (min 6 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <button onClick={submit} className="bg-blue-600 text-white w-full p-2 rounded">
          {mode === "login" ? "Log in" : "Create account"}
        </button>
        <button
          className="text-sm text-blue-600"
          onClick={() => setMode(mode === "login" ? "signup" : "login")}
        >
          {mode === "login" ? "Need an account? Sign up" : "Have an account? Log in"}
        </button>
      </div>
    </main>
  );
}