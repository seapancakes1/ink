# ink

Draws 3D models as line drawings in the browser, with [three.js](https://threejs.org). It's the renderer behind the
Gaggia espresso machine and the cars on [michaelboyd.works](https://michaelboyd.works).

![The example taken apart: a box, a vase lifted off it, a drum, a red road and a dashed floor, drawn in lines](example/example.png)

Every part is a fill the colour of the background, which hides what's behind it, with its edges drawn as lines on top.
A sharp crease is always drawn. An edge across a curved surface is drawn only on the outline, so a cylinder shows its
outline from any angle. Lines keep the same width on screen at any size.

The model sways slowly, and you can drag it to turn it. A button takes it apart, and parts get labels with leader lines.
Words in the text can be tied to parts: pointing at either lights both. It draws only while it's on screen.

## Files

- `ink.js`: the renderer, one ES module with no build step and no dependencies of its own
- `ink.css`: styles for the figure, labels, button and linked words
- `example/`: a working page

## Try the example

ES modules don't load from `file://`, so serve the folder over http:

```sh
python3 -m http.server
```

Then open <http://localhost:8000/example/>. Add `?apart` to start it taken apart, or `?lit=vase` to light the vase.

## Use it

Add the markup:

```html
<link rel="stylesheet" href="ink.css">

<figure class="post-scene" data-scene>
  <canvas class="scene-canvas"></canvas>
  <svg class="scene-leaders" aria-hidden="true"></svg>
  <div class="scene-labels" aria-hidden="true"></div>
  <button class="scene-toggle" type="button" aria-pressed="false">explode</button>
</figure>

<p>The <span class="post-part" data-part="lamp">lamp</span> lights its part.</p>
```

Then build the model:

```js
import { boot, createStage } from './ink.js';

const figure = document.querySelector('.post-scene[data-scene]');
boot(figure, (THREE) => {
  const stage = createStage(THREE, figure, { autoClip: true });
  const { box, cylinder } = stage.shapes;
  new stage.Part('body').add(box(-5, 0, -5, 5, 4, 5)).finish();
  new stage.Part('lamp', { explode: [0, 4, 0] }).add(cylinder(1, 2, { at: [0, 4, 0] })).finish();
  stage.link('lamp', { label: 'the lamp' });
  stage.fit();
});
```

`boot` waits until the figure is near the screen, then loads three.js and checks for WebGL2. If either fails, it hides
the figure and turns the linked words back into plain text. By default three.js r187 loads from jsDelivr. To use your
own copy, pass `boot(figure, start, { url: '/path/to/three.module.min.js' })`.

`part.add()` takes any three.js `BufferGeometry` as well as the built-in shapes (`box`, `cylinder`, `lathe`, `tube`,
`prismY`, `roundRect` and others), so a loaded model can be drawn too. Models are in centimetres by default. For other
units, set the `units` option.

## Reference

The full API is documented in the comment at the top of [`ink.js`](ink.js): every `createStage` option and its default,
parts and their inks, labels, lighting, taking a model apart, framing, events, picking, and cleaning up.

## License

[MIT](LICENSE)
