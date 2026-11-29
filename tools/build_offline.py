"""Rebuild the double-clickable HTML from the editable game and artwork."""
from base64 import b64encode
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"


def image_data(path):
    return "data:image/webp;base64," + b64encode(path.read_bytes()).decode("ascii")


def standalone():
    art = {p.name: image_data(p) for p in (DIST / "art").glob("*.webp")}
    html = (DIST / "index.html").read_text(encoding="utf-8")
    css = (DIST / "game.css").read_text(encoding="utf-8")
    css = css.replace("art/sky.webp", art["sky.webp"])
    html = html.replace("art/portrait.webp", art["portrait.webp"])
    html = html.replace('<link rel="stylesheet" href="game.css">', "<style>" + css + "</style>")

    def embed_script(match):
        name = match.group(1)
        source = (DIST / name).read_text(encoding="utf-8")
        if name == "render.js":
            image_loader = "im.src='art/'+file"
            if source.count(image_loader) != 1:
                raise ValueError("The image loader changed. Update the offline builder.")
            source = source.replace(image_loader, "im.src=embeddedArt[file]")
            game_art = {k: v for k, v in art.items() if k not in ("sky.webp", "portrait.webp")}
            source = "const embeddedArt=" + json.dumps(game_art, separators=(",", ":")) + ";\n" + source
        return "<script>" + source + "</script>"

    return re.sub(r'<script src="([^"]+)"></script>', embed_script, html)


if __name__ == "__main__":
    output = ROOT / "Play-Meadow-and-Kettle.html"
    output.write_text(standalone(), encoding="utf-8")
    print(output.name)
