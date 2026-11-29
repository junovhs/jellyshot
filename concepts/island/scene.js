// Draws a hand-built scene (scenes/*.js) from the cut sprites. Each piece stands on its ground
// point and is ordered by its depth (z, else y), so pieces nearer the bottom draw in front.
window.SCENE = (() => {
  const sprites = {};
  for (const s of [...(window.FOLIAGE_SPRITES || []), ...(window.PROP_SPRITES || [])]) sprites[s.id] = s;
  const dir = (s) => (s.kind === 'prop' ? 'assets/props' : 'assets/foliage');

  // Returns one element per item, in item order, so an editor can find them again.
  // Contact shadows (each piece's own bottom slice, see contact.js) go into shadowLayer.
  function render(layer, items, base = '', shadowLayer = null) {
    layer.replaceChildren();
    if (shadowLayer) shadowLayer.replaceChildren();
    return items.map((it, i) => {
      const s = sprites[it.id];
      const k = it.w / s.w;
      const el = document.createElement('div');
      el.className = 'piece';
      el.dataset.index = i;
      el.style.cssText = `left:${it.x}px;top:${it.y}px;z-index:${Math.round(1000 + (it.z ?? it.y))}`;
      const img = new Image();
      img.src = `${base}${dir(s)}/${s.id}.webp`;
      img.alt = '';
      img.draggable = false;
      const bx = it.flip ? s.w - s.bx : s.bx;
      img.style.cssText = `left:${(-bx * k).toFixed(1)}px;top:${(-s.by * k).toFixed(1)}px;width:${it.w}px;${it.flip ? 'transform:scaleX(-1)' : ''}`;
      el.append(img);
      layer.append(el);
      if (shadowLayer && !it.noShadow) {
        CONTACT.add(shadowLayer, it.x, it.y, { left: (-bx * k).toFixed(1), top: (-s.by * k).toFixed(1), width: it.w, height: (s.h * k).toFixed(1), flip: it.flip }, img.src);
      }
      return el;
    });
  }
  return { sprites, render };
})();
