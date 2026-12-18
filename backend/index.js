require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const { createClient } = require("@supabase/supabase-js");

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const app = express();
app.use(cors());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// JWT check: reject anyone without a valid Supabase login token
io.use(async (socket, next) => {
  const { data, error } = await supabase.auth.getUser(socket.handshake.auth.token);
  if (error || !data.user) return next(new Error("unauthorized"));
  socket.user = data.user;
  next();
});

io.on("connection", (socket) => {
  socket.on("join", async (roomId) => {
    const { data: s } = await supabase.from("sessions").select("*").eq("id", roomId).single();
    if (!s || s.status !== "active") return socket.emit("error-msg", "Session not available");

    // authorization: mentor, or the first other user to arrive becomes the student
    if (s.mentor_id !== socket.user.id) {
      if (!s.student_id) await supabase.from("sessions").update({ student_id: socket.user.id }).eq("id", roomId);
      else if (s.student_id !== socket.user.id) return socket.emit("error-msg", "Session is full");
    }
    socket.join(roomId);
    socket.roomId = roomId;

    // tell the newcomer if someone is already in the room
    const room = io.sockets.adapter.rooms.get(roomId);
    if (room && room.size > 1) socket.emit("peer-present");

    const { data: history } = await supabase.from("messages").select("*")
      .eq("session_id", roomId).order("created_at");
    socket.emit("history", history);                 // restores chat after a refresh
    socket.to(roomId).emit("peer-joined");           // tell the person already there
  });

  socket.on("code", ({ roomId, code }) => socket.to(roomId).emit("code", code));

  socket.on("chat", async ({ roomId, content }) => {
    const { data } = await supabase.from("messages")
      .insert({ session_id: roomId, sender_id: socket.user.id, content }).select().single();
    io.to(roomId).emit("chat", data);                // save first, then broadcast
  });

  socket.on("signal", ({ roomId, data }) => socket.to(roomId).emit("signal", data));

  socket.on("end", async (roomId) => {
    const { data, error } = await supabase
      .from("sessions")
      .update({ status: "ended", ended_at: new Date().toISOString() })
      .eq("id", roomId)
      .eq("mentor_id", socket.user.id)               // only the mentor can end it
      .select();
    if (error) {
      console.log("end error:", error.message);
      return socket.emit("error-msg", "Could not end session");
    }
    if (!data || data.length === 0)
      return socket.emit("error-msg", "Only the mentor can end this session");
    io.to(roomId).emit("ended");
  });

  socket.on("disconnect", () => {
    if (socket.roomId) socket.to(socket.roomId).emit("peer-left");
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log("running on " + PORT));