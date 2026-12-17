"""Run the Goldenrod southern approach in the disposable FieldView harness."""

import check


def verify(page, origin, maps):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    count = 0
    area = "plaza"
    directions = {"Up": (0, -1), "Down": (0, 1), "Left": (-1, 0), "Right": (1, 0)}

    def world(ident, x, y):
        m = maps[ident]
        return [m["x"] + x, m["y"] + y]

    def where():
        x, y = page.evaluate("qa.here()")
        m = maps[area]
        return x - m["x"], y - m["y"]

    def load(ident, x, y):
        nonlocal area
        area = ident
        wx, wy = world(ident, x, y)
        page.goto(f"{origin}/index.html?x={wx}&y={wy}", wait_until="domcontentloaded")
        page.wait_for_function("window.qa && qa.here() && qa.layer.includes('hero')", timeout=15000)
        assert where() == (x, y)

    def hint(expected):
        actual = page.locator(".field-action-hint")
        if expected is None:
            assert actual.count() == 0
        else:
            assert actual.inner_text(timeout=2000) == expected

    def snapshot(name):
        png = page.locator(".field:has(.field-canvas):visible").screenshot()
        (check.OUT / f"{name}.png").write_bytes(png)

    def key(dir, target=None, *, change=None, interior=None):
        nonlocal area, count
        x, y = where()
        dx, dy = directions[dir]
        start = world(area, x + dx, y + dy)
        page.evaluate("qa.positions=[]")
        page.keyboard.down("Arrow" + dir)
        try:
            if target is None:
                page.wait_for_timeout(450)
            else:
                page.wait_for_function("qa.positions.some(p=>p.ms>0)", timeout=2200)
        finally:
            page.keyboard.up("Arrow" + dir)
        count += 1
        if target is None:
            assert where() == (x, y) and not page.evaluate("qa.positions.some(p=>p.ms>0)"), (dir, where())
            return
        if change is not None:
            area = change
        dest = world(area, *target)
        page.wait_for_function(
            "([x,y]) => qa.here()[0]===x && qa.here()[1]===y && qa.positions.at(-1)?.ms===0",
            arg=dest, timeout=3000,
        )
        positions = page.evaluate("qa.positions.filter(p=>p.ms>0).map(p=>[p.x,p.y])")
        assert positions == [start], (start, positions, target)
        if change is not None:
            page.wait_for_timeout(270)
        if interior is not None:
            page.wait_for_function("room=>qa.room===room", arg=interior, timeout=3000)
        else:
            assert not page.evaluate("qa.room")
        assert not page.evaluate("qa.battles.length")

    # Follow the exact reported spot beside the purple shop into the new alley.
    load("plaza", 27, 5)
    snapshot("01-plaza-reported-start")
    key("Up", (27, 4))
    key("Up", (27, 3))
    for x in range(28, 35):
        key("Right", (x, 3))
        if x == 30:
            key("Down")  # Back of the shop is still solid.
            snapshot("02-shop-back-alley")
    key("Up", (34, 2))
    key("Up", (34, 1))
    hint("↑ 금빛시티 남문")
    snapshot("03-goldenrod-stone-arch")
    key("Up", (57, 52), change="jh-goldenrod")
    hint(None)
    key("Up", (57, 51))
    snapshot("04-goldenrod-south-arrival")
    key("Down", (57, 52))
    hint("↓ 광장")
    key("Down", (34, 1), change="plaza")
    hint(None)
    key("Left")  # The western stone pillar blocks.
    key("Down", (34, 2))
    for x in range(33, 26, -1):
        key("Left", (x, 2))
    for y in range(3, 6):
        key("Down", (27, y))

    load("plaza", 35, 2)
    key("Up", (35, 1))
    hint("↑ 금빛시티 남문")
    key("Right")  # The eastern stone pillar blocks.
    key("Up", (58, 52), change="jh-goldenrod")
    key("Up", (58, 51))
    key("Down", (58, 52))
    key("Down", (35, 1), change="plaza")

    load("plaza", 30, 10)
    key("Up", (30, 9), interior="shop")
    assert not errors, errors
    print(f"PASS: {count} movement inputs, both Goldenrod lanes, both directions, shop door and both pillars.")


if __name__ == "__main__":
    check.verify = verify
    check.main()
