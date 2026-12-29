(() => {
  'use strict';
  // 用空格分隔完整表情，保留肤色、国旗和连字符组合。
  const groups = [
    ['旅行', '✈️ 🚆 🚄 🚇 🚙 🚌 🚲 ⛵ 🚢 🚀 🎡 🎢 🗺️ 🧳 🧭 📍 🏔️ 🏕️ 🏝️ 🗼 🏙️ 🌉 📷 🇨🇳'],
    ['动物', '🐈 🐈‍⬛ 🐱 😸 🐾 🐶 🐕 🐰 🐹 🐿️ 🦊 🐻 🐼 🐨 🐵 🦁 🦌 🦢 🦆 🐧 🐬 🐳 🦋 🐝'],
    ['电影音乐', '🎤 🎧 🎵 🎶 🎼 🎹 🎸 🎷 🎺 🎻 🥁 🪩 🎬 🎥 🎞️ 📽️ 📺 🍿 🎟️ 🎭 🎮 🎨 🎪 🎆'],
    ['美食', '🍲 🍜 🍝 🍛 🍚 🍣 🍤 🥟 🥢 🍢 🍗 🥩 🍔 🍟 🍕 🥐 🍰 🎂 🍩 🍦 🍓 ☕ 🧋 🍻'],
    ['自然', '☀️ 🌤️ ☁️ 🌧️ 🌈 ❄️ 🌙 ⭐ ✨ 🌌 🌅 🌄 🌊 🌸 🌷 🌹 🌻 💐 🌱 🌿 🍀 🌳 🍁 🍂'],
    ['心情', '😊 😄 😂 🥹 😍 🥰 😘 🤩 😎 🥳 😭 🤗 ❤️ 🧡 💛 💚 💙 💜 💕 💖 🫶 👍🏽 ✌🏻 👩‍🎓']
  ];

  window.initEmojiPicker = (input, onInsert) => {
    const quick = document.getElementById('emojiQuick');
    const dialog = document.createElement('dialog');
    dialog.id = 'emojiDialog';
    dialog.setAttribute('aria-labelledby', 'emojiHeading');
    dialog.innerHTML = `
      <h3 id="emojiHeading">添加表情
        <button type="button" class="icon" id="emojiClose" aria-label="关闭表情面板">
          <svg class="i" aria-hidden="true"><use href="#i-X"></use></svg>
        </button>
      </h3>
      <div id="emojiGroups" role="group" aria-label="表情分类"></div>
      <div id="emojiGrid" role="group"></div>`;
    document.body.append(dialog);
    const categories = dialog.querySelector('#emojiGroups');
    const grid = dialog.querySelector('#emojiGrid');
    const button = (text, click) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.onclick = click;
      return b;
    };
    function choices(symbols) {
      return symbols.split(' ').map(symbol => {
        const b = button(symbol, () => {
          if (dialog.open) dialog.close();
          onInsert(symbol);
        });
        b.dataset.emoji = symbol;
        b.setAttribute('aria-controls', input.id);
        return b;
      });
    }
    function selectGroup(i) {
      const [label, symbols] = groups[i];
      Array.from(categories.children).forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      grid.setAttribute('aria-label', label);
      grid.replaceChildren(...choices(symbols));
    }
    groups.forEach(([label], i) => categories.append(button(label, () => selectGroup(i))));
    selectGroup(0);
    const more = button('更多', () => {
      dialog.showModal();
      categories.querySelector('[aria-pressed=true]').focus();
    });
    more.id = 'emojiMore';
    more.setAttribute('aria-haspopup', 'dialog');
    more.setAttribute('aria-controls', dialog.id);
    more.setAttribute('aria-label', '更多表情');
    quick.setAttribute('role', 'group');
    quick.setAttribute('aria-label', '常用表情');
    quick.replaceChildren(...choices('✈️ 🐈 🎤 ❤️ ✨'), more);
    dialog.querySelector('#emojiClose').onclick = () => dialog.close();
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    };
    // Enter 和空格使用按钮的原生激活行为，Esc 由 dialog 处理。
    grid.onkeydown = e => {
      const delta = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-6, ArrowDown:6}[e.key];
      if (!delta) return;
      e.preventDefault();
      grid.children[Array.from(grid.children).indexOf(e.target) + delta]?.focus();
    };
  };
})();
