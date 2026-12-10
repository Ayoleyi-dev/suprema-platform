"""Turn a phone walk-around video into a real 360° spin for the showroom viewer.

    python tools/make_spin.py SUP-014 C:/path/to/walkaround.mp4
    python tools/make_spin.py SUP-014 walkaround.mp4 --frames 48 --front-frame 3 --reverse
    python tools/make_spin.py SUP-014 --remove

Once an animal has a frame set, its "360° View" tab shows the real footage (drag to
scrub through the photos) instead of the illustrative 3D digital twin.

How to film (about 20 seconds per animal):
  * Landscape, phone at the animal's shoulder height, about 2 m away.
  * One slow, steady lap around the animal while a handler keeps it still on a halter.
  * Start and finish facing the animal's head, so frame 0 is the front view.
  * Shade or overcast light; avoid harsh midday sun behind the animal.

Needs ffmpeg and ffprobe on PATH.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPIN_DIR = ROOT / "public" / "assets" / "img" / "spin"


def load_index(path: Path) -> dict:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8") or "{}")
    return {}


def save_index(path: Path, index: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(index, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def video_duration(video: Path) -> float:
    """Container duration, falling back to the video stream (some phone files report N/A)."""
    for entries, extra in (("format=duration", []), ("stream=duration", ["-select_streams", "v:0"])):
        out = subprocess.run(["ffprobe", "-v", "error", *extra, "-show_entries", entries,
                              "-of", "default=noprint_wrappers=1:nokey=1", str(video)],
                             capture_output=True, text=True).stdout
        for line in out.splitlines():
            try:
                value = float(line.strip())
            except ValueError:
                continue
            if value > 0:
                return value
    return 0.0


def web_path(out_dir: Path) -> str:
    """URL of the frame folder relative to public/, as the web app requests it."""
    try:
        return out_dir.resolve().relative_to((ROOT / "public").resolve()).as_posix() + "/"
    except ValueError:
        return f"assets/img/spin/{out_dir.name}/"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build a 360° frame set from a walk-around video.")
    parser.add_argument("animal_id", help="Tag ID, e.g. SUP-014")
    parser.add_argument("video", nargs="?", help="Walk-around video file (mp4/mov)")
    parser.add_argument("--frames", type=int, default=36, help="frames in the spin (default 36 = every 10°)")
    parser.add_argument("--front-frame", type=int, default=0, help="frame index that shows the animal's face")
    parser.add_argument("--reverse", action="store_true", help="use if the lap was filmed clockwise and the spin feels backwards")
    parser.add_argument("--width", type=int, default=960, help="output frame width in px (default 960)")
    parser.add_argument("--dest", type=Path, default=SPIN_DIR, help="spin folder (default public/assets/img/spin)")
    parser.add_argument("--remove", action="store_true", help="remove this animal's frame set")
    args = parser.parse_args()

    animal_id = args.animal_id.strip().upper()
    out_dir = args.dest / animal_id
    index_path = args.dest / "index.json"
    index = load_index(index_path)

    if args.remove:
        index.pop(animal_id, None)
        save_index(index_path, index)
        if out_dir.exists():
            shutil.rmtree(out_dir)
        print(f"Removed 360-degree footage for {animal_id}.")
        return 0

    if not args.video:
        parser.error("video is required unless --remove is given")
    video = Path(args.video)
    if not video.is_file():
        parser.error(f"video not found: {video}")
    if not (12 <= args.frames <= 120):
        parser.error("--frames must be between 12 and 120")
    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            print(f"{tool} was not found on PATH. Install FFmpeg first (winget install Gyan.FFmpeg).", file=sys.stderr)
            return 1

    duration = video_duration(video)
    if duration <= 0:
        print("Could not read the video's duration. Re-export it as MP4 and try again.", file=sys.stderr)
        return 1
    fps = args.frames / duration

    # Extract into a temporary folder; an existing frame set is only replaced on success.
    tmp_dir = out_dir.with_name(f".{animal_id}.tmp")
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True)
    try:
        subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-i", str(video),
            "-vf", f"fps={fps:.6f},scale={args.width}:-2",
            "-frames:v", str(args.frames), "-start_number", "0", "-q:v", "4",
            str(tmp_dir / "frame_%02d.jpg"),
        ], check=True)
    except subprocess.CalledProcessError:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print("ffmpeg could not read this video. Nothing was changed.", file=sys.stderr)
        return 1

    if len(list(tmp_dir.glob("frame_*.jpg"))) < 12:
        count = len(list(tmp_dir.glob("frame_*.jpg")))
        shutil.rmtree(tmp_dir, ignore_errors=True)
        print(f"Only {count} frames were extracted; is the video long enough? Nothing was changed.", file=sys.stderr)
        return 1
    if out_dir.exists():
        shutil.rmtree(out_dir)
    tmp_dir.rename(out_dir)
    produced = sorted(out_dir.glob("frame_*.jpg"))

    index[animal_id] = {
        "path": web_path(out_dir),
        "frames": len(produced),
        "pad": 2,
        "front_frame": args.front_frame % len(produced),
        "direction": -1 if args.reverse else 1,
        "captured": date.today().isoformat(),
        "source": video.name,
    }
    save_index(index_path, index)
    size_mb = sum(p.stat().st_size for p in produced) / 1e6
    print(f"{animal_id}: {len(produced)} frames ({size_mb:.1f} MB) in {out_dir}")
    print("Reload the page: the 360 View tab now shows the real footage.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
