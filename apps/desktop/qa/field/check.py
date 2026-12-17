"""Render the real React FieldView and exported terrain with local, disposable IPC."""

import base64
import hashlib
import json
import os
import subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
GENERATED = HERE.parents[3] / "data/generated"
ASSETS = Path(os.environ.get("KANT_WALK_OUT", GENERATED / "walk")).resolve()
OUT = Path(os.environ.get("KANT_FIELD_EVIDENCE", GENERATED / "map-audit/rendered")).resolve()
PROPS = {"rock-smash.png", "boulder.png", "tree-cut.png", "berry-tree.png", "pickup.png"}


class LocalAssets(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        if self.path.startswith("/field/world-"):
            self.send_header("Cache-Control", "private, max-age=900")
        super().end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        missing = path.startswith("/missing/")
        self.path = path.removeprefix("/missing") if missing else path
        if self.path == "/time":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"serverMs":630000}')
            return
        if missing and self.path in {"/field/" + name for name in PROPS}:
            self.send_error(404)
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass  # The next scenario may navigate before all distant chunks load.

    def translate_path(self, path):
        if path.startswith("/field/"):
            file = ASSETS / Path(path).name
            if file.suffix == ".png" or file.name == "world.json":
                return str(file)
        return super().translate_path(path)


def verify(page, origin, maps):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    area = None

    def where():
        x, y = page.evaluate("qa.here()")
        return x - area["x"], y - area["y"]

    def snapshot(name):
        data = page.locator(".field-canvas:visible").evaluate('c => c.toDataURL().split(",")[1]')
        pixels = base64.b64decode(data)
        (OUT / (name + ".png")).write_bytes(pixels)
        return hashlib.sha256(pixels).hexdigest()

    def load(ident, x, y, missing=True, deny=False, expected=None, taken=False):
        nonlocal area
        area = maps[ident]
        query = f'x={area["x"] + x}&y={area["y"] + y}&missing={int(missing)}'
        page.goto(origin + "/index.html?" + query + ("&deny=1" if deny else "") + ("&taken=1" if taken else ""), wait_until="domcontentloaded")
        page.wait_for_function(
            'window.qa && qa.here() && !document.querySelector(".sign") && qa.layer.includes("hero")',
            timeout=15000,
        )
        assert where() == (expected or (x, y)), (ident, where(), expected or (x, y))
        print("LOAD", ident, where(), "missing", missing, "denied", deny)

    def key(direction, target):
        old = where()
        page.evaluate("qa.positions=[];qa.layer=[]")
        page.keyboard.down("Arrow" + direction)
        try:
            if old != target:
                page.wait_for_function("qa.positions.some(p => p.ms > 0)", timeout=2000)
            else:
                # Longer than the 110 ms turn delay plus a full 223 ms step.
                page.wait_for_timeout(450)
        finally:
            page.keyboard.up("Arrow" + direction)
        if old != target:
            page.wait_for_function("qa.positions.some(p => p.ms > 0) && qa.positions.at(-1).ms === 0", timeout=2000)
        else:
            assert not page.evaluate("qa.positions.some(p => p.ms > 0)"), ("Crossed obstacle", old)
            assert page.evaluate('qa.layer.includes("hero")'), "No FieldView frame during blocked key"
        print("KEY", direction, old, "->", where())
        assert where() == target, (direction, where(), target, page.evaluate("qa.positions"))
        assert page.evaluate("!qa.battles.length")

    def ladder(direction, ident, x, y):
        # Exercise the actual warp in FieldView; do not reload at the destination.
        nonlocal area
        prev = where()
        area = maps[ident]
        page.keyboard.down("Arrow" + direction)
        try:
            page.wait_for_function(
                "([x,y]) => qa.here()[0] === x && qa.here()[1] === y",
                arg=[area["x"] + x, area["y"] + y], timeout=3000,
            )
        finally:
            page.keyboard.up("Arrow" + direction)
        page.wait_for_timeout(300)  # 200 ms warp-in; ignore held keys until it finishes.
        assert where() == (x, y)
        assert page.evaluate("!qa.battles.length")
        print("LADDER", direction, prev, "->", ident, where())

    def action(move):
        page.keyboard.press("z")
        page.wait_for_function("!!qa.scene", timeout=2000)
        print("Z", move, page.evaluate("qa.scene.text"))
        assert page.evaluate("qa.moves.at(-1).move") == move
        page.keyboard.press("z")
        page.wait_for_function("!qa.scene", timeout=2000)

    def layer(upper):
        # Opposite paint order at the same coordinate, not just a logical layer flag.
        events = page.evaluate("qa.layer.slice(-25)")
        hero = max(i for i, t in enumerate(events) if t == "hero")
        deck = max(i for i, t in enumerate(events) if t == "deck")
        print("BRIDGE", where(), "upper" if upper else "lower")
        assert (hero > deck) == upper

    def pair(ident, x, y, a, b):
        load(ident, x, y, missing=False)
        normal = snapshot(a)
        load(ident, x, y)
        assert page.evaluate('qa.layer.includes("fallback")')
        substitute = snapshot(b)
        assert normal == substitute, (normal, substitute)
        print("IDENTICAL", normal)

    pair("champion-road-3", 49, 21, "01-rock-native", "02-rock-substituted")
    for y in (21, 22):
        key("Down", (49, y))
        action("rock")
        key("Down", (49, y + 1))
    key("Down", (49, 24))
    snapshot("03-rock-cleared")
    load("champion-road-3", 49, 21, deny=True)
    action("rock")
    key("Down", (49, 21))
    load("champion-road-3", 49, 22, expected=(49, 21))

    pair("champion-road-1", 31, 42, "04-boulder-native", "05-boulder-substituted")
    key("Up", (31, 42))
    action("strength")
    key("Up", (31, 41))
    key("Up", (31, 41))
    snapshot("06-boulder-pushed")
    load("champion-road-1", 14, 25)
    for y in range(24, 19, -1):
        key("Up", (14, y))
        if y == 23:
            key("Left", (14, 23))
            snapshot("07-stairs")
    for y in range(21, 26):
        key("Down", (14, y))

    load("champion-road-1", 21, 24)
    key("Down", (21, 25))
    layer(True)
    snapshot("08-bridge-over")
    key("Right", (21, 25))
    key("Down", (21, 26))
    load("champion-road-1", 19, 25)
    key("Right", (20, 25))
    key("Right", (21, 25))
    layer(False)
    snapshot("09-bridge-under")
    key("Up", (21, 25))
    key("Right", (22, 25))
    key("Right", (23, 25))

    load("jh-r28", 5, 16)
    key("Down", (5, 18))
    key("Up", (5, 18))
    snapshot("10-route28-ledge")
    load("tc-5-cave-b1", 14, 15)
    key("Right", (14, 15))
    action("rock")
    key("Right", (15, 15))
    key("Right", (16, 15))
    snapshot("11-seafoam-b1")
    load("tc-5-cave-b2", 31, 18)
    key("Right", (32, 18))
    layer(True)
    key("Up", (32, 18))
    snapshot("12-seafoam-b2")

    load("champion-road-1", 26, 37, missing=False)
    key("Up", (26, 37))
    load("champion-road-1", 10, 14, missing=False)
    key("Right", (11, 14))
    key("Down", (11, 14))
    key("Right", (12, 14))
    snapshot("13-boulder-passage")

    load("champion-road-2", 12, 12, missing=False)
    for x in range(12, 16):
        if x > 12:
            key("Right", (x, 12))
        key("Down", (x, 12))
    snapshot("14-west-wall")
    load("champion-road-2", 12, 14, missing=False)
    key("Up", (12, 14))
    key("Right", (13, 14))
    key("Up", (13, 14))
    load("champion-road-2", 51, 17, missing=False)
    key("Up", (51, 16))
    key("Up", (51, 15))
    key("Up", (51, 15))  # The movable boulder is still here.
    key("Down", (51, 16))
    key("Down", (51, 17))

    load("champion-road-2", 57, 9, missing=False)
    ladder("Up", "champion-road-3", 53, 13)
    snapshot("15-ladder-landing")
    key("Down", (53, 14))
    key("Right", (53, 14))
    key("Up", (53, 13))
    ladder("Right", "champion-road-2", 57, 9)
    for x, y, direction in [(10, 9, "Up"), (13, 9, "Up"), (27, 11, "Left"),
                            (27, 12, "Left"), (52, 11, "Left")]:
        load("champion-road-3", x, y, missing=False)
        key(direction, (x, y))

    load("champion-road-3", 43, 10, missing=False)
    key("Up", (43, 10))
    action("rock")
    key("Up", (43, 9))
    key("Down", (43, 10))

    for x in (38, 39):
        load("tc-5-cave-b1", x, 17, missing=False)
        key("Up", (x, 16))
        key("Up", (x, 15))
        key("Down", (x, 16))
        key("Down", (x, 17))
    snapshot("16-seafoam-b1-stairs")
    load("tc-5-cave-b2", 14, 14, missing=False)
    key("Right", (15, 14))
    key("Up", (15, 14))
    key("Down", (15, 14))
    key("Right", (16, 14))
    key("Right", (17, 14))
    load("tc-5-cave-b3", 41, 24, missing=False)
    ladder("Up", "tc-5-cave-b4", 40, 22)
    ladder("Up", "tc-5-cave-b3", 41, 24)
    snapshot("17-seafoam-b3-ladder")
    for x in (8, 9):
        load("tc-5-cave-b4", x, 11, missing=False)
        key("Down", (x, 12))
        key("Down", (x, 13))
        key("Up", (x, 12))
        key("Up", (x, 11))
    key("Right", (10, 11))
    key("Down", (10, 11))
    snapshot("18-seafoam-b4-stairs")
    def gate(direction, lane, turn_back=False):
        nonlocal area
        # Enter one tile, then hold a direction through the real room until the field returns.
        northbound = direction == "Up"
        key(direction, (57 + lane, 6) if northbound else (16 + lane, 29))
        page.wait_for_function("qa.room === 'gateNorth' && qa.feet !== null", timeout=3000)
        assert page.evaluate("qa.feet") == [4 + lane, 6 if northbound else 2]
        if lane == 1 and northbound and not turn_back:
            snapshot("19-goldenrod-gate")
        up = northbound != turn_back
        area = maps["jh-r35" if up else "jh-goldenrod"]
        exit_dir = "Up" if up else "Down"
        page.keyboard.down("Arrow" + exit_dir)
        try:
            page.wait_for_function("!qa.room", timeout=3500)
        finally:
            page.keyboard.up("Arrow" + exit_dir)
        assert where() == ((16 + lane, 28) if up else (57 + lane, 7)), (lane, where())
        assert page.evaluate("qa.positions.at(-1).dir") == exit_dir.lower()
        assert page.evaluate("!qa.battles.length")
        print("GATE", direction, lane, "->", exit_dir, area["id"], where())

    for lane in range(3):
        load("jh-goldenrod", 57 + lane, 7, missing=False)
        if lane == 1:
            gate("Up", lane, turn_back=True)
        gate("Up", lane)
        key("Up", (16 + lane, 27))
        key("Down", (16 + lane, 28))
        if lane == 1:
            gate("Down", lane, turn_back=True)
        gate("Down", lane)
        key("Down", (57 + lane, 8))
    # Reconnect at either saved threshold: stay on the same side, outside the trigger.
    load("jh-goldenrod", 58, 6, missing=False, expected=(58, 7))
    load("jh-r35", 17, 29, missing=False, expected=(17, 28))
    for y in range(27, 20, -1):
        key("Up", (17, y))
    snapshot("20-route35")
    load("jh-r35", 26, 14, missing=False)
    key("Down", (26, 16))
    key("Up", (26, 16))
    snapshot("21-route35-ledge")
    # Restore a save made on the floor before a fountain occupied it.
    load("jh-r35", 13, 4, missing=False, expected=(17, 24))
    # Follow dry main road and safe pond approach past the new furniture.
    load("jh-r35", 17, 17, missing=False)
    for y in range(16, 3, -1):
        key("Up", (17, y))
    key("Up", (17, 4))  # 안내판
    key("Left", (16, 4))
    key("Left", (16, 4))  # 분수
    snapshot("22-route35-plaza")
    key("Right", (17, 4))
    key("Right", (18, 4))
    key("Right", (19, 4))
    key("Up", (19, 4))  # 벤치

    def challenge(start, direction, t_id, quote, sprite):
        load("jh-r35", *start, missing=False)
        page.wait_for_function('(sprite) => qa.layer.includes(sprite)', arg=sprite, timeout=3000)
        key(direction, start)  # 인접 트레이너 칸은 막히지만 전투는 시작하지 않는다.
        page.wait_for_timeout(700)  # 기존 시야 도전 알림이 시작되기 충분한 시간
        assert page.evaluate("!qa.scene && !qa.battles.length")
        page.keyboard.press("z")
        page.wait_for_function('(text) => qa.scene?.text.includes(text)', arg=quote, timeout=2500)
        assert page.evaluate("!qa.battles.length")
        page.keyboard.press("z")
        page.wait_for_function("(trainer) => qa.battles[0] === trainer", arg=t_id, timeout=2500)
        print("Z TRAINER", t_id)

    load("jh-r35", 26, 6, missing=False)
    key("Left", (25, 6))  # 동쪽 트레이너가 정면으로 보고 있어도 자동 도전하지 않는다.
    page.wait_for_timeout(700)
    assert page.evaluate("!qa.scene && !qa.battles.length")
    challenge((25, 6), "Left", "jh-r35-naturalist", "볼비트와 네오비트", "npc-bugcatcher.png")
    challenge((10, 19), "Up", "jh-r35-angler", "한판 어때", "npc-fisherman.png")

    load("jh-r35", 29, 9, missing=False)
    page.wait_for_function('qa.layer.includes("pickup.png")', timeout=3000)
    key("Up", (29, 9))
    snapshot("23-route35-pickup")
    page.keyboard.press("z")
    page.wait_for_function('qa.scene?.text.includes("슈퍼볼") && qa.pickups[0] === "r35-meadow-supply"', timeout=2500)
    print("Z PICKUP", page.evaluate("qa.scene.text"))
    page.keyboard.press("z")
    key("Up", (29, 8))
    load("jh-r35", 29, 9, missing=False, taken=True)
    key("Up", (29, 8))  # 서버가 주운 기록을 알려 주면 재접속해도 안 생긴다
    assert page.evaluate("!qa.pickups.length")
    assert not errors, errors
    print("PASS:", OUT)


def main():
    if not __debug__:
        raise RuntimeError("Run without -O; test assertions must be enabled.")
    maps = {m["id"]: m for m in json.loads((ASSETS / "world.json").read_text(encoding="utf8"))["maps"]}
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as build:
        subprocess.run(["node", "build.mjs", build], cwd=HERE, check=True)

        def handler(*args, **kwargs):
            return LocalAssets(*args, directory=build, **kwargs)

        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with pw.chromium.launch(executable_path=os.getenv("KANT_QA_CHROMIUM"), headless=True) as browser:
                    print("Chromium", browser.version)
                    page = browser.new_page(viewport={"width": 480, "height": 380})
                    verify(page, f"http://127.0.0.1:{server.server_port}", maps)
            finally:
                server.shutdown()


if __name__ == "__main__":
    main()
