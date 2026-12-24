import { useEffect, useRef, useState } from "react";
import "./App.css";

const API = "http://127.0.0.1:8000";

export default function App() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [seed, setSeed] = useState(null);
  const [recs, setRecs] = useState([]);
  const [userIdx, setUserIdx] = useState(0);
  const [current, setCurrent] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [glow, setGlow] = useState("rgba(124, 58, 237, 0.35)");
  const [loading, setLoading] = useState(false);
  const [lyrics, setLyrics] = useState([]);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(0);
  const [showLyrics, setShowLyrics] = useState(false);
  const audioRef = useRef(null);

  async function searchSongs(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    const res = await fetch(`${API}/search?q=${encodeURIComponent(query)}`);
    setResults(await res.json());
    setLoading(false);
  }

  async function chooseSeed(song) {
    setSeed(song);
    setResults([]);
    setLoading(true);
    const res = await fetch(
      `${API}/recommend?user_idx=${userIdx}&seed_idx=${song.index}&n=10`
    );
    setRecs(await res.json());
    setLoading(false);
    playSong(song);
  }

  async function playSong(song) {
    setCurrent({ ...song, cover: null, preview: null });
    setLyrics([]);
    setOffset(0);
    setNow(0);
    try {
      const res = await fetch(
        `${API}/preview?name=${encodeURIComponent(song.name)}&artist=${encodeURIComponent(song.artist)}`
      );
      const track = await res.json();
      if (track.cover) {
        setCurrent({ ...song, cover: track.cover, preview: track.preview });
      }
    } catch {
      // Preview na mile to bhi UI chalega.
    }
    try {
      const res = await fetch(
        `${API}/lyrics?name=${encodeURIComponent(song.name)}&artist=${encodeURIComponent(song.artist)}`
      );
      const data = await res.json();
      setLyrics(data.lines || []);
    } catch {
      setLyrics([]);
    }
  }

  useEffect(() => {
    if (current?.preview && audioRef.current) {
      audioRef.current.src = current.preview;
      audioRef.current.play();
      setPlaying(true);
    }
  }, [current?.preview]);

  function togglePlay() {
    if (!audioRef.current || !current?.preview) return;
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play();
      setPlaying(true);
    }
  }

  function onCoverLoad(e) {
    try {
      const img = e.target;
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      setGlow(`rgba(${r}, ${g}, ${b}, 0.45)`);
    } catch {
      // CORS rok de to purana glow rahega.
    }
  }

  const lyricTime = now + offset;
  let activeLine = -1;
  lyrics.forEach((line, i) => {
    if (line.time <= lyricTime) activeLine = i;
  });

  return (
    <div className="page">
      <div className="glow" style={{ background: glow }} />

      <header className="topbar glass">
        <div className="logo">Vybe<span>.</span></div>
        <form className="search" onSubmit={searchSongs}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Gaana dhundho... jaise Believer"
          />
          <button type="submit">Search</button>
        </form>
        <label className="userpick">
          User
          <input
            type="number"
            min="0"
            max="991"
            value={userIdx}
            onChange={(e) => setUserIdx(Number(e.target.value))}
          />
        </label>
      </header>

      <main className="layout">
        <section className="panel glass">
          <h2>{seed ? `Seed: ${seed.name}` : "Pehle ek gaana chuno"}</h2>
          <p className="muted">
            {seed
              ? `${seed.artist} sunne wale user ${userIdx} ke liye hybrid recommendations`
              : "Search karke gaana chuno, phir CF + CB milke agle gaane chunenge."}
          </p>

          {loading && <p className="muted">Loading...</p>}

          {results.length > 0 && (
            <div className="list">
              {results.map((song) => (
                <button key={song.index} className="row" onClick={() => chooseSeed(song)}>
                  <span className="row-main">{song.name}</span>
                  <span className="row-sub">{song.artist}</span>
                </button>
              ))}
            </div>
          )}

          {recs.length > 0 && (
            <div className="list">
              {recs.map((song, i) => (
                <button key={song.index} className="row" onClick={() => playSong(song)}>
                  <span className="rank">{i + 1}</span>
                  <span className="row-text">
                    <span className="row-main">{song.name}</span>
                    <span className="row-sub">{song.artist}</span>
                  </span>
                  <span className="scores">
                    {song.cf === null ? (
                      <em className="newtag">NEW</em>
                    ) : (
                      <em>CF {song.cf}</em>
                    )}
                    <em>CB {song.cb}</em>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="panel glass stage">
          {current?.cover ? (
            <img
              className="cover"
              src={current.cover}
              alt={current.name}
              crossOrigin="anonymous"
              onLoad={onCoverLoad}
            />
          ) : (
            <div className="cover placeholder">♪</div>
          )}
          <h1>{current ? current.name : "Koi gaana nahi chuna"}</h1>
          <p className="muted">{current ? current.artist : "Search se shuru karo"}</p>
          <p className="muted small">30 second preview · Deezer</p>
        </section>
      </main>

      <div className="player glass">
        {current?.cover ? (
          <img className="thumb" src={current.cover} alt="" />
        ) : (
          <div className="thumb placeholder">♪</div>
        )}
        <div className="player-text">
          <strong>{current ? current.name : "—"}</strong>
          <span>{current ? current.artist : "Gaana chuno"}</span>
        </div>
        <button className="playbtn" onClick={togglePlay}>
          {playing ? "❚❚" : "▶"}
        </button>
        <div className="bar">
          <div className="bar-fill" style={{ width: `${progress}%` }} />
        </div>
        <button className="lyricsbtn" onClick={() => setShowLyrics(!showLyrics)}>
          Lyrics
        </button>
      </div>

      {showLyrics && (
        <div className="lyrics-stage">
          <button className="closebtn" onClick={() => setShowLyrics(false)}>✕</button>
          <div className="lyrics-lines">
            {lyrics.length === 0 && <p className="lyric dim">Lyrics nahi mile</p>}
            {lyrics
              .map((line, i) => ({ line, i }))
              .filter(({ i }) => Math.abs(i - Math.max(activeLine, 0)) <= 2)
              .map(({ line, i }) => (
                <p
                  key={i}
                  onClick={() => setOffset(line.time - now)}
                  className={
                    i === activeLine ? "lyric active" : Math.abs(i - activeLine) === 1 ? "lyric near" : "lyric dim"
                  }
                >
                  {line.text || "♪"}
                </p>
              ))}
          </div>
          <div className="offsetbar glass">
            <button onClick={() => setOffset(offset - 10)}>−10s</button>
            <button onClick={() => setOffset(offset - 0.5)}>−0.5s</button>
            <span>Sync {offset.toFixed(1)}s</span>
            <button onClick={() => setOffset(offset + 0.5)}>+0.5s</button>
            <button onClick={() => setOffset(offset + 10)}>+10s</button>
          </div>
        </div>
      )}

      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const a = e.target;
          setNow(a.currentTime);
          if (a.duration) setProgress((a.currentTime / a.duration) * 100);
        }}
        onEnded={() => setPlaying(false)}
      />
    </div>
  );
}
