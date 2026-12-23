import { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import {
  ArrowDown,
  Download,
  Layers,
  Loader2,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import AcousticSculpture3D from './AcousticSculpture3D';

const API_BASE = 'http://127.0.0.1:8000';

interface GPUStats {
  cuda_available: boolean;
  device?: string;
  vram_total_gb?: number;
  vram_used_gb?: number;
  vram_free_gb?: number;
  gpu_util_pct?: number;
  active_model?: string | null;
}

interface Track {
  id: string;
  title: string;
  audio_url: string;
  caption?: string;
  lyrics?: string;
  duration_sec?: number;
  seed?: number;
  created_at?: string;
}

type StemName = 'vocals' | 'drums' | 'bass' | 'other';

const STYLE_PRESETS = [
  {
    name: 'INDIE ACOUSTIC',
    caption:
      'indie acoustic pop, warm intimate male vocals, fingerpicked acoustic guitar, soft felt piano, subtle room reverb, natural organic recording, no autotune',
    bpm: 92,
    keyscale: 'A minor',
    timesignature: '4/4',
    lang: 'hi',
  },
  {
    name: 'UNPLUGGED',
    caption:
      'bollywood unplugged ballad, expressive emotional male vocals, acoustic strumming guitar, warm cello pad, gentle cajon rhythm, studio mic intimacy',
    bpm: 84,
    keyscale: 'G major',
    timesignature: '4/4',
    lang: 'hi',
  },
  {
    name: 'URDU GHAZAL',
    caption:
      'lofi urdu ghazal, soulful breathy vocals, soft electric piano rhodes, muted acoustic guitar, vinyl warmth, relaxed downtempo beat, late night vibe',
    bpm: 76,
    keyscale: 'D minor',
    timesignature: '4/4',
    lang: 'hi',
  },
  {
    name: 'SUFI ROCK',
    caption:
      'sufi indie rock, passionate soaring vocals, driving acoustic guitar, electric guitar swells, tabla and live drum kit, anthemic chorus',
    bpm: 108,
    keyscale: 'E minor',
    timesignature: '6/8',
    lang: 'hi',
  },
  {
    name: 'FULL BAND INST',
    caption:
      'lush full live band instrumental, driving acoustic drums, warm deep bassline, layered acoustic and electric guitars, cinematic strings, studio master mix',
    bpm: 96,
    keyscale: 'D minor',
    timesignature: '4/4',
    lang: 'hi',
  },
];

const SECTION_TAGS = ['[Intro]', '[Verse 1]', '[Pre-Chorus]', '[Chorus]', '[Verse 2]', '[Bridge]', '[Outro]'];

const CHAPTERS = [
  { id: 'overlook', num: '00', label: 'OVERLOOK' },
  { id: 'compose', num: '01', label: 'COMPOSE' },
  { id: 'stems', num: '02', label: 'STEMS & MASTER' },
  { id: 'vault', num: '03', label: 'VAULT' },
];

/** Igloo-style Glitch / Scramble Decode Text */
function ScrambleText({ text, className = '' }: { text: string; className?: string }) {
  const [display, setDisplay] = useState(text);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789//_#';

  const trigger = () => {
    let iter = 0;
    const interval = setInterval(() => {
      setDisplay(
        text
          .split('')
          .map((ch, idx) => {
            if (ch === ' ') return ' ';
            if (idx < iter) return text[idx];
            return chars[Math.floor(Math.random() * chars.length)];
          })
          .join('')
      );
      iter += 0.6;
      if (iter >= text.length) {
        setDisplay(text);
        clearInterval(interval);
      }
    }, 24);
  };

  useEffect(() => {
    trigger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <span onMouseEnter={trigger} className={className}>
      {display}
    </span>
  );
}

export default function App() {
  const [gpu, setGpu] = useState<GPUStats | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);

  // Songwriting & Engine State
  const [title, setTitle] = useState('Midnight Acoustic Sketch');
  const [caption, setCaption] = useState(STYLE_PRESETS[0].caption);
  const [lyrics, setLyrics] = useState(
    `[Verse 1]\nRaat ke saaye mein khoya hua dil\nKhamoshiyon mein bhi tera hi zikr\n\n[Chorus]\nTu paas nahi par ehsaas tera hai\nHar sur mein basa ek khwaab mera hai`
  );
  const [duration, setDuration] = useState(40);
  const [bpm, setBpm] = useState(92);
  const [keyscale, setKeyscale] = useState('A minor');
  const [timesignature, setTimesignature] = useState('4/4');
  const [vocalLanguage, setVocalLanguage] = useState('hi');
  const [instrumental, setInstrumental] = useState(false);
  const [thinking, setThinking] = useState(true);
  const [qualityMode, setQualityMode] = useState<'turbo' | 'sft'>('sft');
  const [guidanceScale, setGuidanceScale] = useState(4.5);
  const [seed, setSeed] = useState(-1);

  // Reference Audio
  const [refFile, setRefFile] = useState<{ path: string; name: string; url: string } | null>(null);
  const [coverStrength, setCoverStrength] = useState(0.6);
  const [isUploadingRef, setIsUploadingRef] = useState(false);

  // Tracks & Playback
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [monitorUrl, setMonitorUrl] = useState<string | null>(null);
  const [monitorLabel, setMonitorLabel] = useState<string>('RAW MIX');
  const [isPlaying, setIsPlaying] = useState(false);

  // Phase 5: Stems & Mastering
  const [stemsByTrack, setStemsByTrack] = useState<Record<string, Record<StemName, string>>>({});
  const [masterByTrack, setMasterByTrack] = useState<Record<string, string>>({});
  const [isSeparating, setIsSeparating] = useState(false);
  const [isMastering, setIsMastering] = useState(false);
  const [stemGains, setStemGains] = useState<Record<StemName, number>>({
    vocals: 0,
    drums: 0,
    bass: 0,
    other: 0,
  });
  const [mutedStems, setMutedStems] = useState<Record<StemName, boolean>>({
    vocals: false,
    drums: false,
    bass: false,
    other: false,
  });
  const [vocalPolish, setVocalPolish] = useState(true);
  const [masterPolish, setMasterPolish] = useState(true);

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const lyricsRef = useRef<HTMLTextAreaElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const scrollProgressRef = useRef<number>(0);

  // Track vertical scroll for 3D camera descent
  useEffect(() => {
    const onScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      scrollProgressRef.current = progress;
      const idx = Math.min(3, Math.round(progress * 3));
      setActiveChapter(idx);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/health`);
        if (res.ok) {
          const data = await res.json();
          setGpu(data.gpu);
          setEngineReady(Boolean(data.engine_ready));
        }
      } catch {
        setGpu(null);
      }
    };
    fetchHealth();
    const id = setInterval(fetchHealth, 4000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/tracks`)
      .then((r) => r.json())
      .then((data) => {
        if (data.tracks?.length) {
          setTracks(data.tracks);
          setActiveTrack(data.tracks[0]);
          setMonitorUrl(data.tracks[0].audio_url);
          setMonitorLabel('RAW MIX');
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!waveformRef.current || !monitorUrl) return;
    wsRef.current?.destroy();

    const mediaEl = document.createElement('audio');
    mediaEl.crossOrigin = 'anonymous';
    mediaEl.src = monitorUrl;

    const ws = WaveSurfer.create({
      container: waveformRef.current,
      media: mediaEl,
      waveColor: 'rgba(56, 62, 78, 0.28)',
      progressColor: '#262b38',
      cursorColor: '#ff4d00',
      barWidth: 2,
      barGap: 2,
      barRadius: 1,
      height: 40,
    });

    const connectAnalyser = () => {
      try {
        if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
        if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
        const analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        const source = audioCtxRef.current.createMediaElementSource(mediaEl);
        source.connect(analyser);
        analyser.connect(audioCtxRef.current.destination);
        analyserRef.current = analyser;
      } catch {
        analyserRef.current = null;
      }
    };

    ws.on('play', () => {
      if (!analyserRef.current) connectAnalyser();
      else if (audioCtxRef.current?.state === 'suspended') audioCtxRef.current.resume();
      setIsPlaying(true);
    });
    ws.on('pause', () => setIsPlaying(false));
    ws.on('finish', () => setIsPlaying(false));

    wsRef.current = ws;
    return () => {
      analyserRef.current = null;
      ws.destroy();
    };
  }, [monitorUrl]);

  const scrollToChapter = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const selectTrack = (t: Track) => {
    setActiveTrack(t);
    setMonitorUrl(t.audio_url);
    setMonitorLabel('RAW MIX');
  };

  const applyPreset = (preset: (typeof STYLE_PRESETS)[number]) => {
    setCaption(preset.caption);
    setBpm(preset.bpm);
    setKeyscale(preset.keyscale);
    setTimesignature(preset.timesignature);
    setVocalLanguage(preset.lang);
    if (preset.name === 'FULL BAND INST') setInstrumental(true);
  };

  const insertSectionTag = (tag: string) => {
    const el = lyricsRef.current;
    if (!el) {
      setLyrics((prev) => `${prev}\n\n${tag}\n`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setLyrics(lyrics.slice(0, start) + `${tag}\n` + lyrics.slice(end));
  };

  const handleReferenceUpload = async (file: File) => {
    setError(null);
    setIsUploadingRef(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE}/api/upload-reference`, { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Upload failed');
      setRefFile({ path: data.reference_path, name: data.filename, url: data.audio_url });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reference upload failed');
    } finally {
      setIsUploadingRef(false);
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setIsGenerating(true);
    try {
      const res = await fetch(`${API_BASE}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          caption,
          lyrics,
          duration,
          bpm,
          keyscale,
          timesignature,
          vocal_language: vocalLanguage,
          instrumental,
          thinking,
          seed,
          guidance_scale: guidanceScale,
          reference_audio: refFile?.path ?? null,
          audio_cover_strength: coverStrength,
          quality_mode: qualityMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Generation failed');
      if (data.tracks?.length) {
        const newest: Track = data.tracks[0];
        setTracks((prev) => [newest, ...prev]);
        selectTrack(newest);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSeparateStems = async () => {
    if (!activeTrack) return;
    setError(null);
    setIsSeparating(true);
    try {
      const res = await fetch(`${API_BASE}/api/tracks/${activeTrack.id}/separate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Stem separation failed');
      setStemsByTrack((prev) => ({ ...prev, [activeTrack.id]: data.stems }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Stem separation failed');
    } finally {
      setIsSeparating(false);
    }
  };

  const handleRenderMaster = async () => {
    if (!activeTrack) return;
    setError(null);
    setIsMastering(true);
    try {
      const res = await fetch(`${API_BASE}/api/tracks/${activeTrack.id}/master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vocals_db: mutedStems.vocals ? -60 : stemGains.vocals,
          drums_db: mutedStems.drums ? -60 : stemGains.drums,
          bass_db: mutedStems.bass ? -60 : stemGains.bass,
          other_db: mutedStems.other ? -60 : stemGains.other,
          vocal_polish: vocalPolish,
          master_polish: masterPolish,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Mastering failed');
      const bustedUrl = `${data.mastered_url}?t=${Date.now()}`;
      setMasterByTrack((prev) => ({ ...prev, [activeTrack.id]: bustedUrl }));
      setMonitorUrl(bustedUrl);
      setMonitorLabel('STUDIO MASTER');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Mastering failed');
    } finally {
      setIsMastering(false);
    }
  };

  const activeStems = activeTrack ? stemsByTrack[activeTrack.id] : undefined;
  const activeMaster = activeTrack ? masterByTrack[activeTrack.id] : undefined;
  const isBusy = isGenerating || isSeparating || isMastering;

  return (
    <div className="relative min-h-screen text-[#262b38]">
      {/* FIXED 4-CHAMBER SCROLL-DRIVEN 3D WORLD */}
      <AcousticSculpture3D
        analyserRef={analyserRef}
        scrollProgressRef={scrollProgressRef}
        isPlaying={isPlaying}
        isBusy={isBusy}
        stemLevels={{
          vocals: mutedStems.vocals ? -24 : stemGains.vocals,
          drums: mutedStems.drums ? -24 : stemGains.drums,
          bass: mutedStems.bass ? -24 : stemGains.bass,
          other: mutedStems.other ? -24 : stemGains.other,
        }}
      />

      {/* FIXED TOP HUD */}
      <header className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-6 py-4 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-3">
          <span className="h-2.5 w-2.5 bg-[#ff4d00] inline-block" />
          <span className="text-sm font-bold tracking-[0.22em] uppercase">
            <ScrambleText text="SWARAFORGE" />
          </span>
          <span className="hidden sm:inline-block font-mono text-[10px] tracking-[0.16em] text-[#383e4e]/60 border-l border-[#383e4e]/25 pl-3">
            LOCAL_ACOUSTIC_LAB // V1.5
          </span>
        </div>

        <div className="pointer-events-auto igloo-panel px-3.5 py-1.5 flex items-center gap-2.5 font-mono text-[10px] tracking-wider">
          <span className={`h-1.5 w-1.5 rounded-full ${gpu?.cuda_available ? 'bg-[#ff4d00]' : 'bg-red-600'}`} />
          {gpu?.cuda_available ? (
            <span>
              RTX 4060 · {gpu.vram_used_gb}/{gpu.vram_total_gb}G · {engineReady ? 'LIVE' : 'IDLE'}
            </span>
          ) : (
            <span className="text-red-700">BACKEND OFFLINE</span>
          )}
        </div>
      </header>

      {/* RIGHT-SIDE VERTICAL SCROLL WAYPOINT RAIL (Igloo-style navigation) */}
      <nav className="fixed right-6 top-1/2 -translate-y-1/2 z-30 hidden lg:flex flex-col items-end gap-3">
        {CHAPTERS.map((ch, idx) => (
          <button
            key={ch.id}
            onClick={() => scrollToChapter(ch.id)}
            className="group flex items-center gap-3 cursor-pointer"
          >
            <span
              className={`font-mono text-[10px] tracking-[0.16em] transition-all ${
                activeChapter === idx
                  ? 'text-[#262b38] font-semibold opacity-100'
                  : 'text-[#383e4e]/50 opacity-60 group-hover:opacity-100'
              }`}
            >
              {ch.num} // {ch.label}
            </span>
            <span
              className={`h-[2px] transition-all duration-300 ${
                activeChapter === idx ? 'w-7 bg-[#ff4d00]' : 'w-3 bg-[#383e4e]/35 group-hover:w-5'
              }`}
            />
          </button>
        ))}
      </nav>

      {/* ===================================================================== */}
      {/* SCROLLABLE 4-CHAPTER NARRATIVE (Drives the 3D Camera Descent)         */}
      {/* ===================================================================== */}
      <main className="relative z-10">
        {/* CHAPTER 00: OVERLOOK HERO */}
        <section
          id="overlook"
          className="min-h-screen flex flex-col justify-between px-6 sm:px-14 pt-28 pb-28 pointer-events-none"
        >
          <div className="max-w-xl space-y-4">
            <div className="font-mono text-[11px] tracking-[0.2em] text-[#383e4e]/75">
              CHAPTER 00 // ACOUSTIC SYNTHESIS ENVIRONMENT
            </div>
            <h2 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.02] text-[#262b38]">
              <ScrambleText text="SCULPT SOUND" />
              <br />
              <span className="text-[#383e4e]/60">IN REAL TIME.</span>
            </h2>
            <p className="text-sm text-[#383e4e]/80 max-w-md leading-relaxed">
              Local neural music workstation powered by ACE-Step 1.5, Demucs stem isolation, and Pedalboard studio mastering—running natively on your RTX 4060.
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-4">
            <button
              onClick={() => scrollToChapter('compose')}
              className="px-5 py-3 bg-[#262b38] hover:bg-[#ff4d00] text-white font-mono text-[11px] tracking-[0.18em] uppercase transition flex items-center gap-2.5 cursor-pointer"
            >
              DESCEND TO STUDIO <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[10px] tracking-[0.16em] text-[#383e4e]/65">
              SCROLL TO EXPLORE 3D CHAMBERS
            </span>
          </div>
        </section>

        {/* CHAPTER 01: COMPOSE CHAMBER (Levitating Vinyl + Strings in 3D) */}
        <section
          id="compose"
          className="min-h-screen flex items-center px-6 sm:px-14 py-24"
        >
          <div className="igloo-panel hud-crosshair w-full max-w-[520px] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#383e4e]/15 pb-3">
              <div>
                <div className="font-mono text-[10px] tracking-[0.18em] text-[#ff4d00]">
                  CHAPTER 01 // VINYL & STRINGS CHAMBER
                </div>
                <h3 className="text-lg font-bold tracking-tight">
                  <ScrambleText text="COMPOSE & SYNTHESIZE" />
                </h3>
              </div>
              <span className="font-mono text-[10px] text-[#383e4e]/60">ACE-STEP 1.5</span>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap gap-1.5">
              {STYLE_PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => applyPreset(p)}
                  className="px-2.5 py-1 font-mono text-[10px] tracking-wider border border-[#383e4e]/20 bg-white/35 hover:bg-[#262b38] hover:text-white transition cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-5 gap-2.5">
              <div className="col-span-3">
                <label className="block font-mono text-[10px] text-[#383e4e]/65 mb-1">TITLE</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="igloo-input w-full px-3 py-1.5 text-xs font-medium"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-mono text-[10px] text-[#383e4e]/65 mb-1">LANGUAGE</label>
                <select
                  value={vocalLanguage}
                  onChange={(e) => setVocalLanguage(e.target.value)}
                  className="igloo-input w-full px-2.5 py-1.5 text-xs font-mono"
                >
                  <option value="hi">HI / URDU</option>
                  <option value="en">ENGLISH</option>
                  <option value="unknown">AUTO</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[10px] text-[#383e4e]/65 mb-1">ARRANGEMENT_SPEC</label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="igloo-input w-full px-3 py-2 text-xs leading-relaxed"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-mono text-[10px] text-[#383e4e]/65">LYRIC_SCORE</label>
                <label className="flex items-center gap-1.5 font-mono text-[10px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={instrumental}
                    onChange={(e) => setInstrumental(e.target.checked)}
                    className="accent-[#ff4d00]"
                  />
                  INSTRUMENTAL ONLY
                </label>
              </div>

              <div className="flex flex-wrap gap-1 mb-1.5">
                {SECTION_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    disabled={instrumental}
                    onClick={() => insertSectionTag(tag)}
                    className="px-1.5 py-0.5 font-mono text-[10px] border border-[#383e4e]/15 bg-white/30 hover:bg-[#262b38] hover:text-white disabled:opacity-30 transition cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <textarea
                ref={lyricsRef}
                rows={4}
                disabled={instrumental}
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                className="igloo-input w-full px-3 py-2 text-xs font-mono disabled:opacity-35"
              />
            </div>

            {/* Reference Audio */}
            <div className="border border-dashed border-[#383e4e]/25 bg-white/25 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] flex items-center gap-1.5">
                  <Upload className="w-3 h-3 text-[#ff4d00]" /> AUDIO_SEED (OPTIONAL)
                </span>
                {refFile && (
                  <button
                    onClick={() => setRefFile(null)}
                    className="font-mono text-[10px] text-red-700 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> CLEAR
                  </button>
                )}
              </div>
              {!refFile ? (
                <label className="block text-center py-1 font-mono text-[10px] text-[#383e4e]/60 hover:text-[#262b38] cursor-pointer">
                  {isUploadingRef ? 'UPLOADING...' : '[ LOAD WAV / MP3 / M4A REFERENCE ]'}
                  <input
                    type="file"
                    accept=".wav,.mp3,.flac,.m4a,.ogg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleReferenceUpload(f);
                    }}
                  />
                </label>
              ) : (
                <div className="flex items-center gap-3 font-mono text-[10px]">
                  <span className="truncate max-w-[160px]">{refFile.name}</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={coverStrength}
                    onChange={(e) => setCoverStrength(Number(e.target.value))}
                    className="flex-1"
                  />
                  <span>{Math.round(coverStrength * 100)}%</span>
                </div>
              )}
            </div>

            {/* Musical Matrix */}
            <div className="grid grid-cols-5 gap-2">
              <div>
                <label className="block font-mono text-[9px] text-[#383e4e]/65 mb-1">SEC</label>
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="igloo-input w-full px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-mono text-[9px] text-[#383e4e]/65 mb-1">BPM</label>
                <input
                  type="number"
                  min={50}
                  max={200}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="igloo-input w-full px-2 py-1 text-xs font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-mono text-[9px] text-[#383e4e]/65 mb-1">SCALE</label>
                <input
                  value={keyscale}
                  onChange={(e) => setKeyscale(e.target.value)}
                  className="igloo-input w-full px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-mono text-[9px] text-[#383e4e]/65 mb-1">SIG</label>
                <select
                  value={timesignature}
                  onChange={(e) => setTimesignature(e.target.value)}
                  className="igloo-input w-full px-1.5 py-1 text-xs font-mono"
                >
                  <option value="4/4">4/4</option>
                  <option value="3/4">3/4</option>
                  <option value="6/8">6/8</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#383e4e]/15 font-mono text-[10px]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={thinking}
                  onChange={(e) => setThinking(e.target.checked)}
                  className="accent-[#ff4d00]"
                />
                LM_1.7B
              </label>

              <select
                value={qualityMode}
                onChange={(e) => setQualityMode(e.target.value as 'turbo' | 'sft')}
                className="igloo-input px-2 py-1 text-[10px]"
              >
                <option value="sft">SFT · 40 STEPS</option>
                <option value="turbo">TURBO · 8 STEPS</option>
              </select>

              <div className="flex items-center gap-1.5">
                <Sliders className="w-3 h-3" />
                <span>CFG {guidanceScale.toFixed(1)}</span>
                <input
                  type="range"
                  min={2.5}
                  max={10}
                  step={0.5}
                  value={guidanceScale}
                  onChange={(e) => setGuidanceScale(Number(e.target.value))}
                  className="w-14"
                />
              </div>
            </div>

            {error && (
              <div className="border border-red-600/40 bg-red-500/10 p-2 font-mono text-[10px] text-red-900">
                ERR // {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <div className="font-mono text-[10px] text-[#383e4e]/65">
                SEED{' '}
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                  className="w-16 bg-transparent border-b border-[#383e4e]/35 text-[#262b38] font-mono focus:outline-none"
                />
              </div>
              <button
                onClick={handleGenerate}
                disabled={isGenerating || !gpu?.cuda_available}
                className="px-5 py-2.5 bg-[#262b38] hover:bg-[#ff4d00] text-white font-mono text-[11px] font-semibold tracking-[0.16em] uppercase transition flex items-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> SYNTHESIZING
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" /> SYNTHESIZE
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* CHAPTER 02: STEMS & MASTERING (4 Floating Igloo Ice-Blocks in 3D) */}
        <section
          id="stems"
          className="min-h-screen flex items-center px-6 sm:px-14 py-24"
        >
          <div className="igloo-panel hud-crosshair w-full max-w-[520px] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#383e4e]/15 pb-3">
              <div>
                <div className="font-mono text-[10px] tracking-[0.18em] text-[#ff4d00]">
                  CHAPTER 02 // 4-BLOCK STEM ENCLOSURES
                </div>
                <h3 className="text-lg font-bold tracking-tight">
                  <ScrambleText text="DEMUCS & MASTERING" />
                </h3>
              </div>

              {activeTrack && (
                <button
                  onClick={handleSeparateStems}
                  disabled={isSeparating}
                  className="px-3.5 py-2 bg-[#262b38] hover:bg-[#ff4d00] text-white font-mono text-[10px] tracking-wider transition disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                >
                  {isSeparating ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" /> SPLITTING
                    </>
                  ) : (
                    <>
                      <Layers className="w-3 h-3" /> {activeStems ? 'RE-SPLIT' : 'SPLIT STEMS'}
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="font-mono text-[11px] text-[#383e4e]/75">
              ACTIVE TRACK: <span className="font-semibold text-[#262b38]">{activeTrack ? activeTrack.title : 'NONE'}</span>
            </div>

            {activeStems ? (
              <div className="space-y-2.5">
                {(['vocals', 'drums', 'bass', 'other'] as StemName[]).map((stem) => (
                  <div
                    key={stem}
                    className="flex items-center gap-3 border border-[#383e4e]/15 bg-white/40 px-3 py-2.5"
                  >
                    <button
                      onClick={() => setMutedStems((prev) => ({ ...prev, [stem]: !prev[stem] }))}
                      className={`p-1 cursor-pointer ${mutedStems[stem] ? 'text-[#ff4d00]' : 'text-[#262b38]'}`}
                    >
                      {mutedStems[stem] ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      onClick={() => {
                        setMonitorUrl(activeStems[stem]);
                        setMonitorLabel(`STEM // ${stem.toUpperCase()}`);
                      }}
                      className="w-16 text-left font-mono text-[11px] uppercase font-semibold hover:text-[#ff4d00] cursor-pointer"
                    >
                      {stem}
                    </button>

                    <input
                      type="range"
                      min={-24}
                      max={6}
                      step={0.5}
                      disabled={mutedStems[stem]}
                      value={stemGains[stem]}
                      onChange={(e) => setStemGains((prev) => ({ ...prev, [stem]: Number(e.target.value) }))}
                      className="flex-1 disabled:opacity-25"
                    />

                    <span className="w-12 text-right font-mono text-[10px]">
                      {mutedStems[stem] ? 'MUTE' : `${stemGains[stem] > 0 ? '+' : ''}${stemGains[stem]}dB`}
                    </span>

                    <a
                      href={activeStems[stem]}
                      download={`${activeTrack?.title}_${stem}.wav`}
                      className="text-[#383e4e]/55 hover:text-[#262b38]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}

                <div className="flex items-center justify-between pt-2 border-t border-[#383e4e]/15 font-mono text-[10px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vocalPolish}
                      onChange={(e) => setVocalPolish(e.target.checked)}
                      className="accent-[#ff4d00]"
                    />
                    VOCAL DE-HARSH & AIR
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={masterPolish}
                      onChange={(e) => setMasterPolish(e.target.checked)}
                      className="accent-[#ff4d00]"
                    />
                    PRO MULTI-STEM MASTER
                  </label>
                </div>

                <button
                  onClick={handleRenderMaster}
                  disabled={isMastering}
                  className="w-full py-2.5 bg-[#262b38] hover:bg-[#ff4d00] text-white font-mono text-xs tracking-widest uppercase transition flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
                >
                  {isMastering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> MASTERING AUDIO BUS...
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" /> RENDER STUDIO MASTER
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="border border-dashed border-[#383e4e]/25 p-6 text-center font-mono text-[11px] text-[#383e4e]/75">
                Move the faders after splitting to watch the 4 floating 3D Ice-Block Enclosures scale and pulse in real time.
              </div>
            )}
          </div>
        </section>

        {/* CHAPTER 03: NEURAL VAULT & VOLUMETRIC PARTICLE FOOTER */}
        <section
          id="vault"
          className="min-h-screen flex items-center px-6 sm:px-14 pt-24 pb-32"
        >
          <div className="igloo-panel hud-crosshair w-full max-w-[520px] p-6 space-y-4">
            <div className="border-b border-[#383e4e]/15 pb-3">
              <div className="font-mono text-[10px] tracking-[0.18em] text-[#ff4d00]">
                CHAPTER 03 // VOLUMETRIC PARTICLE ARCHIVE
              </div>
              <h3 className="text-lg font-bold tracking-tight">
                <ScrambleText text={`RECORDED VAULT (${tracks.length})`} />
              </h3>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {tracks.length === 0 ? (
                <p className="font-mono text-xs text-[#383e4e]/60">No synthesized takes yet.</p>
              ) : (
                tracks.map((t, i) => (
                  <button
                    key={t.id}
                    onClick={() => selectTrack(t)}
                    className={`w-full text-left px-3.5 py-2.5 border transition flex items-center justify-between cursor-pointer ${
                      activeTrack?.id === t.id
                        ? 'bg-[#262b38] text-white border-[#262b38]'
                        : 'bg-white/40 border-[#383e4e]/15 hover:border-[#262b38]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {String(i + 1).padStart(2, '0')} · {t.title}
                      </div>
                      <div className="font-mono text-[10px] opacity-65 mt-0.5">
                        {t.duration_sec}s · SEED {t.seed ?? -1}
                      </div>
                    </div>
                    {activeTrack?.id === t.id && <span className="h-2 w-2 bg-[#ff4d00] shrink-0" />}
                  </button>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      {/* PERSISTENT BOTTOM STUDIO TRANSPORT BAR */}
      <footer className="fixed bottom-4 left-6 right-6 z-30 igloo-panel px-4 py-2.5 flex items-center gap-4">
        <button
          onClick={() => wsRef.current?.playPause()}
          disabled={!activeTrack}
          className="h-10 w-10 shrink-0 bg-[#262b38] hover:bg-[#ff4d00] text-white flex items-center justify-center transition disabled:opacity-30 cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <div className="w-40 shrink-0 hidden sm:block min-w-0">
          <div className="text-xs font-bold truncate">{activeTrack ? activeTrack.title : 'NO TRACK LOADED'}</div>
          <div className="font-mono text-[10px] text-[#ff4d00] tracking-wider truncate">
            {activeTrack ? monitorLabel : 'STANDBY'}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div ref={waveformRef} className="w-full" />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeMaster && activeTrack && (
            <button
              onClick={() => {
                if (monitorLabel === 'STUDIO MASTER') {
                  setMonitorUrl(activeTrack.audio_url);
                  setMonitorLabel('RAW MIX');
                } else {
                  setMonitorUrl(activeMaster);
                  setMonitorLabel('STUDIO MASTER');
                }
              }}
              className="px-2.5 py-1.5 border border-[#383e4e]/25 hover:bg-[#262b38] hover:text-white font-mono text-[10px] tracking-wider transition cursor-pointer"
            >
              A/B: {monitorLabel === 'STUDIO MASTER' ? 'RAW' : 'MASTER'}
            </button>
          )}

          {monitorUrl && activeTrack && (
            <a
              href={monitorUrl}
              download={`${activeTrack.title}_${monitorLabel.replace(/\s+/g, '_')}.wav`}
              className="p-2 border border-[#383e4e]/20 hover:bg-[#262b38] hover:text-white transition"
              title="Download WAV"
            >
              <Download className="w-4 h-4" />
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
