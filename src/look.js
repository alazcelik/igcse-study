/* ================= Look & feel settings ================= */
function lookCardHtml(st) {
  const cur = { light: 'calm', dark: 'night' }[st.theme] || st.theme || 'calm';
  const seg = (k, opts, v) => `<div class="seg" role="group">${opts.map(([val, lab]) => `<button data-act="look" data-k="${k}" data-v="${val}" class="${String(v) === String(val) ? 'on' : ''}" aria-pressed="${String(v) === String(val)}">${lab}</button>`).join('')}</div>`;
  return `<div class="card col" style="gap:16px"><h2>Look &amp; feel</h2>
  <div><p class="sm b" style="margin-bottom:8px">Theme</p><div class="skins">${SKINS.map(([id, name, , c]) => `<button class="skin ${cur === id ? 'on' : ''}" data-act="look" data-k="theme" data-v="${id}" aria-pressed="${cur === id}"><div class="pv" style="background:${c[0]};${id === 'auto' ? `background:linear-gradient(135deg,${c[0]} 50%,${c[2]} 50%)` : ''};border:1px solid rgba(128,128,128,.25)"><i style="background:${c[1]}"></i><i style="background:${c[2]}"></i><i style="background:${c[1]};opacity:.5"></i></div><b>${name}</b></button>`).join('')}</div></div>
  <div><p class="sm b" style="margin-bottom:8px">Accent colour</p><div class="swatches">${ACCENTS.map(a => `<button class="sw ${(st.accent || '') === a ? 'on' : ''}" data-act="look" data-k="accent" data-v="${a}" aria-label="${a ? 'Accent ' + a : 'Theme default'}" style="background:${a || 'conic-gradient(#3b5bdb,#c2255c,#f08c00,#2f9e44,#3b5bdb)'}"></button>`).join('')}</div></div>
  <div class="g g2" style="gap:14px">
    <div><p class="sm b" style="margin-bottom:8px">Font</p>${seg('font', [['inter', 'Modern'], ['rounded', 'Rounded'], ['classic', 'Classic'], ['readable', 'Easy-read']], st.font || 'inter')}</div>
    <div><p class="sm b" style="margin-bottom:8px">Text size</p>${seg('tsize', [['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']], st.tsize || 'm')}</div>
    <div><p class="sm b" style="margin-bottom:8px">Corners</p>${seg('corners', [['sharp', 'Sharp'], ['round', 'Round'], ['pill', 'Extra round']], st.corners || 'round')}</div>
    <div><p class="sm b" style="margin-bottom:8px">Cards</p>${seg('cards', [['soft', 'Soft shadow'], ['outline', 'Outlined'], ['flat', 'Flat'], ['glass', 'Glass']], st.cards || 'soft')}</div>
    <div><p class="sm b" style="margin-bottom:8px">Spacing</p>${seg('density', [['compact', 'Compact'], ['cozy', 'Normal'], ['roomy', 'Roomy']], st.density || 'cozy')}</div>
    <div><p class="sm b" style="margin-bottom:8px">Home header</p>${seg('hero', [['1', 'Colourful'], ['0', 'Simple']], st.hero === false ? '0' : '1')}</div>
  </div>
  <button class="btn sm" data-act="lookreset" style="align-self:flex-start">Reset to default look</button></div>`;
}
Object.assign(ACT, {
  look: el => {
    const k = el.dataset.k; let v = el.dataset.v;
    if (k === 'hero') v = v === '1';
    S.settings[k] = v; save(); applyTheme();
    const y = scrollY; rerender(); scrollTo(0, y);
  },
  lookreset: () => { Object.assign(S.settings, { theme: 'calm', accent: '', font: 'inter', tsize: 'm', corners: 'round', density: 'cozy', cards: 'soft', hero: true }); save(); applyTheme(); const y = scrollY; rerender(); scrollTo(0, y); }
});
