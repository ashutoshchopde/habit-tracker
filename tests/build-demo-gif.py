#!/usr/bin/env python3
"""Build a compact animated product tour from real iPhone PWA captures."""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SCREENSHOTS = ROOT / "docs" / "screenshots"
OUTPUT = ROOT / "docs" / "demo" / "habit-tracker-tour.gif"
# Match the full iPhone 15 Pro logical screen viewport. The Playwright
# captures are 3x retina PNGs (1179 × 2556); the GIF is downsampled to CSS pixels.
SIZE = (393, 852)
EXPECTED_ASPECT_RATIO = SIZE[0] / SIZE[1]
ASPECT_RATIO_TOLERANCE = 0.002
HOLD_MS = 1100
TRANSITION_MS = 100
TRANSITION_STEPS = 3
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def load_screen(name: str) -> Image.Image:
    path = SCREENSHOTS / name
    if not path.is_file():
        raise FileNotFoundError(f"Missing screenshot: {path}")
    # This build consumes fixed Playwright PNG captures only. Check the
    # signature before Pillow's format autodetection so a renamed TIFF or other
    # untrusted image cannot reach a different decoder/plugin.
    with path.open("rb") as image_file:
        if image_file.read(len(PNG_SIGNATURE)) != PNG_SIGNATURE:
            raise ValueError(f"{name} is not a valid PNG screenshot; refusing other image formats.")
    with Image.open(path) as source:
        if source.format != "PNG":
            raise ValueError(f"{name} is not a PNG screenshot; refusing other image formats.")
        width, height = source.size
        actual_ratio = width / height
        if abs(actual_ratio - EXPECTED_ASPECT_RATIO) > ASPECT_RATIO_TOLERANCE:
            raise ValueError(
                f"{name} has dimensions {width} × {height} (aspect ratio "
                f"{actual_ratio:.4f}); expected an uncropped iPhone screen "
                f"with aspect ratio {EXPECTED_ASPECT_RATIO:.4f}. "
                "Refusing to crop content into the GIF."
            )
        # Resize only after validating the aspect ratio. Unlike ImageOps.fit,
        # this cannot crop labels, margins, or any part of the app screen.
        return source.convert("RGB").resize(SIZE, Image.Resampling.LANCZOS)


def main() -> None:
    screens = [
        load_screen("today-iphone-pwa.png"),
        load_screen("stats-iphone-pwa.png"),
        load_screen("settings-iphone-pwa.png"),
    ]

    rgb_frames: list[Image.Image] = []
    durations: list[int] = []

    for index, current in enumerate(screens):
        rgb_frames.append(current)
        durations.append(HOLD_MS)

        following = screens[(index + 1) % len(screens)]
        for step in range(1, TRANSITION_STEPS + 1):
            alpha = step / (TRANSITION_STEPS + 1)
            rgb_frames.append(Image.blend(current, following, alpha))
            durations.append(TRANSITION_MS)

    # Use a shared palette across all views to avoid color flicker between frames.
    palette_source = Image.new("RGB", (SIZE[0] * len(screens), SIZE[1]))
    for index, screen in enumerate(screens):
        palette_source.paste(screen, (index * SIZE[0], 0))
    palette = palette_source.quantize(colors=256, method=Image.Quantize.MEDIANCUT)

    indexed_frames = [
        frame.quantize(palette=palette, dither=Image.Dither.NONE)
        for frame in rgb_frames
    ]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    indexed_frames[0].save(
        OUTPUT,
        save_all=True,
        append_images=indexed_frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
        disposal=2,
    )

    size_kb = OUTPUT.stat().st_size / 1024
    print(f"Created {OUTPUT} ({size_kb:.1f} KB, {len(indexed_frames)} frames)")


if __name__ == "__main__":
    main()
