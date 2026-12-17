import React from "react";
import { createRoot } from "react-dom/client";
import { mockIPC } from "@tauri-apps/api/mocks";
import { FieldView } from "../../src/FieldView";
import { InteriorView } from "../../src/InteriorView";
import { UiContext } from "../../src/ui";
import { getFieldLoc } from "../../src/fieldLoc";
import { setFieldKeysEnabled } from "../../src/fieldInput";

const params = new URLSearchParams(location.search);
const qa = window.qa = {
  positions: [], moves: [], battles: [], pickups: [], layer: [], scene: null,
  here() {
    const loc = getFieldLoc();
    return loc && [loc.x, loc.y];
  },
};

// Separate URL spaces keep cached sprites from masking the intended 404s.
mockIPC((cmd, args) => {
  switch (cmd) {
    case "get_last_position": return { position: { x: Number(params.get("x")), y: Number(params.get("y")) } };
    case "get_server_url": return location.origin + (params.get("missing") === "1" ? "/missing" : "");
    case "send_position": qa.positions.push(args); return;
    case "field_move":
      qa.moves.push(args);
      if (params.has("deny")) throw "no_badge";
      return { ok: true, byNameKo: "QA", encounter: false };
    case "legendaries_get": return { caught: [] };
    case "trainers_get": return { defeated: [], badges: [] };
    case "pickups_get": return { taken: params.has("taken") ? ["r35-meadow-supply"] : [] };
    case "pickup_take":
      if (args.id !== "r35-meadow-supply") throw "not_found";
      qa.pickups.push(args.id);
      return { ok: true, item: "great-ball", nameKo: "슈퍼볼", qty: 3 };
    case "trainer_start":
      qa.battles.push(args.trainerId);
      return { battle: { active: 0, player: [{ hp: 50 }], enemy: { hp: 45 }, trainer: { id: args.trainerId, nameKo: "QA" } } };
    case "berries_get": return { picked: [], day: 0 };
    case "treasure_get": return { progress: 0 };
    case "rareball_roll": return { ball: null };
    case "wild_start":
    case "field_trainer_start": qa.battles.push(cmd); return {};
    default: return null;
  }
}, { shouldMockEvents: true });

// Keep random encounters out of this isolated walk test.
Math.random = () => 0.9;
const draw = CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
  if (this.canvas.className === "field-canvas") {
    const name = img.src?.split("/").at(-1);
    if (name?.startsWith("hero-")) qa.layer.push("hero");
    if (name === "hero-ethan-walk.png" && qa.room === "gateNorth") {
      // Derive the actual painted feet from InteriorView's 48px hero and 24px tiles.
      qa.feet = [(args[4] + 24) / 24 - 0.5, (args[5] + 45) / 24 - 1];
    }
    if (["npc-fisherman.png", "npc-bugcatcher.png", "pickup.png"].includes(name)) qa.layer.push(name);
    if (name === "bridge-deck.png") qa.layer.push("deck");
    if (img instanceof HTMLCanvasElement) qa.layer.push("fallback");
    if (qa.layer.length > 500) qa.layer.splice(0, 300);
  }
  return draw.call(this, img, ...args);
};

// The application shell would own the dialogue box. Z confirms an active scene;
// all other controls go to the unmodified FieldView keyboard handlers.
function setScene(scene) {
  qa.scene = scene;
  setFieldKeysEnabled(!scene);
}
window.addEventListener("keydown", (e) => {
  if (qa.scene && e.code === "KeyZ") {
    e.preventDefault();
    qa.scene.onAdvance?.();
  }
}, true);
setFieldKeysEnabled(true);
function Host() {
  const [interior, setInterior] = React.useState(null);
  React.useLayoutEffect(() => {
    qa.room = interior?.kind ?? null;
    qa.feet = null;
    setFieldKeysEnabled(!interior && !qa.scene);
  }, [interior]);
  return (
    <UiContext.Provider value={{ trainer: "ethan", owned: [], battle: null, setScene, setBattle: b => qa.battles.push(b), interior, setInterior }}>
      <FieldView visible={!interior} fallbackLabel="loading" />
      <InteriorView visible={!!interior} />
    </UiContext.Provider>
  );
}
createRoot(document.getElementById("root")).render(<Host />);
