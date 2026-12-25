# Body model

`body.bin` is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The licence covers this model only, not the app's code.

It is adapted from:

- [Gymmetry muscle map model](https://github.com/kalibismail/gymmetry-muscle-model), CC BY-SA 4.0, commit `bd78e29`
- [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) by Gauthier Kervyn, CC BY-SA 4.0
- [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html), The Database Center for Life Science, CC BY-SA 2.1 Japan

## Changes

`scripts/one/lifter.py` and `scripts/body-rig/export.py` make these from Gymmetry's `muscles.glb`:

- Joined its regions into twelve muscle groups, all in one mesh
- Removed the bones, the skull's inner side and the serratus anterior
- Closed the wrists, and evened out ragged borders between muscles
- Added a solid core, generated from the muscles, under them
- Worked out how open each point is to the light
- Converted it to a compact binary format
- Skinned it to a 25-bone skeleton of our own, hands included, so it can move

Rebuild with Blender: `-b --factory-startup --python scripts/body-rig/export.py -- path/to/muscles.glb`. The skeleton it weighs the mesh by is `rig.json`.

`rig.json` (the skeleton) and the exercise clips, which are pose code in `src/lib/motion/`, are our own work.
