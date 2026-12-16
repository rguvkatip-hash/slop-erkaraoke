"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Upload,
  Video,
  Music2,
  FileAudio,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Search,
  Play,
} from "lucide-react";
import { FluidTabs } from "@/components/ui/MotionPrimitives";
import { fetchSongs, uploadAudioSong } from "@/lib/api";
import { extractNotesFromAudioBuffer } from "@/lib/autoNotes";
import { LyricLine, MelodyNote, Song } from "@/lib/types";

type SourceMode = "file" | "youtube" | "catalog";

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.slice(1).split("/")[0] || null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) return u.pathname.split("/")[2] || null;
      if (u.pathname.startsWith("/embed/")) return u.pathname.split("/")[2] || null;
      return u.searchParams.get("v");
    }
  } catch {
    return null;
  }
  return null;
}

function parsePlainLyrics(raw: string, durationSec: number): LyricLine[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const step = Math.max(2, (durationSec - 2) / lines.length);
  return lines.map((text, idx) => ({
    start: Math.round((idx * step + 1) * 10) / 10,
    end: Math.round(((idx + 1) * step + 1) * 10) / 10,
    text,
  }));
}

export default function UploadPage() {
  const router = useRouter();
  const [mode, setMode] = useState<SourceMode>("file");

  // Variant A: Audio File
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [fileArtist, setFileArtist] = useState("");
  const [fileGenre, setFileGenre] = useState("Поп");
  const [fileDuration, setFileDuration] = useState<number>(0);
  const [extractedNotes, setExtractedNotes] = useState<MelodyNote[]>([]);
  const [lyricsText, setLyricsText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);

  // Variant B: YouTube
  const [ytUrl, setYtUrl] = useState("");
  const [ytChecking, setYtChecking] = useState(false);
  const [ytInfo, setYtInfo] = useState<{ id: string; title: string; author: string; thumbnail: string } | null>(null);
  const [ytError, setYtError] = useState<string | null>(null);

  // Variant C: Catalog Search
  const [catalogSongs, setCatalogSongs] = useState<Song[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");

  useEffect(() => {
    fetchSongs().then(setCatalogSongs).catch(() => setCatalogSongs([]));
  }, []);

  const handleFileSelect = async (selected: File | null) => {
    setFileError(null);
    if (!selected) return;
    const allowed = /\.(mp3|wav|m4a|aac|flac|ogg|webm)$/i;
    if (!allowed.test(selected.name)) {
      setFileError("Поддерживаются только форматы MP3, WAV, M4A, AAC, FLAC, OGG, WEBM.");
      return;
    }
    setFile(selected);
    if (!fileTitle) {
      setFileTitle(selected.name.replace(/\.[^.]+$/, ""));
    }
    // Decode audio duration cleanly with Web Audio API
    try {
      const buf = await selected.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buf);
      setFileDuration(Math.round(decoded.duration));
      setExtractedNotes(extractNotesFromAudioBuffer(decoded));
      await ctx.close();
    } catch {
      setFileDuration(180);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setUploadProgress(25);
    setFileError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", fileTitle.trim() || file.name);
      fd.append("artist", fileArtist.trim() || "Пользовательский трек");
      fd.append("genre", fileGenre);
      fd.append("duration", String(fileDuration || 180));
      const parsedLyrics = parsePlainLyrics(lyricsText, fileDuration || 180);
      fd.append("lyrics_json", JSON.stringify(parsedLyrics));
      fd.append("melody_json", JSON.stringify(extractedNotes));

      setUploadProgress(65);
      const res = await uploadAudioSong(fd);
      setUploadProgress(100);
      router.push(`/player/${res.song_id}`);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Не удалось загрузить файл");
    } finally {
      setUploading(false);
    }
  };

  const handleCheckYouTube = async () => {
    setYtError(null);
    setYtInfo(null);
    const id = extractYouTubeId(ytUrl);
    if (!id) {
      setYtError("Некорректная ссылка на YouTube. Вставьте URL вида https://www.youtube.com/watch?v=...");
      return;
    }
    setYtChecking(true);
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
      if (!res.ok) {
        setYtError("Видео недоступно для встраивания или не найдено.");
        return;
      }
      const data = await res.json();
      setYtInfo({
        id,
        title: data.title || "YouTube Video",
        author: data.author_name || "YouTube",
        thumbnail: data.thumbnail_url || "",
      });
    } catch {
      // Even if oEmbed fails due to network, allow embed check if ID is valid
      setYtInfo({
        id,
        title: `YouTube трек (${id})`,
        author: "YouTube IFrame Embed",
        thumbnail: "",
      });
    } finally {
      setYtChecking(false);
    }
  };

  const filteredCatalog = catalogSongs.filter((s) => {
    if (!catalogQuery.trim()) return true;
    const ql = catalogQuery.toLowerCase();
    return s.title.toLowerCase().includes(ql) || s.artist.toLowerCase().includes(ql) || s.genre.toLowerCase().includes(ql);
  });

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">Выбор источника</p>
        <h1 className="font-display text-3xl font-bold text-white mt-1">Загрузить песню или выбрать трек</h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Загрузите свой аудиофайл для полноценной обработки, подключите официальный YouTube Embed или выберите трек из каталога.
        </p>
      </div>

      <FluidTabs
        layoutId="upload-mode"
        active={mode}
        onChange={setMode}
        tabs={[
          { id: "file", label: "Загрузить аудиофайл", icon: <Upload className="h-4 w-4" /> },
          { id: "youtube", label: "Ссылка на YouTube", icon: <Video className="h-4 w-4" /> },
          { id: "catalog", label: "Из каталога", icon: <Music2 className="h-4 w-4" /> },
        ]}
      />

      {/* Вариант A: Загрузить аудиофайл */}
      {mode === "file" && (
        <form onSubmit={handleUploadSubmit} className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFileSelect(e.dataTransfer.files?.[0] || null);
            }}
            className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              dragOver ? "border-[#8B5CF6] bg-[#8B5CF6]/10" : "border-white/15 bg-[#11111B]/60 hover:border-white/30"
            }`}
          >
            <FileAudio className="h-10 w-10 text-[#38BDF8] mb-3" />
            <p className="font-display text-base font-semibold text-white">
              Перетащите аудиофайл сюда или выберите на устройстве
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Поддерживаемые форматы: MP3, WAV, M4A, AAC, FLAC (до 50 МБ)
            </p>
            <label className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors cursor-pointer">
              <Upload className="h-4 w-4" />
              <span>Выбрать файл</span>
              <input
                type="file"
                accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,.webm,audio/*"
                className="sr-only"
                onChange={(e) => void handleFileSelect(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          {fileError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{fileError}</span>
            </div>
          )}

          {file && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#11111B] p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/20 text-[#A855F7]">
                    <FileAudio className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{file.name}</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {(file.size / (1024 * 1024)).toFixed(2)} МБ · Длительность: ~{Math.floor(fileDuration / 60)}:
                      {(fileDuration % 60).toString().padStart(2, "0")} · Извлечено нот: {extractedNotes.length}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/5 cursor-pointer">
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Заменить</span>
                    <input
                      type="file"
                      accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,.webm,audio/*"
                      className="sr-only"
                      onChange={(e) => void handleFileSelect(e.target.files?.[0] || null)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      setFileDuration(0);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Удалить</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Название песни</label>
                  <input
                    type="text"
                    required
                    value={fileTitle}
                    onChange={(e) => setFileTitle(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Исполнитель</label>
                  <input
                    type="text"
                    value={fileArtist}
                    onChange={(e) => setFileArtist(e.target.value)}
                    placeholder="Исполнитель"
                    className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Жанр</label>
                  <select
                    value={fileGenre}
                    onChange={(e) => setFileGenre(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  >
                    <option value="Поп">Поп</option>
                    <option value="Рок">Рок</option>
                    <option value="Рэп">Рэп</option>
                    <option value="Хип-хоп">Хип-хоп</option>
                    <option value="Ретро">Ретро</option>
                    <option value="Электронная музыка">Электронная музыка</option>
                    <option value="Саундтреки">Саундтреки</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Текст песни (опционально, построчно — распределится по длительности трека)
                </label>
                <textarea
                  rows={4}
                  value={lyricsText}
                  onChange={(e) => setLyricsText(e.target.value)}
                  placeholder="Вставьте строки текста песни..."
                  className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white placeholder:text-[#A1A1AA]/60 focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              {uploading && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[#A1A1AA]">
                    <span>Загрузка в студию...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-[#8B5CF6] to-[#38BDF8] transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/25 hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{uploading ? "Загрузка..." : "Открыть в караоке-плеере"}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Вариант B: Ссылка на YouTube */}
      {mode === "youtube" && (
        <div className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-white">Вставь ссылку на YouTube</label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 rounded-xl border border-white/10 bg-[#11111B] px-4 py-3 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCheckYouTube}
                disabled={ytChecking}
                className="rounded-xl bg-[#8B5CF6] px-6 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors cursor-pointer shrink-0"
              >
                {ytChecking ? "Проверка..." : "Проверить ссылку"}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-200 leading-relaxed">
            <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">Честный статус AI-оценки для YouTube Embed</p>
              <p className="mt-1">
                Официальный YouTube IFrame Player API не предоставляет приложению прямой доступ к аудиопотоку для извлечения эталонной мелодии. Вы сможете петь с микрофоном, видеть визуализацию голоса и оценивать устойчивость/динамику/ритм, но объективная оценка попадания в ноты (Pitch Accuracy) для YouTube-видео недоступна.
              </p>
            </div>
          </div>

          {ytError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {ytError}
            </div>
          )}

          {ytInfo && (
            <div className="rounded-2xl border border-white/10 bg-[#11111B] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs text-[#22C55E]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Видео готово к воспроизведению через YouTube IFrame API</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white">{ytInfo.title}</h3>
                <p className="text-sm text-[#A1A1AA]">{ytInfo.author}</p>
              </div>
              <Link
                href={`/player/yt-${ytInfo.id}?title=${encodeURIComponent(ytInfo.title)}&artist=${encodeURIComponent(ytInfo.author)}`}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-5 py-2.5 text-sm font-semibold text-white shrink-0"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Запустить в плеере</span>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Вариант C: Из каталога */}
      {mode === "catalog" && (
        <div className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 space-y-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Поиск по названию, исполнителю или жанру..."
              className="w-full rounded-xl border border-white/10 bg-[#11111B] pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>

          <div className="divide-y divide-white/5">
            {filteredCatalog.map((song) => (
              <div key={song.id} className="flex items-center justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-semibold text-white">{song.title}</p>
                  <p className="truncate text-xs text-[#A1A1AA]">
                    {song.artist} · {song.genre}
                  </p>
                </div>
                <Link
                  href={`/player/${song.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6]/20 px-3.5 py-2 text-xs font-semibold text-[#A855F7] hover:bg-[#8B5CF6] hover:text-white transition-colors shrink-0"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Выбрать</span>
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
