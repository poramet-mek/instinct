# 3D assets made on this machine

Read this with the Art asset playbook when the asset is a 3D model, a rig or a clip. It adds to the playbook's steps. `ASSET` below is `node <instinct skill folder>/scripts/asset3d/asset.mjs`. It works the same from every agent.

## Tools

1. Run `ASSET doctor`. It finds Blender and prints the graphics card. Plan from the card it prints, not from what a handoff or a brief says the machine is.
2. No Blender: tell the operator the size, about 1 GB unpacked, and after a go take the portable LTS zip from `https://download.blender.org/release/`, check it against the `.sha256` file beside it, and unpack it in `~/.instinct/tools/`. Nothing is installed in the system, and deleting the folder removes it.
3. Build with a Python script that Blender runs without a window: `ASSET run build.py -- <arguments>`. The script is the editable source. Keep it with the project, start it from an empty scene, fix the random seed, and let one run write the `.blend` and the `.glb`. Use a Blender MCP server only when the operator already runs one and wants to watch.
4. A local image-to-3D model is a large download with its own license. Before proposing one, read its current license for commercial use, for its limits by country, and for each part it depends on, and its video memory need. Some forbid use in whole regions, and a game on the public web reaches every region. Tell the operator all of it with the size, and wait for a go. Do not use a paid cloud service unless the operator names it.

## Spec

Write the numbers of the playbook's steps 1 and 2 as `spec.json` beside the source. `inspect` compares the result with it. Every key is optional:

```json
{
  "id": "WPN_001", "type": "weapon",
  "height_m": 1.1, "height_tolerance": 0.03, "on_ground": false,
  "min_triangles": 500, "max_triangles": 5000, "max_materials": 3, "max_draw_calls": 3,
  "max_texture_px": 1024, "max_file_mb": 2, "max_open_edges": 0,
  "bones": ["Hips"], "clips": ["Idle"]
}
```

`height_tolerance` is a share of the height: 0.03 is 3 percent. `"type": "character"` adds a close view of the face, and `"face_at"` moves it: 0.92 is 92 percent of the way up, a slime's face is nearer 0.4. `"size_without": ["Sword"]` leaves a held mesh out of the size and the framing, by its mesh name. Do not raise a limit to turn a check green. Fix the asset, or ask.

## Concept image

Get the look approved as a picture first. It costs far less than a model.

| Agent | Makes images | How |
|---|---|---|
| Codex | yes | `$imagegen` in the prompt |
| Antigravity | yes | ask in the prompt: "use your own image generation tool, not code" |
| Grok | yes | the same sentence, or `/imagine` |
| Claude Code | no | hand it to one of the others, or use a picture the operator gives |

Ask for one asset, whole, straight front view, plain background, no text, and for a character an A-pose with empty hands. Then ask for the side and the back with the approved front as the reference. Some tools save the picture in their own folder, so copy it beside the source. Check the file that comes back: which way up it is, that nothing is cut off, and its real format, which can differ from its extension. An image model drops details between views, so write down which picture decides.

Take the shape from the picture by measuring, not by eye. A trial that typed the outline of an ornate sword by eye passed every number and looked nothing like the picture. The same picture through `relief` matched it on the first run. For what `relief` cannot make, list each part's height and width as a share of the whole before modeling.

## The way to build each type

| Type | Start from | Watch for |
|---|---|---|
| Flat and ornate: sword, shield, axe, key, emblem, ornament, wing | `ASSET relief`, see below | Origin where the hand holds it. Thickness seen from the side. |
| Round or boxy: chest, potion, barrel, staff | A script: lathed profiles, boxes, bevels. Its ornaments from `relief`. | Both sides look finished |
| Crystal, rock, tree, plant | A script with a seed, to get a family of variations | A few shared meshes and one material, because many are on screen |
| Slime, golem, blob or hard-surface monster | A script: one main form, then parts. A slime is one soft body with a face. | Reads from above among thirty others. Moves with few bones or shape keys. |
| Animal, four legs | A rigged base with a clear license, reshaped. A script alone gives a stiff body. | Shoulder, hip and spine bends |
| Human character | Simple forms with the front and back concept laid on them, or a VRoid export the operator makes. | See below |
| Building, arena, ruins, dungeon | Modular pieces on one grid, then a layout script | Doors and steps to character scale. The play area stays clear and readable from the game's camera. |
| Elemental effect | Usually the engine's particles and shaders, not a model | Goes to **Game design** for timing |

**Relief.** `ASSET relief concept.png --out model.glb --height 1.05 --origin 0.15 --thickness 0:0.045,0.3:0.055,0.42:0.014,1:0.01` traces the outline, gives it a rounded thickness on both sides, and lays the picture on it as the texture. Each thickness mark is a share of the height from the bottom, then meters. The picture needs one plain background, a margin, a straight front view, and light painted softly. It suits what is seen mostly from the front and what is thin. Read the side view: a part that should stand out, such as a gem, may need its own mesh on top. The `.blend` beside the result is there for more work, and the command with its arguments belongs in the build script.

**A human character.** In a trial this order gave a hero that reads well at game distance:

1. Concept images: the front in an A-pose, then the back made with the front as its reference, then a bald front view of the face alone. Compare the pictures for the same outfit and the same height of each part.
2. Build the head, body, sleeves, coat, cape and boots as separate simple forms, with sizes measured from the pictures. Take hands from a base body with a clear license, because hands by script look wrong.
3. Lay the front picture on the front half and the back picture on the back half. Remove the ink outline from the texture first, or it smears along the side seams. Paint the sides and the soles, which no picture shows.
4. Lay the bald face on a smooth head, so no hair is painted on the skin. Build the hair as tapered locks along curves, few and large, from more than one crown point. Many equal spikes look like a helmet from the side.
5. Build raised parts, such as a gem, a buckle, a shoulder plate and the sword, as their own meshes. Give a cape, a long coat and long hair their own bones, or a raised leg cuts through them.

Say before starting what this does not reach: a face for close-ups with blinks and expressions, crisp cloth up close, and hair of commercial quality. For those the operator makes the head and hair in VRoid Studio, which needs a person at the window, or an artist finishes them. Name exactly what to set and export. Check a base's license at its own source. A copy on another site proves nothing, and a sample avatar is not free because it is a sample. When only a base with a different design is available, use it to prove the pipeline and call it a base, not the character.

**Anime look.** The model carries flat, clean colors, painted shadows where they never change, and smooth normals. The steps of light, the outline and the rim light belong to the game's shader. A `.glb` does not carry a toon shader, so a plain render looks more like plastic than the game will. Capture it with the game's own shader before judging the style.

## Make it, look, fix

1. Block out the main forms only. Run `ASSET inspect model.glb --spec spec.json --out <dir>`, open `sheet.png`, and put it next to the concept. Fix the proportions now.
2. Add the second forms, then the details that can be seen at game distance. Inspect after each. Write the two or three worst differences from the concept before each round, and fix those. Stop when a round changes nothing you can see from the game's camera and close up, or after five rounds, and report what is left.
3. Look for what numbers cannot show: parts that float or cut through each other, a flat side view, a melted detail, one material that looks like another, a silhouette that disappears from above.
4. Rig: apply the scale first, keep at most four bones on a vertex, and use the bone names of the engine's humanoid. `inspect` renders each clip as a strip of six frames, `clip-<name>.png`. Render the widest bends of the shoulder, elbow, hip and knee with a script of your own, and open them. The usual failures are cloth cut by a leg and a shoulder that folds flat. A clip from a library needs its license recorded and its bones mapped.
5. Lower levels of detail come from the finished model. Inspect each one, at the distance where it is used.

`inspect` exits with an error when a check fails. It measures the exported file, so inspect the `.glb` and not only the `.blend`. An open edge is a note, because cloth and hair cards have them. For a solid object set `max_open_edges` to 0.

## In the browser

`ASSET view model.glb` serves a viewer with orbit, wireframe, light, background, clips, a top-down view, and the triangle, draw call, material and texture counts. It loads three.js from a public address, so it needs the network. `?view=game&clip=Idle` in the address sets the view and starts a clip, and the page sets `data-ready` on its body when it can be captured. Open it, or drive it, and capture it once, with the capture saved in the work folder. It proves that the file loads in a browser. It does not prove the game: that is step 7 of the playbook, with the game's engine, shader, camera and number of copies on screen.
