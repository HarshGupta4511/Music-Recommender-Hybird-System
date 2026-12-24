from fastapi import FastAPI
import ast
import numpy as np
import pandas as pd
from scipy.sparse import load_npz
from fastapi.middleware.cors import CORSMiddleware
import json
import urllib.parse
import urllib.request
import re 

BASE = "../Models"

matrix = load_npz(f"{BASE}/Model-1/matrix.npz")
user_similarity = np.load(f"{BASE}/Model-1/user_similarity.npy")
weight_lighter = np.load(f"{BASE}/Model-1/weight_lighter.npy")
artist_unique = pd.read_csv(f"{BASE}/Model-1/artist_unique.csv", header=None)[0].tolist()
user_unique = pd.read_csv(f"{BASE}/Model-1/user_unique.csv", header=None)[0].tolist()
mapping = pd.read_csv(f"{BASE}/Model-1/artist_id_name.csv")

X2 = np.load(f"{BASE}/Model-2/X2.npy")
df = pd.read_csv(f"{BASE}/Model-2/songs_clean.csv")
df["artist_name"] = df["artists"].apply(lambda x: ast.literal_eval(x)[0])

app = FastAPI()

@app.get("/")
def home():
    return {"message": "Music Recommendation API chal rahi hai"}

@app.get("/check")
def check():
    return {
        "matrix": list(matrix.shape),
        "user_similarity": list(user_similarity.shape),
        "songs": len(df),
        "X2": list(X2.shape),
        "artists": len(artist_unique),
        "users": len(user_unique),
    }

@app.get("/search")
def search(q: str):
    result = df[df["name"].str.contains(q, case=False, na=False)]
    result = result.sort_values("popularity", ascending=False).head(10)
    return [
        {"index": int(i), "name": row["name"], "artist": row["artist_name"]}
        for i, row in result.iterrows()
    ]

df["artist_key"] = df["artist_name"].str.lower().str.strip()

id_to_name = mapping.set_index("artist_id")["artist_name"]
names_in_order = id_to_name.reindex(artist_unique)

name_to_col = {}
for col, name in enumerate(names_in_order):
    key = str(name).lower().strip()
    if key not in name_to_col:
        name_to_col[key] = col

df["cf_col"] = df["artist_key"].map(name_to_col)
song_norms = np.linalg.norm(X2, axis=1)


def cf_scores(user_idx, k=20):
    sim_row = user_similarity[user_idx].copy()
    sim_row[user_idx] = 0
    top_users = sim_row.argsort()[::-1][:k]
    new_row = np.zeros_like(sim_row)
    new_row[top_users] = sim_row[top_users]
    score = np.asarray(new_row @ matrix).flatten()
    return score * weight_lighter


@app.get("/recommend")
def recommend(user_idx: int, seed_idx: int, n: int = 10):
    w = 0.5

    cf_raw = cf_scores(user_idx)
    cf_norm = (cf_raw - cf_raw.min()) / (cf_raw.max() - cf_raw.min())

    cf_song = np.full(len(df), np.nan)
    mapped = df["cf_col"].notna().to_numpy()
    cf_song[mapped] = cf_norm[df.loc[mapped, "cf_col"].astype(int).to_numpy()]

    cb_raw = (X2 @ X2[seed_idx]) / (song_norms * song_norms[seed_idx])
    cb_norm = (cb_raw - cb_raw.min()) / (cb_raw.max() - cb_raw.min())

    cf_filled = np.nan_to_num(cf_song, nan=0.0)
    final = w * cf_filled + (1 - w) * cb_norm
    final[seed_idx] = -1

    order = final.argsort()[::-1]

    picked = []
    artist_count = {}
    for i in order:
        artist = df.iloc[i]["artist_name"]
        if artist_count.get(artist, 0) >= 2:
            continue
        picked.append(int(i))
        artist_count[artist] = artist_count.get(artist, 0) + 1
        if len(picked) == n - 2:
            break

    cb_order = cb_norm.argsort()[::-1]
    for i in cb_order:
        if i == seed_idx or i in picked:
            continue
        if not np.isnan(cf_song[i]):
            continue
        picked.append(int(i))
        if len(picked) == n:
            break

    return [
        {
            "index": i,
            "name": df.iloc[i]["name"],
            "artist": df.iloc[i]["artist_name"],
            "cf": None if np.isnan(cf_song[i]) else round(float(cf_song[i]), 3),
            "cb": round(float(cb_norm[i]), 3),
            "final": round(float(final[i]), 3),
        }
        for i in picked
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/preview")
def preview(name: str, artist: str):
    q = urllib.parse.quote(f"{name} {artist}")
    url = f"https://itunes.apple.com/search?term={q}&media=music&limit=1"
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request) as response:
        data = json.loads(response.read())
    results = data.get("results", [])
    if not results:
        return {"cover": None, "preview": None}
    track = results[0]
    cover = track.get("artworkUrl100", "").replace("100x100", "600x600")
    return {
        "cover": cover,
        "preview": track.get("previewUrl"),
    }
@app.get("/lyrics")
def lyrics(name: str, artist: str):
    params = urllib.parse.urlencode({"track_name": name, "artist_name": artist})
    url = f"https://lrclib.net/api/get?{params}"
    request = urllib.request.Request(
        url, headers={"User-Agent": "MusicRecommendationProject/1.0"}
    )
    try:
        with urllib.request.urlopen(request) as response:
            data = json.loads(response.read())
    except Exception:
        return {"lines": []}

    synced = data.get("syncedLyrics") or ""
    lines = []
    for raw in synced.splitlines():
        match = re.match(r"\[(\d+):(\d+\.\d+)\]\s*(.*)", raw)
        if match:
            minutes, seconds, text = match.groups()
            lines.append({
                "time": int(minutes) * 60 + float(seconds),
                "text": text,
            })
    return {"lines": lines}