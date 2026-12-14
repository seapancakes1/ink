// One of each kind of line, labels with leaders, parts that come apart and words that light them.
// It also writes what it built into pre.status, for a headless check: chrome --headless --dump-dom <url>.

import { boot, createStage } from '../ink.js';

const params = new URLSearchParams(location.search);
const status = document.querySelector('.status');
const log = (message) => { status.textContent += message + '\n'; };
addEventListener('error', (event) => log('error: ' + event.message));
addEventListener('unhandledrejection', (event) => log('rejection: ' + (event.reason?.message || event.reason)));

const figure = document.querySelector('.post-scene[data-scene]');

function build(stage) {
  const { box, cylinder, lathe, roundRect } = stage.shapes;
  const dashed = stage.ink.material({ opacity: 0.35, dash: 0.6 });

  // A box: its creases are always drawn. A part can carry a second ink, here a dashed diagonal.
  const body = new stage.Part('body');
  body.add(box(-8, 0, -6, 8, 10, 6));
  body.line([[-7, 10.01, -5], [7, 10.01, 5]], { ink: dashed });
  body.finish();

  // A turned vase: a curved surface, drawn as its outline from any angle. explode is where it goes when taken apart.
  const vase = new stage.Part('vase', { explode: [0, 9, 0], delay: 0.1, anchor: [3.6, 16, 0] });
  vase.add(lathe([[0, 10], [3, 10], [4.4, 12.5], [3.6, 17], [2, 20.5], [2.7, 22.5], [0, 22.5]], { segments: 48 }));
  vase.finish();

  const drum = new stage.Part('drum', { explode: [9, 0, 0], delay: 0.05, dash: params.has('dash') ? 0.5 : 0 });
  drum.add(cylinder(3, 7, { at: [13, 0, 0], segments: 40 }));
  drum.finish();

  // A polyline in its own colour that doesn't light up.
  const route = [];
  for (let k = 0; k <= 48; k++) {
    const a = -0.4 + (k / 48) * Math.PI * 1.4;
    route.push([Math.cos(a) * 19, 0, Math.sin(a) * 15]);
  }
  new stage.Part('road', { color: 0xd83a2e, lights: false }).line(route, { kind: 0 }).finish();

  // Lines outside any part, straight into the model.
  const floor = stage.ink.segments();
  stage.ink.polylineInto(floor, roundRect(-22, -17, 22, 17, 2, 4).map(([x, z]) => [x, 0, z]), { closed: true });
  stage.ink.mesh(floor, stage.ink.material({ opacity: 0.35, dash: 0.35 }));

  const lamp = stage.glow(0xff5a1f, { size: 2.4, opacity: 0.55 });
  lamp.position.set(0, 5, 6.3);
  body.group.add(lamp);

  stage.link('vase', { label: 'turned vase' }); // lit by <span class="post-part" data-part="vase">, labelled when apart
  stage.link('drum', { label: 'drum' });
  stage.label('road', 'red road', { at: route[30], show: 'always' });
  return stage.fit();
}

boot(figure, (THREE) => {
  log('three r' + THREE.REVISION);
  const stage = createStage(THREE, figure);
  window.stage = stage; // to try things in the console
  build(stage);
  if (params.has('apart')) stage.setExplode(true);
  if (params.has('lit')) stage.setLit(params.get('lit'));
  log(`parts ${stage.parts.map((p) => p.id).join(' ')}; labels ${[...stage.labels.keys()].join(' ')}`);
});
