// Choosing a file from the library, and cropping or turning a picture before it is uploaded.
(() => {
  const t = window.ittcText;
  const make = (tag, props = {}, ...inside) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...inside);
    return node;
  };
  const button = (text, look, onclick) => make('button', { type: 'button', className: look, textContent: text, onclick });
  const dialog = (title, look) => {
    const box = make('dialog', { className: `sheet ${look}` });
    box.setAttribute('aria-label', title);
    box.append(make('header', {}, make('h2', { textContent: title }), button(t('Close'), 'link', () => box.close())));
    box.addEventListener('close', () => box.remove());
    document.body.append(box);
    box.showModal();
    return box;
  };

  /** Shows the library's pictures or PDFs ("" is both), and gives the one chosen to then(). */
  const choose = (type, then) => {
    const box = dialog(t('Choose from the library'), 'library');
    const find = make('input', { type: 'search', placeholder: t('File name, or where it is used'), maxLength: 80 });
    find.setAttribute('aria-label', t('Search'));
    const list = make('div', { className: 'choices' });
    box.append(find, list);
    let turn = 0;
    const load = async (page) => {
      const mine = ++turn;
      let html = `<p>${t('The library could not be opened. Check the internet and try again.')}</p>`;
      try {
        const answer = await fetch(`${document.body.dataset.files}?${new URLSearchParams({ show: type, q: find.value, page })}`, { headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, application/json' } });
        if (answer.ok && !answer.redirected) html = await answer.text();
      } catch {}
      if (mine !== turn) return;
      list.querySelector('[data-more]')?.remove();
      if (page === 1) list.innerHTML = html;
      else list.insertAdjacentHTML('beforeend', html);
    };
    let wait = 0;
    find.addEventListener('input', () => {
      clearTimeout(wait);
      wait = setTimeout(load, 250, 1);
    });
    list.addEventListener('click', (e) => {
      const more = e.target.closest('[data-more]');
      if (more) return void load(Number(more.dataset.more));
      const file = e.target.closest('[data-path]');
      if (!file) return;
      box.close();
      then({ ...file.dataset });
    });
    load(1);
  };

  window.ittcChoose = choose;

  const SHAPES = [[t('Free'), 0], [t('Wide 16:9'), 16 / 9], [t('4:3'), 4 / 3], [t('Square'), 1]];

  /** Shows a picture to crop and turn, and gives the new file to then(). */
  const crop = async (file, then) => {
    let picture;
    try {
      picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      alert(t('The picture could not be opened. Use another one.'));
      return;
    }
    const box = dialog(t('Crop or rotate the picture'), 'crop');
    const view = make('canvas');
    const frame = make('div', { className: 'frame', tabIndex: 0 });
    frame.setAttribute('role', 'group');
    frame.setAttribute('aria-label', t('The part to keep. Move it with the arrows, resize it with Shift and the arrows.'));
    ['nw', 'ne', 'sw', 'se'].forEach((corner) => frame.append(make('i', { className: corner })));
    const stage = make('div', { className: 'stage' }, view, frame);
    let shape = 0;
    // What stays, as parts of the turned picture: 0 to 1.
    let part;

    const draw = () => {
      Object.assign(frame.style, { left: `${part.x * 100}%`, top: `${part.y * 100}%`, width: `${part.w * 100}%`, height: `${part.h * 100}%` });
    };
    const whole = () => {
      const wide = view.width / view.height;
      const w = shape ? Math.min(1, shape / wide) : 1;
      const h = shape ? Math.min(1, wide / shape) : 1;
      part = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
      draw();
    };
    const paint = (from, turned) => {
      const scale = Math.min(1, 2600 / Math.max(from.width, from.height));
      const [w, h] = [Math.round(from.width * scale), Math.round(from.height * scale)];
      const next = make('canvas', { width: turned ? h : w, height: turned ? w : h });
      const pen = next.getContext('2d');
      pen.translate(next.width / 2, next.height / 2);
      pen.rotate((turned * Math.PI) / 2);
      pen.drawImage(from, -w / 2, -h / 2, w, h);
      view.width = next.width;
      view.height = next.height;
      view.getContext('2d').drawImage(next, 0, 0);
      stage.style.setProperty('--wide', view.width / view.height);
      whole();
    };

    /** Moves the frame's right and bottom (or, from another corner, the others) and keeps its shape. */
    const size = (start, corner, dx, dy) => {
      const west = corner.includes('w');
      const north = corner.includes('n');
      const right = start.x + start.w;
      const bottom = start.y + start.h;
      const roomW = west ? right : 1 - start.x;
      const roomH = north ? bottom : 1 - start.y;
      let w = Math.min(roomW, Math.max(0.05, start.w + (west ? -dx : dx)));
      let h = Math.min(roomH, Math.max(0.05, start.h + (north ? -dy : dy)));
      if (shape) {
        const ratio = shape / (view.width / view.height);
        w = Math.min(w, roomH * ratio);
        h = w / ratio;
      }
      part = { x: west ? right - w : start.x, y: north ? bottom - h : start.y, w, h };
      draw();
    };
    const shift = (start, dx, dy) => {
      part = { ...start, x: Math.min(1 - start.w, Math.max(0, start.x + dx)), y: Math.min(1 - start.h, Math.max(0, start.y + dy)) };
      draw();
    };
    frame.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      frame.focus();
      frame.setPointerCapture(e.pointerId);
      const corner = e.target === frame ? '' : e.target.className;
      const start = { ...part };
      const room = stage.getBoundingClientRect();
      frame.onpointermove = (m) => {
        const dx = (m.clientX - e.clientX) / room.width;
        const dy = (m.clientY - e.clientY) / room.height;
        corner ? size(start, corner, dx, dy) : shift(start, dx, dy);
      };
      frame.onpointerup = frame.onpointercancel = () => (frame.onpointermove = null);
    });
    frame.addEventListener('keydown', (e) => {
      const [dx, dy] = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key] ?? [];
      if (dx === undefined) return;
      e.preventDefault();
      if (!e.shiftKey) shift(part, dx, dy);
      else size(part, 'se', shape ? dx + dy : dx, dy);
    });

    const shapes = SHAPES.map(([name, value]) => button(name, '', (e) => {
      shape = value;
      shapes.forEach((b) => b.setAttribute('aria-pressed', String(b === e.target)));
      whole();
    }));
    shapes.forEach((b, i) => b.setAttribute('aria-pressed', String(!i)));
    const done = button(t('Done'), 'btn', () => {
      const [x, y, w, h] = [part.x * view.width, part.y * view.height, part.w * view.width, part.h * view.height].map(Math.round);
      const result = make('canvas', { width: Math.max(1, w), height: Math.max(1, h) });
      result.getContext('2d').drawImage(view, x, y, w, h, 0, 0, result.width, result.height);
      done.disabled = true;
      result.toBlob((blob) => {
        box.close();
        if (blob) then(new File([blob], file.name || 'photo', { type: blob.type }));
        else alert(t('The picture could not be cropped. Try again.'));
      }, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.92);
    });
    box.append(
      make('div', { className: 'hold' }, stage),
      make('div', { className: 'row' }, button(t('Turn left'), 'btn line small', () => paint(view, -1)), button(t('Turn right'), 'btn line small', () => paint(view, 1)), make('div', { className: 'tabs' }, ...shapes), done),
    );
    paint(picture, 0);
    frame.focus();
  };

  /** A picture that is on the site already, as a file. */
  const fetched = async (url, name) => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error();
    return new File([await answer.blob()], name || 'photo.webp', { type: 'image/webp' });
  };

  // A form's file fields: the file may come from the device or the library, never from both.
  document.querySelectorAll('input[type=hidden][data-base]').forEach((pick) => {
    const field = pick.closest('.field');
    const input = field.querySelector('input[type=file]');
    const chosen = field.querySelector('[data-chosen]');
    const cropper = field.querySelector('[data-crop]');
    const current = field.querySelector('.now img');
    let shown = '';
    const show = (name) => {
      const file = input.files[0];
      URL.revokeObjectURL(shown);
      shown = file && cropper ? URL.createObjectURL(file) : '';
      const url = shown || (pick.value && cropper ? pick.dataset.base + pick.value : '');
      chosen.replaceChildren(...(url ? [make('img', { src: url, alt: '' })] : []), make('span', { textContent: name || file?.name || t('Chosen from the library') }), button(t('Leave out'), 'link', () => {
        input.value = pick.value = '';
        show();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }));
      chosen.hidden = !file && !pick.value;
      if (cropper) cropper.hidden = chosen.hidden && !current;
    };
    input.addEventListener('change', () => {
      if (input.files.length) pick.value = '';
      show();
    });
    field.querySelector('[data-library]').addEventListener('click', (e) => choose(e.target.dataset.library, (file) => {
      input.value = '';
      pick.value = file.path;
      show(file.name);
      pick.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    cropper?.addEventListener('click', async () => {
      try {
        const file = input.files[0] ?? (await fetched(pick.value ? pick.dataset.base + pick.value : current.src));
        crop(file, (result) => {
          const files = new DataTransfer();
          files.items.add(result);
          input.files = files.files;
          pick.value = '';
          show();
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      } catch {
        alert(t('The picture could not be opened. Try again.'));
      }
    });
    show();
  });

  // An album: a picture from the library, and one of its own cropped or turned.
  const send = async (url, file, more) => {
    try {
      await window.ittcSend(url, file, more);
      location.reload();
    } catch (error) {
      alert(error.message);
    }
  };
  document.querySelector('[data-album]')?.addEventListener('click', ({ target }) => choose('image', (file) => send(target.dataset.album, null, { file_pick: file.path, last: 1 })));
  document.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', async () => {
    try {
      crop(await fetched(b.dataset.src), (file) => send(b.dataset.turn, file));
    } catch {
      alert(t('The picture could not be opened. Try again.'));
    }
  }));

  // The text editor's own button for the library.
  document.addEventListener('trix-initialize', ({ target }) => {
    const group = target.toolbarElement?.querySelector('[data-trix-button-group=file-tools]');
    if (!group || group.querySelector('.from-library')) return;
    const open = button(t('Library'), 'trix-button from-library', () => choose('', (file) => {
      const pdf = file.path.endsWith('.pdf');
      target.editor.insertAttachment(new window.Trix.Attachment({ url: file.url, href: file.url, contentType: pdf ? 'application/pdf' : 'image/webp', filename: file.name, filesize: Number(file.size) }));
    }));
    open.tabIndex = -1;
    group.append(open);
  });
})();
