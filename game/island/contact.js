// Drop shadows, as in Photoshop or Affinity: the whole silhouette of each piece, tinted, spread,
// blurred and offset along an angle, multiplied onto the ground under every piece. The filter
// runs on each shadow by itself (so neighbours never fuse into one shape) and the layer lays them
// together at one opacity.
window.CONTACT = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const PAD = 80; // room around each shadow for spread and blur

  function install(layer) {
    if (!document.getElementById('contact-f')) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', 0); svg.setAttribute('height', 0);
      svg.style.position = 'absolute';
      svg.innerHTML = `<filter id="contact-f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feMorphology id="contact-grow" in="SourceAlpha" operator="dilate" radius="0" result="grown"/>
        <feFlood id="contact-color" flood-color="rgb(172, 112, 66)"/><feComposite in2="grown" operator="in"/>
        <feGaussianBlur id="contact-blur" stdDeviation="6"/>
        <feComponentTransfer><feFuncA id="contact-hard" type="linear" slope="1" intercept="0"/></feComponentTransfer>
      </filter>`;
      document.body.append(svg);
    }
    layer.classList.add('contact-layer');
    if (!document.getElementById('contact-css')) {
      const st = document.createElement('style');
      st.id = 'contact-css';
      st.textContent = `.contact-layer { mix-blend-mode: multiply; opacity: var(--contact-op, .3);
          transform: translate(var(--contact-x, 0px), var(--contact-y, 0px)); pointer-events: none; }
        .contact-layer > div { position: absolute; width: 0; height: 0; }
        .contact-layer .shape { position: absolute; filter: url(#contact-f);
          --on: min(1, var(--contact-trim, 0) * 1000);
          --line: calc(${PAD}px * var(--on) + var(--hpx) * var(--contact-trim, 0));
          --ramp: calc(var(--hpx) * (1 - var(--contact-trim, 0)) * var(--contact-fade, .15) * var(--on));
          -webkit-mask-image: linear-gradient(to bottom, transparent var(--line), #000 calc(var(--line) + var(--ramp)));
          mask-image: linear-gradient(to bottom, transparent var(--line), #000 calc(var(--line) + var(--ramp))); }
        .contact-layer .cut { position: absolute; max-width: none; transform: scaleX(var(--fx, 1)); }`;
      document.head.append(st);
    }
  }

  // Photoshop's controls. angle: where the light comes from, in degrees (120 = upper left, so the
  // shadow falls down and to the right). distance: px the shadow moves away from the light.
  // spread: px the silhouette grows. size: blur in px. hard: 1 = normal soft edge, higher = crisper.
  // trim: share of each piece's height, from its top down, that casts no shadow. fade: the shadow
  // fades in below that line over this share of what remains (15% = the top 15% of the rest).
  function set(layer, { opacity, angle, distance, spread, size, hard = 1, color = '#ac7042', trim = 0, fade = 15 }) {
    layer.style.setProperty('--contact-trim', trim / 100);
    layer.style.setProperty('--contact-fade', fade / 100);
    const a = (angle * Math.PI) / 180;
    layer.style.setProperty('--contact-op', opacity);
    layer.style.setProperty('--contact-x', `${(-Math.cos(a) * distance).toFixed(2)}px`);
    layer.style.setProperty('--contact-y', `${(Math.sin(a) * distance).toFixed(2)}px`);
    document.getElementById('contact-grow').setAttribute('radius', spread);
    document.getElementById('contact-blur').setAttribute('stdDeviation', size);
    document.getElementById('contact-color').setAttribute('flood-color', color);
    const f = document.getElementById('contact-hard');
    f.setAttribute('slope', hard);
    f.setAttribute('intercept', (0.5 - 0.5 * hard).toFixed(3));
  }

  // A drop shadow for a piece standing on ground point (x, y). box is where the piece's image
  // sits relative to that point: { left, top, width, height, flip }.
  function add(layer, x, y, box, src) {
    const L = +box.left, T = +box.top, W = +box.width, H = +box.height;
    const d = document.createElement('div');
    d.style.cssText = `left:${x}px;top:${y}px`;
    const shape = document.createElement('div');
    shape.className = 'shape';
    shape.style.cssText = `left:${L - PAD}px;top:${T - PAD}px;width:${W + 2 * PAD}px;height:${H + 2 * PAD}px;--hpx:${H}px`;
    const img = new Image();
    img.alt = ''; img.className = 'cut'; img.src = src;
    img.style.cssText = `left:${PAD}px;top:${PAD}px;width:${W}px`;
    if (box.flip) img.style.setProperty('--fx', -1);
    shape.append(img); d.append(shape);
    layer.append(d);
  }

  return { install, set, add };
})();
