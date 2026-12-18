# 1-on-1 Mentor–Student Platform

A real-time web platform where a mentor and a student join a private session and collaborate through live video, chat, and a shared code editor.

**Live demo:** https://mentor-platform-virid.vercel.app
**Backend:** https://mentor-platform-26eu.onrender.com
**Demo video:** https://drive.google.com/file/d/1QpZeUM8Bx5_4RpWk200KIH6A09XJzpWF/view?usp=sharing

> The backend runs on a free tier and sleeps when idle. If the first load is slow, open the backend link once and wait about a minute.

## Features
- Email signup and login with **mentor** and **student** roles (Supabase Auth)
- Mentor creates a session and shares an invite link; the student joins through it
- Only the two participants of a session can enter it (server-side authorization)
- **Shared code editor** (Monaco) with real-time sync and language selection
- **Live chat** with timestamps, saved to the database and restored on refresh
- **1-on-1 video and audio calls** (WebRTC), with mic and camera toggles
- Mentor can end the session; both users are notified
- Presence indicator, plus handling for a user leaving or refreshing

## Tech stack
| Layer | Technology |
|---|---|
| Frontend | Next.js (React, TypeScript), Tailwind CSS, Monaco Editor |
| Backend | Node.js, Express, Socket.io |
| Real-time video | WebRTC (Socket.io used for signaling, Google STUN server) |
| Database and auth | Supabase (PostgreSQL) |
| Hosting | Vercel (frontend), Render (backend) |

## How it works
```
Browser A <------ WebRTC (video/audio, peer to peer) ------> Browser B
    |                                                            |
    +------------- Socket.io (code, chat, signaling) ------------+
                              |
                       Express server  ---->  Supabase (auth + PostgreSQL)
```
- **Auth:** Supabase issues a JWT at login. The socket server verifies it before allowing any connection.
- **Rooms:** each session id is a Socket.io room. The server relays code, chat, and signaling messages between the two people in it.
- **Code sync:** last-write-wins with throttling (updates sent at most every 150 ms). No OT/CRDT, to keep it simple.
- **Video:** the mentor's browser creates a WebRTC offer, the student's browser answers, and ICE candidates are exchanged through the socket server. Media flows directly between browsers.

## Database
Tables: `profiles` (name, role), `sessions` (mentor, student, status, timestamps), `messages` (session, sender, content, timestamp).

## Run locally
**Prerequisites:** Node.js 20+ and a Supabase project with the three tables above.

```bash
git clone https://github.com/Jyoti212/mentor-platform.git
cd mentor-platform
```

**Backend**
```bash
cd backend
npm install
```
Create `backend/.env`:
```
SUPABASE_URL=your-project-url
SUPABASE_SERVICE_KEY=your-service-role-key
```
```bash
node index.js
```

**Frontend**
```bash
cd frontend
npm install
```
Create `frontend/.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=your-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```
```bash
npm run dev
```
Open http://localhost:3000.

## Scope and known limitations
Built as a focused MVP. Intentionally out of scope: session recording, group calls, screen sharing, code execution, AI suggestions.
- Video uses STUN only, so calls on some restrictive networks may need a TURN relay.
- Code sync is last-write-wins, so simultaneous typing can overwrite changes.
- Session timeout is not implemented yet.