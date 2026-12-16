import hashlib
import hmac
import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from db import UPLOAD_DIR, get_conn, init_db
from party import MAX_PARTY_SIZE, Participant, SongSuggestion, party_manager
from vocal_engine import VocalAnalysisEngine
from vocal_engine.audio_input import validate_upload
from vocal_engine.scoring_engine import ScoringWeights

SECRET_KEY = os.environ.get("AI_KARAOKE_SECRET", "dev-local-secret-change-in-prod")
app = FastAPI(title="AI Karaoke Vocal Engine & API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

engine = VocalAnalysisEngine()


@app.on_event("startup")
def startup_event() -> None:
    init_db()


# ---------------- Auth Helpers ----------------

def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, hex_dk = stored.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), hex_dk)


def create_token(user_id: str) -> str:
    exp = int((datetime.now(timezone.utc) + timedelta(days=7)).timestamp())
    payload = f"{user_id}.{exp}"
    sig = hmac.new(SECRET_KEY.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_token(token: str) -> Optional[str]:
    try:
        user_id, exp_str, sig = token.split(".", 2)
        if int(exp_str) < int(datetime.now(timezone.utc).timestamp()):
            return None
        payload = f"{user_id}.{exp_str}"
        expected = hmac.new(SECRET_KEY.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
        if hmac.compare_digest(sig, expected):
            return user_id
    except Exception:
        return None
    return None


def get_current_user_optional(authorization: Optional[str] = Header(default=None)) -> Optional[Dict[str, Any]]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    user_id = verify_token(token)
    if not user_id:
        return None
    conn = get_conn()
    row = conn.execute("SELECT id, username, email, avatar, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def require_user(user: Optional[Dict[str, Any]] = Depends(get_current_user_optional)) -> Dict[str, Any]:
    if not user:
        raise HTTPException(status_code=401, detail="Требуется авторизация")
    return user


# ---------------- Schemas ----------------

class RegisterReq(BaseModel):
    username: str = Field(min_length=2, max_length=32)
    email: str = Field(min_length=4, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginReq(BaseModel):
    email: str
    password: str


class AnalyzeFramesReq(BaseModel):
    song_id: Optional[str] = None
    frames: List[Dict[str, Any]]
    reference_melody: Optional[List[Dict[str, Any]]] = None
    weights: Optional[Dict[str, float]] = None


class SavePerformanceReq(BaseModel):
    song_id: str
    is_public: bool = False
    final_score: float
    pitch_score: Optional[float] = None
    timing_score: float
    stability_score: float
    completeness_score: float
    dynamics_score: float
    analysis_json: Dict[str, Any]


class VisibilityReq(BaseModel):
    is_public: bool


class ChallengeReq(BaseModel):
    song_id: str
    title: str = Field(min_length=3, max_length=80)
    target_score: float = Field(ge=10, le=100)


class CreatePartyReq(BaseModel):
    host_name: str = Field(min_length=1, max_length=24)


# ---------------- Health ----------------

@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "engine": "AI Karaoke Vocal Engine 1.0"}


# ---------------- Auth Endpoints ----------------

@app.post("/api/auth/register")
def register(req: RegisterReq) -> Dict[str, Any]:
    conn = get_conn()
    exists = conn.execute(
        "SELECT id FROM users WHERE email = ? OR username = ?",
        (req.email.lower().strip(), req.username.strip()),
    ).fetchone()
    if exists:
        conn.close()
        raise HTTPException(status_code=400, detail="Пользователь с таким email или никнеймом уже существует")

    uid = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    avatar = f"https://api.dicebear.com/9.x/glass/svg?seed={req.username.strip()}"
    conn.execute(
        "INSERT INTO users (id, username, email, password_hash, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (uid, req.username.strip(), req.email.lower().strip(), hash_password(req.password), avatar, now),
    )
    conn.commit()
    conn.close()
    token = create_token(uid)
    return {
        "token": token,
        "user": {"id": uid, "username": req.username.strip(), "email": req.email.lower().strip(), "avatar": avatar, "created_at": now},
    }


@app.post("/api/auth/login")
def login(req: LoginReq) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (req.email.lower().strip(),)).fetchone()
    conn.close()
    if not row or not verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    token = create_token(row["id"])
    return {
        "token": token,
        "user": {
            "id": row["id"],
            "username": row["username"],
            "email": row["email"],
            "avatar": row["avatar"],
            "created_at": row["created_at"],
        },
    }


@app.get("/api/auth/me")
def me(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    conn = get_conn()
    perfs = conn.execute(
        """
        SELECT p.*, s.title AS song_title, s.artist AS song_artist
        FROM performances p
        JOIN songs s ON s.id = p.song_id
        WHERE p.user_id = ?
        ORDER BY p.created_at DESC
        """,
        (user["id"],),
    ).fetchall()
    achievements = conn.execute(
        """
        SELECT a.*, ua.unlocked_at
        FROM user_achievements ua
        JOIN achievements a ON a.id = ua.achievement_id
        WHERE ua.user_id = ?
        ORDER BY ua.unlocked_at DESC
        """,
        (user["id"],),
    ).fetchall()
    all_achievements = conn.execute("SELECT * FROM achievements").fetchall()
    favs = conn.execute(
        "SELECT song_id FROM favorites WHERE user_id = ?",
        (user["id"],),
    ).fetchall()
    conn.close()

    perf_list = [dict(r) for r in perfs]
    scores = [p["final_score"] for p in perf_list]
    pitch_scores = [p["pitch_score"] for p in perf_list if p["pitch_score"] is not None]
    timing_scores = [p["timing_score"] for p in perf_list]

    return {
        "user": user,
        "stats": {
            "total_songs": len(perf_list),
            "avg_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "best_score": round(max(scores), 1) if scores else 0.0,
            "avg_pitch": round(sum(pitch_scores) / len(pitch_scores), 1) if pitch_scores else None,
            "avg_timing": round(sum(timing_scores) / len(timing_scores), 1) if timing_scores else 0.0,
        },
        "performances": perf_list,
        "unlocked_achievements": [dict(a) for a in achievements],
        "all_achievements": [dict(a) for a in all_achievements],
        "favorites": [f["song_id"] for f in favs],
    }


@app.delete("/api/users/me")
def delete_account(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, str]:
    conn = get_conn()
    conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ---------------- Songs Endpoints ----------------

@app.get("/api/songs")
def list_songs(
    q: Optional[str] = None,
    genre: Optional[str] = None,
    language: Optional[str] = None,
    sort: str = "popular",
    user: Optional[Dict[str, Any]] = Depends(get_current_user_optional),
) -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM songs").fetchall()
    fav_ids = set()
    if user:
        fav_rows = conn.execute("SELECT song_id FROM favorites WHERE user_id = ?", (user["id"],)).fetchall()
        fav_ids = {r["song_id"] for r in fav_rows}
    conn.close()

    songs = []
    for r in rows:
        item = dict(r)
        item["lyrics_reference"] = json.loads(item["lyrics_reference"])
        item["reference_melody"] = json.loads(item["reference_melody"]) if item["reference_melody"] else []
        item["has_word_sync"] = bool(item["has_word_sync"])
        item["is_demo"] = bool(item["is_demo"])
        item["is_favorite"] = item["id"] in fav_ids
        songs.append(item)

    if q:
        ql = q.lower().strip()
        songs = [s for s in songs if ql in s["title"].lower() or ql in s["artist"].lower() or ql in s["genre"].lower()]
    if genre and genre != "Все":
        songs = [s for s in songs if s["genre"] == genre]
    if language and language != "all":
        songs = [s for s in songs if s["language"] == language]

    if sort == "newest":
        songs.sort(key=lambda s: s["created_at"], reverse=True)
    elif sort == "duration":
        songs.sort(key=lambda s: s["duration"])
    else:
        songs.sort(key=lambda s: s["plays_count"], reverse=True)

    return {"songs": songs}


@app.get("/api/songs/{song_id}")
def get_song(song_id: str) -> Dict[str, Any]:
    conn = get_conn()
    r = conn.execute("SELECT * FROM songs WHERE id = ?", (song_id,)).fetchone()
    conn.close()
    if not r:
        raise HTTPException(status_code=404, detail="Песня не найдена")
    item = dict(r)
    item["lyrics_reference"] = json.loads(item["lyrics_reference"])
    item["reference_melody"] = json.loads(item["reference_melody"]) if item["reference_melody"] else []
    item["has_word_sync"] = bool(item["has_word_sync"])
    item["is_demo"] = bool(item["is_demo"])
    return {"song": item}


@app.post("/api/songs/upload")
async def upload_song(
    file: UploadFile = File(...),
    title: str = Form(...),
    artist: str = Form("Пользовательский трек"),
    genre: str = Form("Поп"),
    duration: int = Form(180),
    lyrics_json: str = Form("[]"),
    melody_json: str = Form("[]"),
) -> Dict[str, Any]:
    raw = await file.read()
    try:
        validate_upload(file.filename or "audio.mp3", file.content_type, len(raw))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    ext = "." + (file.filename or "audio.mp3").rsplit(".", 1)[-1].lower()
    song_id = f"upload-{uuid.uuid4().hex[:10]}"
    safe_filename = f"{song_id}{ext}"
    dest = UPLOAD_DIR / safe_filename
    dest.write_bytes(raw)

    now = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO songs (
            id, title, artist, cover_url, duration, genre, language,
            source_type, reference_audio, lyrics_reference, reference_melody,
            has_word_sync, is_demo, plays_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            song_id,
            title.strip(),
            artist.strip(),
            "linear-gradient(135deg, #38BDF8 0%, #EC4899 100%)",
            max(1, duration),
            genre,
            "ru",
            "upload",
            f"/uploads/{safe_filename}",
            lyrics_json,
            melody_json,
            0,
            0,
            0,
            now,
        ),
    )
    conn.commit()
    conn.close()
    return {"song_id": song_id, "audio_url": f"/uploads/{safe_filename}"}


@app.post("/api/favorites/{song_id}")
def toggle_favorite(song_id: str, user: Dict[str, Any] = Depends(require_user)) -> Dict[str, bool]:
    conn = get_conn()
    exists = conn.execute(
        "SELECT 1 FROM favorites WHERE user_id = ? AND song_id = ?",
        (user["id"], song_id),
    ).fetchone()
    if exists:
        conn.execute("DELETE FROM favorites WHERE user_id = ? AND song_id = ?", (user["id"], song_id))
        fav = False
    else:
        conn.execute("INSERT INTO favorites (user_id, song_id) VALUES (?, ?)", (user["id"], song_id))
        fav = True
    conn.commit()
    conn.close()
    return {"is_favorite": fav}


# ---------------- Vocal Analysis Endpoint ----------------

@app.post("/api/analyze")
def analyze_vocal(req: AnalyzeFramesReq) -> Dict[str, Any]:
    ref_melody = req.reference_melody or []
    if req.song_id and not ref_melody:
        conn = get_conn()
        row = conn.execute("SELECT reference_melody FROM songs WHERE id = ?", (req.song_id,)).fetchone()
        conn.close()
        if row and row["reference_melody"]:
            ref_melody = json.loads(row["reference_melody"])

    weights = None
    if req.weights:
        weights = ScoringWeights(
            pitch=float(req.weights.get("pitch", 0.40)),
            timing=float(req.weights.get("timing", 0.25)),
            stability=float(req.weights.get("stability", 0.15)),
            completeness=float(req.weights.get("completeness", 0.10)),
            dynamics=float(req.weights.get("dynamics", 0.10)),
        )

    result = engine.analyze_frames(req.frames, ref_melody, weights)
    return {"analysis": result}


# ---------------- Performances & Achievements ----------------

def _unlock_achievements(conn, user_id: str, final_score: float) -> List[Dict[str, Any]]:
    now = datetime.now(timezone.utc).isoformat()
    total = conn.execute("SELECT COUNT(*) FROM performances WHERE user_id = ?", (user_id,)).fetchone()[0]
    prev_best_row = conn.execute(
        "SELECT MAX(final_score) FROM performances WHERE user_id = ?", (user_id,)
    ).fetchone()
    prev_best = prev_best_row[0] if prev_best_row and prev_best_row[0] is not None else 0.0

    to_unlock: List[str] = ["first_performance"]
    if final_score >= 50:
        to_unlock.append("score_50")
    if final_score >= 80:
        to_unlock.append("score_80")
    if final_score >= 90:
        to_unlock.append("score_90")
    if total >= 10:
        to_unlock.append("songs_10")
    if total >= 50:
        to_unlock.append("songs_50")
    if total > 1 and final_score >= prev_best:
        to_unlock.append("personal_best")

    newly_unlocked: List[Dict[str, Any]] = []
    for code in to_unlock:
        ach = conn.execute("SELECT * FROM achievements WHERE code = ?", (code,)).fetchone()
        if not ach:
            continue
        already = conn.execute(
            "SELECT 1 FROM user_achievements WHERE user_id = ? AND achievement_id = ?",
            (user_id, ach["id"]),
        ).fetchone()
        if not already:
            conn.execute(
                "INSERT INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)",
                (user_id, ach["id"], now),
            )
            newly_unlocked.append(dict(ach))
    return newly_unlocked


@app.post("/api/performances")
def save_performance(req: SavePerformanceReq, user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    conn = get_conn()
    pid = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO performances (
            id, user_id, song_id, created_at, audio_url, is_public,
            final_score, pitch_score, timing_score, stability_score,
            completeness_score, dynamics_score, analysis_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            pid,
            user["id"],
            req.song_id,
            now,
            None,
            1 if req.is_public else 0,
            req.final_score,
            req.pitch_score,
            req.timing_score,
            req.stability_score,
            req.completeness_score,
            req.dynamics_score,
            json.dumps(req.analysis_json, ensure_ascii=False),
        ),
    )
    conn.execute("UPDATE songs SET plays_count = plays_count + 1 WHERE id = ?", (req.song_id,))
    unlocked = _unlock_achievements(conn, user["id"], req.final_score)
    conn.commit()
    conn.close()
    return {"id": pid, "unlocked_achievements": unlocked}


@app.patch("/api/performances/{perf_id}/visibility")
def update_visibility(perf_id: str, req: VisibilityReq, user: Dict[str, Any] = Depends(require_user)) -> Dict[str, bool]:
    conn = get_conn()
    conn.execute(
        "UPDATE performances SET is_public = ? WHERE id = ? AND user_id = ?",
        (1 if req.is_public else 0, perf_id, user["id"]),
    )
    conn.commit()
    conn.close()
    return {"is_public": req.is_public}


@app.delete("/api/performances/{perf_id}")
def delete_performance(perf_id: str, user: Dict[str, Any] = Depends(require_user)) -> Dict[str, str]:
    conn = get_conn()
    conn.execute("DELETE FROM performances WHERE id = ? AND user_id = ?", (perf_id, user["id"]))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ---------------- Leaderboard & Challenges ----------------

@app.get("/api/leaderboard")
def get_leaderboard(period: str = "all") -> Dict[str, Any]:
    conn = get_conn()
    since_clause = ""
    params: List[Any] = []
    if period == "week":
        since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
        since_clause = "AND p.created_at >= ?"
        params.append(since)
    elif period == "month":
        since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        since_clause = "AND p.created_at >= ?"
        params.append(since)

    rows = conn.execute(
        f"""
        SELECT
            u.id, u.username, u.avatar,
            MAX(p.final_score) AS best_score,
            COUNT(p.id) AS songs_count,
            ROUND(AVG(p.final_score), 1) AS avg_score
        FROM performances p
        JOIN users u ON u.id = p.user_id
        WHERE p.is_public = 1 {since_clause}
        GROUP BY u.id
        ORDER BY best_score DESC, avg_score DESC
        LIMIT 50
        """,
        params,
    ).fetchall()

    top_performances = conn.execute(
        f"""
        SELECT p.id, p.final_score, p.created_at, u.username, u.avatar, s.title AS song_title, s.artist AS song_artist
        FROM performances p
        JOIN users u ON u.id = p.user_id
        JOIN songs s ON s.id = p.song_id
        WHERE p.is_public = 1 {since_clause}
        ORDER BY p.final_score DESC
        LIMIT 10
        """,
        params,
    ).fetchall()
    conn.close()

    leaders = []
    for idx, r in enumerate(rows, start=1):
        d = dict(r)
        d["rank"] = idx
        leaders.append(d)

    return {"leaders": leaders, "top_performances": [dict(p) for p in top_performances]}


@app.get("/api/challenges")
def list_challenges() -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT c.*, u.username AS creator_name, s.title AS song_title, s.artist AS song_artist
        FROM challenges c
        JOIN users u ON u.id = c.creator_id
        JOIN songs s ON s.id = c.song_id
        ORDER BY c.created_at DESC
        """
    ).fetchall()
    conn.close()
    return {"challenges": [dict(r) for r in rows]}


@app.post("/api/challenges")
def create_challenge(req: ChallengeReq, user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    conn = get_conn()
    cid = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO challenges (id, creator_id, song_id, title, target_score, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (cid, user["id"], req.song_id, req.title.strip(), req.target_score, now),
    )
    conn.commit()
    conn.close()
    return {"id": cid}


# ---------------- Party Mode (1-8 Players) ----------------

@app.post("/api/party/create")
def create_party(req: CreatePartyReq) -> Dict[str, str]:
    return party_manager.create_room(req.host_name.strip())


@app.get("/api/party/{room_code}")
def get_party(room_code: str) -> Dict[str, Any]:
    room = party_manager.get_room(room_code)
    if not room:
        raise HTTPException(status_code=404, detail="Комната не найдена")
    return {"room": room.to_public_dict()}


@app.websocket("/ws/party/{room_code}")
async def party_websocket(websocket: WebSocket, room_code: str):
    room = party_manager.get_room(room_code)
    if not room:
        await websocket.close(code=4004, reason="Комната не найдена")
        return

    nickname = (websocket.query_params.get("nickname") or "Игрок").strip()[:24]
    participant_id = (websocket.query_params.get("participant_id") or str(uuid.uuid4())[:8]).strip()
    host_secret = websocket.query_params.get("host_secret") or ""
    is_host = bool(host_secret and hmac.compare_digest(host_secret, room.host_secret))
    if is_host:
        participant_id = room.host_id

    if participant_id not in room.participants and len(room.participants) >= MAX_PARTY_SIZE:
        await websocket.close(code=4008, reason="Комната заполнена (максимум 8 человек)")
        return

    await websocket.accept()
    room.participants[participant_id] = Participant(
        id=participant_id,
        nickname=nickname or "Игрок",
        is_host=is_host,
        ws=websocket,
    )
    await party_manager.broadcast(room, "room_state")

    try:
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")

            if mtype == "suggest_song":
                suggestion = SongSuggestion(
                    id=str(uuid.uuid4())[:8],
                    song_id=str(msg.get("song_id") or ""),
                    title=str(msg.get("title") or "Трек")[:80],
                    artist=str(msg.get("artist") or "Исполнитель")[:60],
                    source_type=str(msg.get("source_type") or "catalog_synth"),
                    youtube_id=msg.get("youtube_id"),
                    suggested_by=room.participants[participant_id].nickname,
                    created_at=datetime.now(timezone.utc).isoformat(),
                )
                room.suggestions.insert(0, suggestion)
                room.suggestions = room.suggestions[:20]
                await party_manager.broadcast(room, "room_state")

            elif mtype == "select_song" and is_host:
                song_payload = msg.get("song")
                if isinstance(song_payload, dict):
                    room.current_song = song_payload
                    room.phase = "ready_check"
                    room.playback = {"is_playing": False, "current_time": 0.0}
                    for p in room.participants.values():
                        p.score = 0.0
                        p.pitch_note = "—"
                        p.is_ready = False
                    suggestion_id = msg.get("suggestion_id")
                    if suggestion_id:
                        room.suggestions = [s for s in room.suggestions if s.id != suggestion_id]
                    await party_manager.broadcast(room, "room_state")

            elif mtype == "player_ready":
                p = room.participants.get(participant_id)
                if p:
                    p.is_ready = bool(msg.get("ready", True))
                    if room.phase == "ready_check" and room.participants and all(pl.is_ready for pl in room.participants.values()):
                        room.phase = "playing"
                        room.playback = {"is_playing": True, "current_time": 0.0}
                    await party_manager.broadcast(room, "room_state")

            elif mtype == "force_start" and is_host:
                room.phase = "playing"
                room.playback = {"is_playing": True, "current_time": 0.0}
                await party_manager.broadcast(room, "room_state")

            elif mtype == "back_to_lobby" and is_host:
                room.phase = "lobby"
                room.playback = {"is_playing": False, "current_time": 0.0}
                for p in room.participants.values():
                    p.is_ready = False
                await party_manager.broadcast(room, "room_state")

            elif mtype == "dismiss_suggestion" and is_host:
                sid = msg.get("suggestion_id")
                room.suggestions = [s for s in room.suggestions if s.id != sid]
                await party_manager.broadcast(room, "room_state")

            elif mtype == "playback_sync" and is_host:
                room.playback = {
                    "is_playing": bool(msg.get("is_playing", False)),
                    "current_time": float(msg.get("current_time", 0.0)),
                }
                await party_manager.broadcast(room, "playback_sync")

            elif mtype == "score_update":
                p = room.participants.get(participant_id)
                if p:
                    p.score = max(0.0, min(100.0, float(msg.get("score", 0.0))))
                    p.pitch_note = str(msg.get("pitch_note") or "—")[:10]
                    p.is_singing = bool(msg.get("is_singing", False))
                    await party_manager.broadcast(room, "scores_update")

    except WebSocketDisconnect:
        room.participants.pop(participant_id, None)
        await party_manager.broadcast(room, "room_state")
    except Exception:
        room.participants.pop(participant_id, None)
        await party_manager.broadcast(room, "room_state")


# ---------------- Auto Lyrics & Melody Alignment (LRCLIB) ----------------

def _parse_lrc_to_lyrics(lrc_text: str, duration: int) -> List[Dict[str, Any]]:
    import re
    raw_lines: List[tuple[float, str]] = []
    pattern = re.compile(r"\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)")
    for line in lrc_text.splitlines():
        m = pattern.match(line.strip())
        if not m:
            continue
        mins = int(m.group(1))
        secs = int(m.group(2))
        frac_str = m.group(3) or "0"
        frac = int(frac_str) / (10 ** len(frac_str))
        t = round(mins * 60 + secs + frac, 2)
        text = m.group(4).strip()
        if text:
            raw_lines.append((t, text))

    raw_lines.sort(key=lambda x: x[0])
    result: List[Dict[str, Any]] = []
    for i, (start_t, text) in enumerate(raw_lines):
        end_t = raw_lines[i + 1][0] if i + 1 < len(raw_lines) else float(max(start_t + 4.0, duration))
        end_t = round(max(start_t + 1.2, min(end_t, start_t + 10.0)), 2)
        words_raw = [w for w in text.split(" ") if w]
        words = []
        if words_raw:
            step = (end_t - start_t) / len(words_raw)
            for wi, w in enumerate(words_raw):
                words.append({
                    "word": w,
                    "start": round(start_t + wi * step, 2),
                    "end": round(start_t + (wi + 1) * step, 2),
                })
        result.append({"start": start_t, "end": end_t, "text": text, "words": words})
    return result


def _lyrics_to_guide_notes(lyrics: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    # Group words into natural phrase-level vocal guide bars (avoid artificial up/down zig-zag)
    phrase_pitches = [60, 62, 64, 62, 60, 64, 65, 64]
    melody: List[Dict[str, Any]] = []
    for line_idx, line in enumerate(lyrics):
        words = line.get("words") or []
        if not words:
            continue
        base_midi = phrase_pitches[line_idx % len(phrase_pitches)]
        # Keep each line cohesive with at most a gentle 1-2 semitone phrase cadence at the end
        for wi, w in enumerate(words):
            is_last = wi == len(words) - 1 and len(words) > 2
            midi = base_midi + (2 if wi == len(words) // 2 and len(words) > 4 else (-1 if is_last else 0))
            hz = round(440.0 * (2 ** ((midi - 69) / 12.0)), 2)
            melody.append({"start": w["start"], "end": w["end"], "midi": midi, "hz": hz})
    return melody


@app.get("/api/lyrics/auto")
def auto_fetch_lyrics(q: str, duration: int = 180) -> Dict[str, Any]:
    import urllib.parse
    import urllib.request

    clean_q = q.strip()
    if not clean_q:
        return {"found": False, "lyrics": [], "melody": []}

    url = f"https://lrclib.net/api/search?q={urllib.parse.quote(clean_q)}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "sloperKAraoke/1.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            items = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return {"found": False, "lyrics": [], "melody": []}

    if not isinstance(items, list) or not items:
        return {"found": False, "lyrics": [], "melody": []}

    # Prefer syncedLyrics
    best = next((it for it in items if it.get("syncedLyrics")), items[0])
    synced = best.get("syncedLyrics") or ""
    plain = best.get("plainLyrics") or ""

    if synced:
        lyrics = _parse_lrc_to_lyrics(synced, duration)
        melody = _lyrics_to_guide_notes(lyrics)
        return {
            "found": True,
            "synced": True,
            "title": best.get("trackName") or clean_q,
            "artist": best.get("artistName") or "",
            "lyrics": lyrics,
            "melody": melody,
        }

    if plain:
        lines = [l.strip() for l in plain.splitlines() if l.strip()]
        step = max(2.0, (duration - 4) / max(1, len(lines)))
        lyrics = []
        for idx, text in enumerate(lines):
            st = round(2.0 + idx * step, 2)
            en = round(st + step, 2)
            words_raw = [w for w in text.split(" ") if w]
            wstep = (en - st) / max(1, len(words_raw))
            words = [
                {"word": w, "start": round(st + wi * wstep, 2), "end": round(st + (wi + 1) * wstep, 2)}
                for wi, w in enumerate(words_raw)
            ]
            lyrics.append({"start": st, "end": en, "text": text, "words": words})
        melody = _lyrics_to_guide_notes(lyrics)
        return {
            "found": True,
            "synced": False,
            "title": best.get("trackName") or clean_q,
            "artist": best.get("artistName") or "",
            "lyrics": lyrics,
            "melody": melody,
        }

    return {"found": False, "lyrics": [], "melody": []}
