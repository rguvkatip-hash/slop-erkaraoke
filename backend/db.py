import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "ai_karaoke.db"
SCHEMA_PATH = BASE_DIR / "schema.sql"
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    conn = get_conn()
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        conn.executescript(f.read())
    seed_achievements(conn)
    seed_demo_songs(conn)
    conn.commit()
    conn.close()


def seed_achievements(conn: sqlite3.Connection) -> None:
    achievements = [
        ("ach_first", "first_performance", "Первое исполнение", "Завершите свою первую песню в AI Karaoke", "Mic"),
        ("ach_50", "score_50", "Первые 50 баллов", "Наберите не менее 50 баллов за исполнение", "Sparkles"),
        ("ach_80", "score_80", "Первые 80 баллов", "Покажите уверенный вокал на 80+ баллов", "Award"),
        ("ach_90", "score_90", "Первые 90 баллов", "Мастерское исполнение: 90+ баллов", "Crown"),
        ("ach_10", "songs_10", "10 исполненных песен", "Спойте 10 песен в студии AI Karaoke", "Music"),
        ("ach_50_songs", "songs_50", "50 исполненных песен", "Настоящий резидент караоке-сцены", "Flame"),
        ("ach_pb", "personal_best", "Личный рекорд", "Обновите свой лучший результат", "Trophy"),
    ]
    for row in achievements:
        conn.execute(
            "INSERT OR IGNORE INTO achievements (id, code, title, description, icon) VALUES (?, ?, ?, ?, ?)",
            row,
        )


def _build_melody(notes: list[tuple[float, float, int]]) -> str:
    melody = []
    for start, end, midi in notes:
        hz = round(440.0 * (2 ** ((midi - 69) / 12.0)), 2)
        melody.append({"start": start, "end": end, "midi": midi, "hz": hz})
    return json.dumps(melody)


def seed_demo_songs(conn: sqlite3.Connection) -> None:
    existing = conn.execute("SELECT COUNT(*) FROM songs").fetchone()[0]
    if existing > 0:
        return

    now = datetime.now(timezone.utc).isoformat()
    songs = [
        {
            "id": "demo-neon-pulse",
            "title": "Неоновый пульс (Demo Synth)",
            "artist": "AI Karaoke Studio",
            "cover_url": "linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)",
            "duration": 42,
            "genre": "Электронная музыка",
            "language": "ru",
            "source_type": "catalog_synth",
            "has_word_sync": 1,
            "is_demo": 1,
            "plays_count": 1240,
            "lyrics": [
                {
                    "start": 2.0, "end": 8.0,
                    "text": "Включаем свет в полночной тишине",
                    "words": [
                        {"word": "Включаем", "start": 2.0, "end": 3.2},
                        {"word": "свет", "start": 3.2, "end": 4.2},
                        {"word": "в", "start": 4.2, "end": 4.6},
                        {"word": "полночной", "start": 4.6, "end": 6.2},
                        {"word": "тишине", "start": 6.2, "end": 8.0},
                    ],
                },
                {
                    "start": 8.5, "end": 14.5,
                    "text": "Лови волну и пой на высоте",
                    "words": [
                        {"word": "Лови", "start": 8.5, "end": 9.8},
                        {"word": "волну", "start": 9.8, "end": 11.0},
                        {"word": "и", "start": 11.0, "end": 11.5},
                        {"word": "пой", "start": 11.5, "end": 12.5},
                        {"word": "на", "start": 12.5, "end": 13.1},
                        {"word": "высоте", "start": 13.1, "end": 14.5},
                    ],
                },
                {
                    "start": 15.0, "end": 22.0,
                    "text": "Пусть голос держит чистый ровный тон",
                    "words": [
                        {"word": "Пусть", "start": 15.0, "end": 16.0},
                        {"word": "голос", "start": 16.0, "end": 17.5},
                        {"word": "держит", "start": 17.5, "end": 19.0},
                        {"word": "чистый", "start": 19.0, "end": 20.5},
                        {"word": "ровный", "start": 20.5, "end": 21.2},
                        {"word": "тон", "start": 21.2, "end": 22.0},
                    ],
                },
                {
                    "start": 22.5, "end": 30.0,
                    "text": "Мы зажигаем город в унисон",
                    "words": [
                        {"word": "Мы", "start": 22.5, "end": 23.5},
                        {"word": "зажигаем", "start": 23.5, "end": 25.8},
                        {"word": "город", "start": 25.8, "end": 27.5},
                        {"word": "в", "start": 27.5, "end": 28.0},
                        {"word": "унисон", "start": 28.0, "end": 30.0},
                    ],
                },
                {
                    "start": 31.0, "end": 40.0,
                    "text": "Финальный вдох — и нота вверх летит",
                    "words": [
                        {"word": "Финальный", "start": 31.0, "end": 33.0},
                        {"word": "вдох", "start": 33.0, "end": 34.5},
                        {"word": "—", "start": 34.5, "end": 35.0},
                        {"word": "и", "start": 35.0, "end": 35.5},
                        {"word": "нота", "start": 35.5, "end": 37.0},
                        {"word": "вверх", "start": 37.0, "end": 38.2},
                        {"word": "летит", "start": 38.2, "end": 40.0},
                    ],
                },
            ],
            "melody": _build_melody([
                (2.0, 5.0, 60), (5.0, 8.0, 64),
                (8.5, 11.5, 67), (11.5, 14.5, 65),
                (15.0, 18.5, 64), (18.5, 22.0, 62),
                (22.5, 26.0, 60), (26.0, 30.0, 67),
                (31.0, 35.5, 69), (35.5, 40.0, 72),
            ]),
        },
        {
            "id": "demo-midnight-echo",
            "title": "Midnight Echo (Demo Synth)",
            "artist": "Luna & Synth",
            "cover_url": "linear-gradient(135deg, #38BDF8 0%, #8B5CF6 100%)",
            "duration": 38,
            "genre": "Поп",
            "language": "en",
            "source_type": "catalog_synth",
            "has_word_sync": 1,
            "is_demo": 1,
            "plays_count": 980,
            "lyrics": [
                {
                    "start": 2.0, "end": 8.0,
                    "text": "Shadows fade beneath the silver moon",
                    "words": [
                        {"word": "Shadows", "start": 2.0, "end": 3.2},
                        {"word": "fade", "start": 3.2, "end": 4.2},
                        {"word": "beneath", "start": 4.2, "end": 5.4},
                        {"word": "the", "start": 5.4, "end": 6.0},
                        {"word": "silver", "start": 6.0, "end": 7.0},
                        {"word": "moon", "start": 7.0, "end": 8.0},
                    ],
                },
                {
                    "start": 8.5, "end": 15.0,
                    "text": "Every heartbeat finds a steady tune",
                    "words": [
                        {"word": "Every", "start": 8.5, "end": 9.8},
                        {"word": "heartbeat", "start": 9.8, "end": 11.4},
                        {"word": "finds", "start": 11.4, "end": 12.4},
                        {"word": "a", "start": 12.4, "end": 12.9},
                        {"word": "steady", "start": 12.9, "end": 14.0},
                        {"word": "tune", "start": 14.0, "end": 15.0},
                    ],
                },
                {
                    "start": 16.0, "end": 24.0,
                    "text": "Hold the note until the morning light",
                    "words": [
                        {"word": "Hold", "start": 16.0, "end": 17.5},
                        {"word": "the", "start": 17.5, "end": 18.2},
                        {"word": "note", "start": 18.2, "end": 19.8},
                        {"word": "until", "start": 19.8, "end": 21.2},
                        {"word": "the", "start": 21.2, "end": 21.8},
                        {"word": "morning", "start": 21.8, "end": 23.0},
                        {"word": "light", "start": 23.0, "end": 24.0},
                    ],
                },
                {
                    "start": 25.0, "end": 35.0,
                    "text": "Singing clear into the quiet night",
                    "words": [
                        {"word": "Singing", "start": 25.0, "end": 27.0},
                        {"word": "clear", "start": 27.0, "end": 29.0},
                        {"word": "into", "start": 29.0, "end": 30.8},
                        {"word": "the", "start": 30.8, "end": 31.6},
                        {"word": "quiet", "start": 31.6, "end": 33.4},
                        {"word": "night", "start": 33.4, "end": 35.0},
                    ],
                },
            ],
            "melody": _build_melody([
                (2.0, 5.0, 62), (5.0, 8.0, 66),
                (8.5, 11.5, 69), (11.5, 15.0, 67),
                (16.0, 20.0, 66), (20.0, 24.0, 64),
                (25.0, 30.0, 62), (30.0, 35.0, 69),
            ]),
        },
        {
            "id": "demo-rock-anthem",
            "title": "Стальной рассвет (Demo Synth)",
            "artist": "Vektor Band",
            "cover_url": "linear-gradient(135deg, #EC4899 0%, #F59E0B 100%)",
            "duration": 36,
            "genre": "Рок",
            "language": "ru",
            "source_type": "catalog_synth",
            "has_word_sync": 0,
            "is_demo": 1,
            "plays_count": 760,
            "lyrics": [
                {"start": 2.0, "end": 9.0, "text": "Ветер бьёт в стекло и зовёт вперёд"},
                {"start": 9.5, "end": 17.0, "text": "Старый ритм гитар набирает ход"},
                {"start": 17.5, "end": 25.0, "text": "Не сбавляй темп, держи аккорд"},
                {"start": 25.5, "end": 34.0, "text": "Сегодня сцена — твой личный рекорд"},
            ],
            "melody": _build_melody([
                (2.0, 5.5, 57), (5.5, 9.0, 60),
                (9.5, 13.0, 64), (13.0, 17.0, 62),
                (17.5, 21.0, 60), (21.0, 25.0, 64),
                (25.5, 29.5, 67), (29.5, 34.0, 69),
            ]),
        },
        {
            "id": "demo-retro-vinyl",
            "title": "Ретро-кассета 89 (Demo Synth)",
            "artist": "Kassetny Dvor",
            "cover_url": "linear-gradient(135deg, #6366F1 0%, #22C55E 100%)",
            "duration": 34,
            "genre": "Ретро",
            "language": "ru",
            "source_type": "catalog_synth",
            "has_word_sync": 0,
            "is_demo": 1,
            "plays_count": 615,
            "lyrics": [
                {"start": 2.0, "end": 9.0, "text": "Тёплый треск винила в старом дворе"},
                {"start": 9.5, "end": 17.0, "text": "Отраженье неба в утренней росе"},
                {"start": 17.5, "end": 25.0, "text": "Мелодия детства звучит в тишине"},
                {"start": 25.5, "end": 32.0, "text": "И кружится танец на тёплой волне"},
            ],
            "melody": _build_melody([
                (2.0, 5.5, 60), (5.5, 9.0, 62),
                (9.5, 13.0, 64), (13.0, 17.0, 65),
                (17.5, 21.0, 64), (21.0, 25.0, 62),
                (25.5, 32.0, 60),
            ]),
        },
        {
            "id": "demo-hiphop-flow",
            "title": "Городской бит (Demo Synth)",
            "artist": "MC Pulse",
            "cover_url": "linear-gradient(135deg, #10B981 0%, #38BDF8 100%)",
            "duration": 32,
            "genre": "Хип-хоп",
            "language": "ru",
            "source_type": "catalog_synth",
            "has_word_sync": 0,
            "is_demo": 1,
            "plays_count": 530,
            "lyrics": [
                {"start": 2.0, "end": 8.5, "text": "Чёткий бит качает, попадай в такт"},
                {"start": 9.0, "end": 15.5, "text": "Каждая строка — это точный факт"},
                {"start": 16.0, "end": 22.5, "text": "Держи дыхание, не теряй грув"},
                {"start": 23.0, "end": 30.0, "text": "Твой микрофон сегодня на все сто крут"},
            ],
            "melody": _build_melody([
                (2.0, 8.5, 55), (9.0, 15.5, 57),
                (16.0, 22.5, 55), (23.0, 30.0, 59),
            ]),
        },
        {
            "id": "demo-ost-horizon",
            "title": "Cinema Horizon (Demo Synth)",
            "artist": "Orchestra AI",
            "cover_url": "linear-gradient(135deg, #A855F7 0%, #3B82F6 100%)",
            "duration": 36,
            "genre": "Саундтреки",
            "language": "en",
            "source_type": "catalog_synth",
            "has_word_sync": 0,
            "is_demo": 1,
            "plays_count": 490,
            "lyrics": [
                {"start": 2.0, "end": 10.0, "text": "Rise above the clouds and see the golden sky"},
                {"start": 10.5, "end": 18.5, "text": "Every distant star is waiting up so high"},
                {"start": 19.0, "end": 27.0, "text": "Let the melody carry your voice tonight"},
                {"start": 27.5, "end": 35.0, "text": "Into the horizon shining pure and bright"},
            ],
            "melody": _build_melody([
                (2.0, 6.0, 60), (6.0, 10.0, 67),
                (10.5, 14.5, 65), (14.5, 18.5, 64),
                (19.0, 23.0, 62), (23.0, 27.0, 64),
                (27.5, 35.0, 67),
            ]),
        },
    ]

    for s in songs:
        conn.execute(
            """
            INSERT INTO songs (
                id, title, artist, cover_url, duration, genre, language,
                source_type, reference_audio, lyrics_reference, reference_melody,
                has_word_sync, is_demo, plays_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                s["id"], s["title"], s["artist"], s["cover_url"], s["duration"],
                s["genre"], s["language"], s["source_type"], None,
                json.dumps(s["lyrics"], ensure_ascii=False),
                s["melody"], s["has_word_sync"], s["is_demo"], s["plays_count"], now,
            ),
        )
