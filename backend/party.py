import secrets
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import WebSocket


MAX_PARTY_SIZE = 8


@dataclass
class Participant:
    id: str
    nickname: str
    is_host: bool
    score: float = 0.0
    pitch_note: str = "—"
    is_singing: bool = False
    is_ready: bool = False
    ws: Optional[WebSocket] = None


@dataclass
class SongSuggestion:
    id: str
    song_id: str
    title: str
    artist: str
    source_type: str  # 'catalog_synth' | 'youtube'
    youtube_id: Optional[str]
    suggested_by: str
    created_at: str


@dataclass
class PartyRoom:
    code: str
    host_secret: str
    host_id: str
    created_at: str
    participants: Dict[str, Participant] = field(default_factory=dict)
    suggestions: List[SongSuggestion] = field(default_factory=list)
    current_song: Optional[Dict[str, Any]] = None
    phase: str = "lobby"  # 'lobby' | 'ready_check' | 'playing'
    playback: Dict[str, Any] = field(default_factory=lambda: {"is_playing": False, "current_time": 0.0})

    def to_public_dict(self) -> Dict[str, Any]:
        sorted_players = sorted(
            self.participants.values(),
            key=lambda p: (-p.score, not p.is_host, p.nickname.lower()),
        )
        return {
            "code": self.code,
            "max_players": MAX_PARTY_SIZE,
            "host_id": self.host_id,
            "phase": self.phase,
            "current_song": self.current_song,
            "playback": self.playback,
            "participants": [
                {
                    "id": p.id,
                    "nickname": p.nickname,
                    "is_host": p.is_host,
                    "role": "Главный" if p.is_host else "Слопер",
                    "score": round(p.score, 1),
                    "pitch_note": p.pitch_note,
                    "is_singing": p.is_singing,
                    "is_ready": p.is_ready,
                }
                for p in sorted_players
            ],
            "suggestions": [
                {
                    "id": s.id,
                    "song_id": s.song_id,
                    "title": s.title,
                    "artist": s.artist,
                    "source_type": s.source_type,
                    "youtube_id": s.youtube_id,
                    "suggested_by": s.suggested_by,
                    "created_at": s.created_at,
                }
                for s in self.suggestions
            ],
        }


class PartyManager:
    def __init__(self) -> None:
        self.rooms: Dict[str, PartyRoom] = {}

    def create_room(self, host_name: str) -> Dict[str, str]:
        code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
        while code in self.rooms:
            code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))

        host_id = str(uuid.uuid4())[:8]
        host_secret = secrets.token_hex(12)
        now = datetime.now(timezone.utc).isoformat()
        room = PartyRoom(code=code, host_secret=host_secret, host_id=host_id, created_at=now)
        self.rooms[code] = room
        return {"room_code": code, "participant_id": host_id, "host_secret": host_secret, "host_name": host_name}

    def get_room(self, code: str) -> Optional[PartyRoom]:
        return self.rooms.get(code.upper().strip())

    async def broadcast(self, room: PartyRoom, event_type: str = "room_state") -> None:
        payload = {"type": event_type, "room": room.to_public_dict()}
        dead_ids: List[str] = []
        for pid, p in list(room.participants.items()):
            if p.ws is not None:
                try:
                    await p.ws.send_json(payload)
                except Exception:
                    dead_ids.append(pid)
        for pid in dead_ids:
            room.participants.pop(pid, None)


party_manager = PartyManager()
