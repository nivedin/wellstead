// How far each clip's hands and feet fall short of where its poses put them, over the rep, and where:
//
//   npx tsx scripts/body-reach.ts [clip id ...]
//
// A free barbell or dumbbell then comes to the hands, so a shortfall there is a looks question; a foot,
// or a hand on a fixed bar or a bar carried on the body, must reach (the tests insist).
import { clips, poseAt } from '../src/lib/motion/clips';
import { createPoser } from '../src/lib/motion/solver';
const poser = createPoser();
const only = process.argv.slice(2);
for (const clip of clips) {
  if (only.length && !only.includes(clip.id)) continue;
  const worst = [0, 0, 0, 0];
  let where = ['', '', '', ''];
  for (let n = 0; n <= 20; n++) {
    poser.solve(clip, poseAt(clip, n / 20));
    poser.short.forEach((v, i) => { if (v > worst[i]) { worst[i] = v; where[i] = (n / 20).toFixed(2); } });
  }
  const flag = worst.some((v) => v > 0.01) ? '  <<' : '';
  console.log(clip.id.padEnd(26), `legs ${(worst[0] * 100).toFixed(1)}/${(worst[1] * 100).toFixed(1)} cm @${where[0]}/${where[1]}`, `arms ${(worst[2] * 100).toFixed(1)}/${(worst[3] * 100).toFixed(1)} cm @${where[2]}/${where[3]}${flag}`);
}
