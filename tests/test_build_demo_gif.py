#!/usr/bin/env python3
"""Regression tests for the restricted screenshot input boundary."""

import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "tests" / "build-demo-gif.py"
SPEC = importlib.util.spec_from_file_location("build_demo_gif", SCRIPT)
assert SPEC is not None and SPEC.loader is not None
build_demo_gif = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build_demo_gif)


class BuildDemoGifInputTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.screenshots = Path(self.temp_dir.name)
        self.original_screenshots = build_demo_gif.SCREENSHOTS
        build_demo_gif.SCREENSHOTS = self.screenshots

    def tearDown(self) -> None:
        build_demo_gif.SCREENSHOTS = self.original_screenshots
        self.temp_dir.cleanup()

    def test_load_screen_rejects_non_png_signature_before_decoder_autodetection(self) -> None:
        # A TIFF header under a .png name must fail before Pillow can select its TIFF decoder.
        path = self.screenshots / "today-iphone-pwa.png"
        path.write_bytes(b"II*\\x00" + bytes(128))

        with self.assertRaisesRegex(ValueError, "valid PNG screenshot"):
            build_demo_gif.load_screen(path.name)

    def test_load_screen_accepts_expected_png_capture(self) -> None:
        path = self.screenshots / "today-iphone-pwa.png"
        image = Image.new("RGB", build_demo_gif.SIZE, (12, 34, 56))
        try:
            image.save(path, format="PNG")
        finally:
            image.close()

        resized = build_demo_gif.load_screen(path.name)
        try:
            self.assertEqual(resized.size, build_demo_gif.SIZE)
            self.assertEqual(resized.mode, "RGB")
        finally:
            resized.close()


if __name__ == "__main__":
    unittest.main()
