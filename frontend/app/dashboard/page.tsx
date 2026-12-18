"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Dashboard() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.push("/"); // not logged in -> back to login
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      setProfile(data);
    }
    load();
  }, [router]);

  async function createSession() {
    setError("");
    const { data, error } = await supabase
      .from("sessions")
      .insert({ mentor_id: profile.id })
      .select()
      .single();
    if (error) return setError(error.message);
    router.push(`/session/${data.id}`);
  }

  function joinSession() {
    // works with a full link or just the session id
    const id = link.trim().split("/").pop();
    if (id) router.push(`/session/${id}`);
  }

  async function logout() {
    await supabase.auth.signOut();
    router.push("/");
  }

  if (!profile)
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-100">
        <p className="text-black">Loading...</p>
      </main>
    );

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white text-black p-8 rounded-lg shadow w-96 space-y-4">
        <h1 className="text-xl font-bold text-black">
          Hi {profile.name} ({profile.role})
        </h1>

        {profile.role === "mentor" ? (
          <button
            onClick={createSession}
            className="bg-blue-600 text-white w-full p-2 rounded"
          >
            Create session
          </button>
        ) : (
          <>
            <input
              className="border border-gray-300 p-2 w-full rounded bg-white text-black placeholder-gray-500"
              placeholder="Paste session link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <button
              onClick={joinSession}
              className="bg-blue-600 text-white w-full p-2 rounded"
            >
              Join session
            </button>
          </>
        )}

        {error && <p className="text-red-600 text-sm">{error}</p>}

        <button onClick={logout} className="text-sm text-gray-600">
          Log out
        </button>
      </div>
    </main>
  );
}