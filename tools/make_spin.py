"""Turn a phone walk-around video into a real 360° spin for the showroom viewer.

    python tools/make_spin.py SUP-014 C:/path/to/walkaround.mp4
    python tools/make_spin.py SUP-014 walkaround.mp4 --frames 48 --front-frame 3 --reverse
    python tools/make_spin.py SUP-029 partial.mp4 --frames 30 --front-frame 12 --arc 240 --reverse
    python tools/make_spin.py SUP-014 --remove
    python tools/make_spin.py SUP-014 --sprite-only      # rebuild the small turning picture from existing frames

A clip that covers less than a full lap (--arc 240) sweeps back and forth instead of jumping
from the last frame to the first. Portrait clips are shown whole (letterboxed on the dark
studio background) so horns and hooves are never cropped; --fit overrides that.

Once an animal has a frame set, its "360° View" tab shows the real footage (drag to
scrub through the photos) instead of the illustrative 3D digital twin. The same run writes
sprite.webp: 24 evenly spaced frames in one small image, which turns slowly wherever the
animal's picture appears on the site when the header's Photos / 360° switch is on 360°.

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


def video_size(video: Path) -> tuple[int, int]:
    """Displayed width and height (honours a rotation tag, as phones record portrait that way)."""
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height:stream_tags=rotate:stream_side_data=rotation",
                          "-of", "json", str(video)], capture_output=True, text=True).stdout
    try:
        stream = json.loads(out)["streams"][0]
    except (ValueError, KeyError, IndexError):
        return (0, 0)
    w, h = int(stream.get("width", 0)), int(stream.get("height", 0))
    rot = abs(int(float(stream.get("tags", {}).get("rotate", 0) or 0)))
    for side in stream.get("side_data_list", []):
        rot = abs(int(float(side.get("rotation", rot) or rot)))
    return (h, w) if rot % 180 == 90 else (w, h)


SPRITE_TILES = 24      # pictures in the small turning image (every 15° on a full lap)
SPRITE_COLS = 6
SPRITE_TILE_W = 400    # px on the longer side; sharp on phone cards, about 250 KB in all as WebP


def build_sprite(out_dir: Path, tiles: int = SPRITE_TILES, tile_w: int = SPRITE_TILE_W) -> dict:
    """Write sprite.webp: evenly spaced frames of the set, in filming order, in one grid image.
    Cards and thumbnails draw one tile at a time, so a grid of animals costs one request each."""
    # By number, not name: frame_100.jpg comes after frame_99.jpg.
    frames = sorted(out_dir.glob("frame_*.jpg"), key=lambda f: int(f.stem.split("_")[-1]))
    if len(frames) < 2:
        raise ValueError(f"no frame set in {out_dir}")
    tiles = min(tiles, len(frames))
    picks = [i * len(frames) // tiles for i in range(tiles)]
    cols = min(SPRITE_COLS, tiles)
    rows = -(-tiles // cols)
    tmp = out_dir.with_name(f".{out_dir.name}.sprite")
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    try:
        for n, i in enumerate(picks):
            shutil.copyfile(frames[i], tmp / f"t_{n:02d}.jpg")
        sprite = out_dir / "sprite.webp"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-start_number", "0", "-i", str(tmp / "t_%02d.jpg"),
                        # The longer side is tile_w, so portrait clips stay as light as landscape ones.
                        "-vf", f"scale='if(gte(iw,ih),{tile_w},-2)':'if(gte(iw,ih),-2,{tile_w})',tile={cols}x{rows}",
                        "-frames:v", "1",
                        "-c:v", "libwebp", "-quality", "72", str(sprite)], check=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", str(sprite)], capture_output=True, text=True, check=True).stdout.strip()
    width, height = (int(v) for v in out.split(",")[:2])
    return {"file": sprite.name, "tiles": tiles, "cols": cols, "rows": rows,
            "tile_w": width // cols, "tile_h": height // rows, "frames": picks}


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
    parser.add_argument("--start", type=float, default=0.0, help="seconds to skip at the start of the clip")
    parser.add_argument("--end", type=float, default=0.0, help="stop at this second (e.g. where the lap closes); 0 = clip end")
    parser.add_argument("--arc", type=int, default=360, help="degrees the camera travels around the animal (default 360)")
    parser.add_argument("--keyframes", default="",
                        help="angle:frame pairs where the camera turns unevenly, e.g. 90:12,180:27,270:33 "
                             "(0 = face, 90 = animal's right side, -90 or 270 = left side)")
    parser.add_argument("--fit", choices=["auto", "cover", "contain"], default="auto",
                        help="how frames fill the viewer; auto = contain for portrait clips, cover otherwise")
    parser.add_argument("--badge", default="", help="badge text shown on the viewer (default: Real 360° walk-around)")
    parser.add_argument("--label", default="", help="caption under the viewer (default: actual-footage note)")
    parser.add_argument("--width", type=int, default=960, help="longest side of each frame in px (default 960)")
    parser.add_argument("--dest", type=Path, default=SPIN_DIR, help="spin folder (default public/assets/img/spin)")
    parser.add_argument("--remove", action="store_true", help="remove this animal's frame set")
    parser.add_argument("--sprite-only", action="store_true",
                        help="rebuild only the small turning picture (sprite.webp) from the existing frames")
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

    if args.sprite_only:
        if animal_id not in index or not out_dir.is_dir():
            parser.error(f"{animal_id} has no frame set yet; give its walk-around video instead")
        index[animal_id]["sprite"] = build_sprite(out_dir)
        save_index(index_path, index)
        size_kb = (out_dir / "sprite.webp").stat().st_size / 1024
        print(f"{animal_id}: sprite.webp, {index[animal_id]['sprite']['tiles']} pictures ({size_kb:.0f} KB)")
        return 0

    if not args.video:
        parser.error("video is required unless --remove or --sprite-only is given")
    video = Path(args.video)
    if not video.is_file():
        parser.error(f"video not found: {video}")
    if not (12 <= args.frames <= 120):
        parser.error("--frames must be between 12 and 120")
    if not (90 <= args.arc <= 360):
        parser.error("--arc must be between 90 and 360 degrees")
    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            print(f"{tool} was not found on PATH. Install FFmpeg first (winget install Gyan.FFmpeg).", file=sys.stderr)
            return 1

    duration = video_duration(video)
    if duration <= 0:
        print("Could not read the video's duration. Re-export it as MP4 and try again.", file=sys.stderr)
        return 1
    end = min(args.end, duration) if args.end > 0 else duration
    if not 0 <= args.start < end:
        parser.error("--start must be before --end and inside the clip")
    duration = end - args.start
    fps = args.frames / duration
    portrait = video_size(video)[1] > video_size(video)[0]
    fit = args.fit if args.fit != "auto" else ("contain" if portrait else "cover")
    scale = f"scale=-2:{args.width}" if portrait else f"scale={args.width}:-2"

    # Extract into a temporary folder; an existing frame set is only replaced on success.
    tmp_dir = out_dir.with_name(f".{animal_id}.tmp")
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True)
    try:
        subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-ss", f"{args.start:.3f}", "-t", f"{duration:.3f}", "-i", str(video),
            "-vf", f"fps={fps:.6f},{scale}",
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
        "arc": args.arc,
        "fit": fit,
        "captured": date.today().isoformat(),
        "source": video.name,
    }
    if args.keyframes:
        try:
            pairs = [tuple(float(x) for x in kv.split(":")) for kv in args.keyframes.split(",") if kv.strip()]
        except ValueError:
            parser.error("--keyframes must look like 90:12,180:27")
        frames_kf = {0.0: index[animal_id]["front_frame"], **{deg: frame for deg, frame in pairs}}
        index[animal_id]["keyframes"] = [[deg, int(frame)] for deg, frame in sorted(frames_kf.items())]
    index[animal_id]["sprite"] = build_sprite(out_dir)
    if args.badge:
        index[animal_id]["badge"] = args.badge
    if args.label:
        index[animal_id]["label"] = args.label
    save_index(index_path, index)
    size_mb = sum(p.stat().st_size for p in produced) / 1e6
    print(f"{animal_id}: {len(produced)} frames ({size_mb:.1f} MB) in {out_dir}")
    print("Reload the page: the 360 View tab now shows the real footage, and with the header switch on")
    print("360°, the animal turns in every picture of it on the site.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
