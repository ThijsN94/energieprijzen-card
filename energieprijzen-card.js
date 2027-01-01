/*!
 * energieprijzen-card 1.1.3
 * Onofficiële kaart voor Home Assistant: uur- en kwartierprijzen uit de integratie "zonneplan_one".
 * Leest alleen sensoren en schakelt niets. Niet gemaakt door of verbonden aan Zonneplan.
 * MIT-licentie - https://github.com/ThijsN94/energieprijzen-card
 */
const EP_VERSION = '1.1.3';
// Lettertype: Instrument Sans (SIL Open Font License 1.1); zonder internet valt de kaart terug op het lettertype van Home Assistant
const EP_FONT = new FontFace('Energieprijzen Sans', 'url(https://cdn.jsdelivr.net/npm/@fontsource-variable/instrument-sans@6.0.1/files/instrument-sans-latin-wght-normal.woff2)', { weight: '400 700' });
const EP_CTX = document.createElement('canvas').getContext('2d');
const EP_HOUR = 3600000;
const epCt = (v, d) => v.toFixed(d).replace(/^-(0([.]0+)?)$/, '$1').replace('.', ',') + '\u00a0ct';
const epTime = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const epMidnight = (t, add = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + add); return d.getTime(); };
const EP_BOLT = '<svg class="bolt" viewBox="0 0 48 80"><path d="M26 0 0 47h21v33l27-47H26z"/></svg>';

// standaardsensoren, in volgorde van voorkeur
const EP_ENTITIES = {
  hour_entity: ['sensor.zonneplan_current_hourly_electricity_tariff'],
  quarter_entity: ['sensor.zonneplan_current_quarter_hourly_electricity_tariff'],
  power_entity: ['sensor.p1_meter_power', 'sensor.connect_energiemeter_electricity_average'],
  green_entity: ['sensor.zonneplan_sustainability_score'],
  cost_entity: ['sensor.zonneplan_total_costs_today'],
  usage_entity: ['sensor.zonneplan_electricity_consumption_today'],
  solar_entity: ['sensor.zonneplan_yield_today'],
  gas_price_entity: ['sensor.zonneplan_current_tariff_gas', 'sensor.zonneplan_current_gas_tariff'],
};
// tempo van de ring (en het knipperen) in graden per seconde, gemeten aan de app: 727 W = 82, 2385 W = 251
const EP_SPIN = 250; // basissnelheid in de CSS (1,44 s per rondje)
const epSpeed = (w) => Math.min(500, Math.max(12, 7.4 + 0.1023 * Math.abs(w)));

// vast kenmerk (translation_key) in de integratie: zo vinden we een sensor ook als hij anders heet
const EP_KEYS = {
  hour_entity: 'current_hourly_electricity_tariff', quarter_entity: 'current_quarter_hourly_electricity_tariff', power_entity: 'electricity_average',
  cost_entity: 'total_costs_today', usage_entity: 'electricity_consumption_today', solar_entity: 'yield_today',
  gas_entity: 'gas_consumption_today', gas_price_entity: 'current_gas_tariff',
  battery_entity: 'state_of_charge', battery_state_entity: 'battery_state',
};
// duur van de eerste stap in een prijsforecast, of 0 als het er geen is
const epStep = (st) => {
  const f = st && st.attributes && st.attributes.forecast;
  const e = Array.isArray(f) && f[0];
  return e && e.price_tax_included && e.start_date && e.end_date ? new Date(e.end_date) - new Date(e.start_date) : 0;
};

const EP_LEAF = '<svg class="leaf" viewBox="0 0 60 56"><path d="M2 1C30 3 52 14 53 42 45 55 25 59 12 46 0 34 3 16 2 1z"/><path class="vein" d="M19 28 36 41"/><path class="stalk" d="M44 44 57 46"/></svg>';

class EnergieprijzenCard extends HTMLElement {
  setConfig(config) {
    // alleen ingevulde opties; de rest gaat via EP_ENTITIES
    this._c = { title: 'Energieprijzen', show_ring: true, show_tiles: true, show_return: true, show_gas: true, show_battery: true, load_font: true, decimals: 2 };
    for (const [k, v] of Object.entries(config || {})) if (v !== undefined && v !== null && v !== '') this._c[k] = v;
    this._found = {}; this._none = {};
    let mode = this._c.default_mode === 'quarter' ? 'quarter' : 'hour';
    try { mode = localStorage.getItem('energieprijzen-mode') || mode; } catch (e) { /* geen opslag */ }
    this._mode = mode === 'quarter' ? 'quarter' : 'hour';
    this._block = 0;
    this._sel = null;
    if (!this.shadowRoot) this._build();
    if (this._c.load_font) {
      document.fonts.add(EP_FONT);
      EP_FONT.load().then(() => { this._key = null; this._render(); }, () => {});
    }
    this._key = null;
    this._today();
    this._render();
  }

  // nieuwe kaart: vul meteen in wat er gevonden is, zodat de velden in de editor niet leeg zijn
  static getStubConfig(hass) {
    const c = { title: 'Energieprijzen', default_mode: 'hour', decimals: '2' };
    if (hass && hass.states) {
      const self = { _hass: hass, _c: {}, _found: {}, _none: {} };
      for (const k of ['hour_entity', 'quarter_entity', 'power_entity', 'cost_entity', 'usage_entity', 'solar_entity', 'gas_entity', 'gas_price_entity', 'battery_entity', 'battery_state_entity']) {
        const id = EnergieprijzenCard.prototype._id.call(self, k);
        if (id) c[k] = id;
      }
    }
    return { ...c, show_ring: true, show_tiles: true, show_return: true, show_gas: true, show_battery: true, load_font: true };
  }

  static getConfigForm() {
    const ent = (name) => ({ name, selector: { entity: { domain: 'sensor' } } });
    const bool = (name) => ({ name, default: true, selector: { boolean: {} } });
    const labels = {
      decimals: 'Decimalen centen', title: 'Titel boven de grafiek', default_mode: 'Weergave bij eerste gebruik', hour_entity: 'Uurprijzen (met forecast)',
      quarter_entity: 'Kwartierprijzen (met forecast)', power_entity: 'Actueel vermogen (P1- of Zonneplan-meter)', cost_entity: 'Kosten vandaag',
      usage_entity: 'Stroomverbruik vandaag', solar_entity: 'Zonopbrengst vandaag', gas_entity: 'Gasverbruik vandaag', gas_price_entity: 'Gasprijs', show_gas: 'Gas tonen', battery_entity: 'Batterij geladen (%)', battery_state_entity: 'Batterij laadt of ontlaadt', show_battery: 'Batterij tonen', show_ring: 'Cirkel tonen', show_tiles: 'Tegels tonen',
      show_return: 'Terugleverprijs (geel) tonen', load_font: 'Lettertype van internet laden',
    };
    const helpers = {
      decimals: 'Aantal cijfers achter de komma bij de prijzen.',
      default_mode: 'Daarna onthoudt elk apparaat je laatste keuze.',
      show_return: 'Alleen zichtbaar als de integratie een terugleverprijs geeft.',
      show_gas: 'Alleen zichtbaar als de integratie een gasverbruik of gasprijs geeft.',
      show_battery: 'Alleen zichtbaar als de integratie een batterijpercentage geeft.',
      load_font: 'Uit: de kaart gebruikt het lettertype van Home Assistant.',
    };
    for (const k of Object.keys(EP_ENTITIES)) helpers[k] = 'Leeg = automatisch: ' + EP_ENTITIES[k][0];
    helpers.hour_entity = 'Leeg = automatisch. Staat de uursensor uit, dan berekent de kaart de uren uit de kwartieren.';
    helpers.gas_entity = helpers.gas_price_entity = 'Leeg = automatisch. Heb je geen gas, dan blijft dit gewoon leeg.';
    helpers.battery_entity = 'Leeg = automatisch de Zonneplan-batterij. Een ander merk kies je hier zelf.';
    helpers.power_entity = 'Leeg = automatisch: sensor.p1_meter_power, anders de Zonneplan-meter (ververst ongeveer elke 5 minuten).';
    return {
      schema: [
        { name: 'title', selector: { text: {} } },
        { name: 'default_mode', selector: { select: { mode: 'dropdown', options: [{ value: 'hour', label: 'Per uur' }, { value: 'quarter', label: 'Per kwartier' }] } } },
        { name: 'decimals', default: '2', selector: { select: { mode: 'dropdown', options: ['0', '1', '2'].map((value) => ({ value, label: value })) } } },
        ...['hour_entity', 'quarter_entity', 'power_entity', 'cost_entity', 'usage_entity', 'solar_entity', 'gas_entity', 'gas_price_entity', 'battery_entity', 'battery_state_entity'].map(ent),
        ...['show_ring', 'show_tiles', 'show_return', 'show_gas', 'show_battery', 'load_font'].map(bool),
      ],
      computeLabel: (s) => labels[s.name] || s.name,
      computeHelper: (s) => helpers[s.name],
    };
  }

  // prijs in centen met het gekozen aantal decimalen
  _ct(v) { const d = Number(this._c.decimals); return epCt(v, d === 0 || d === 1 ? d : 2); }

  // sensor bij een optie: zelf gekozen, anders de eerste standaardsensor die bestaat, anders zoeken op forecast
  _id(k) {
    const S = this._hass.states;
    if (this._c.show_gas === false && k.startsWith('gas')) return null;
    if (this._c.show_battery === false && k.startsWith('battery')) return null;
    if (this._c[k] !== undefined) return this._c[k] || null;
    const hit = (EP_ENTITIES[k] || []).find((e) => S[e]);
    if (hit) return hit;
    if (this._found[k] && S[this._found[k]]) return this._found[k];
    // niets gevonden? dan pas na 30 seconden weer zoeken
    if (this._none[k] && Date.now() - this._none[k] < 30000) return null;
    const reg = Object.values(this._hass.entities || {});
    let id = (reg.find((e) => e.platform === 'zonneplan_one' && e.translation_key === EP_KEYS[k] && S[e.entity_id]) || {}).entity_id;
    if (!id && (k === 'hour_entity' || k === 'quarter_entity')) {
      const want = k === 'hour_entity' ? EP_HOUR : EP_HOUR / 4;
      id = Object.keys(S).find((e) => e.startsWith('sensor.') && epStep(S[e]) === want);
    }
    this._found[k] = id || null;
    this._none[k] = id ? 0 : Date.now();
    return this._found[k];
  }

  // gekozen weergave, of de andere als die prijzen er niet zijn
  _view() {
    const quarter = epStep(this._hass.states[this._id('quarter_entity')]) > 0;
    // de uursensor staat in de integratie standaard uit; dan berekenen we de uren uit de kwartieren
    this._calc = quarter && !(epStep(this._hass.states[this._id('hour_entity')]) > 0);
    const has = { hour: this._calc || epStep(this._hass.states[this._id('hour_entity')]) > 0, quarter };
    return { mode: has[this._mode] || !(has.hour || has.quarter) ? this._mode : (this._mode === 'hour' ? 'quarter' : 'hour'), both: has.hour && has.quarter };
  }
  getCardSize() { return 8; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }

  set hass(hass) { this._hass = hass; this._today(); this._render(); }

  connectedCallback() {
    this._timer = setInterval(() => this._render(), 20000);
    this._ro = new ResizeObserver(() => this._render());
    this._ro.observe(this);
    // opnieuw in beeld (ander dashboard, app weer geopend): altijd terug naar nu
    this._io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) this._toNow(); });
    this._io.observe(this);
    this._onVis = () => { if (document.visibilityState === 'visible') { this._render(); this._toNow(); } };
    document.addEventListener('visibilitychange', this._onVis);
    window.addEventListener('pageshow', this._onVis);
    requestAnimationFrame(() => this._toNow());
  }

  // terug naar de gewone weergave, vanaf nu
  _toNow() {
    if (!this.shadowRoot || this._sel !== null) return;
    if (this._past) { this._past = false; this._render(); }
    const sc = this.shadowRoot.querySelector('.scroll');
    if (this._homeX !== undefined && Math.abs(sc.scrollLeft - this._homeX) >= 2) sc.scrollLeft = this._homeX;
  }
  disconnectedCallback() { clearInterval(this._timer); if (this._ro) this._ro.disconnect(); if (this._io) this._io.disconnect();
    clearTimeout(this._idle);
    document.removeEventListener('visibilitychange', this._onVis); window.removeEventListener('pageshow', this._onVis); }

  _build() {
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>
      :host{display:block;--u:.33px;--ep-low:#2bdb72;--ep-high:#05a144;--ep-past:#cfcac5;--ep-ret:#f7c531;--ep-retpast:#e3d6ab;--ep-none:rgba(128,128,128,.16);
        --ep-text:var(--primary-text-color,#0c2b2b);--ep-sub:var(--secondary-text-color,#6b6f6e);--ep-chip:rgba(128,128,128,.14)}
      ha-card{display:block;font-family:'Energieprijzen Sans',var(--ha-font-family-body,Roboto),sans-serif;box-sizing:border-box;padding:14px 12px 20px;color:var(--ep-text);background:none;border:0;box-shadow:none;border-radius:0;overflow:hidden;container-type:inline-size}
      .top{display:flex;flex-direction:column;gap:18px;margin-bottom:26px}
      .ring{position:relative;width:min(56cqw,260px);aspect-ratio:1;margin:0 auto;padding:0;border-radius:50%;background:none;color:var(--ep-text);flex:none}
      .ring>svg{position:absolute;inset:0;width:100%;height:100%}
      .disc{fill:var(--card-background-color,#fff)}
      .arcs{fill:none;stroke:var(--ep-low);stroke-width:4;stroke-linecap:round;will-change:transform;animation:spin 1.44s linear infinite}
      .ring.out .arcs{animation-direction:reverse}
      .in{position:absolute;inset:0;container-type:inline-size;display:block}
      .in>*{position:absolute;left:0;right:0;display:flex;justify-content:center;align-items:center;white-space:nowrap;line-height:1}
      .in .side{inset:0;display:block}
      .side>*{position:absolute;left:0;right:0;display:flex;justify-content:center;align-items:center;transform:translateY(-50%)}
      .side.a{animation:sideA 10s linear -5.4s infinite}
      .side.b{animation:sideB 10s linear -5.4s infinite}
      .ring.nopower .b{animation:none}.ring.nopower .a,.ring.nopower .dir{display:none}
      .ring.nogreen .a{animation:none}.ring.nogreen .b{display:none}
      .flash{top:30%;animation:blink 1.4s ease-in-out infinite}
      .in .bolt{width:8cqw;height:13.4cqw}
      .w{top:50%;font-size:12.4cqw;font-weight:500;font-variant-numeric:tabular-nums}
      .cap{top:33.5%;font-size:7cqw;font-weight:450;color:var(--ep-sub)}
      .green{top:49.5%;gap:3cqw;font-size:10.45cqw;font-weight:500}
      .leaf{width:9.8cqw;height:9.2cqw;fill:var(--ep-low)}
      .vein,.stalk{fill:none;stroke-width:4;stroke-linecap:round;stroke:var(--card-background-color,#fff)}
      .stalk{stroke:var(--ep-low)}
      .dir{top:64.5%}
      .dir span{display:flex;align-items:center;gap:4cqw;height:13cqw;box-sizing:border-box;padding:0 6cqw;border-radius:7cqw;background:var(--ep-chip);font-size:6cqw;font-weight:480;color:var(--ep-sub)}
      .dir svg{width:3cqw;height:5cqw;fill:none;stroke:var(--ep-text);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      @keyframes spin{to{transform:rotate(360deg)}}
      @keyframes blink{0%,45%,100%{opacity:1}72%{opacity:.5}}
      @keyframes sideA{0%,50%,100%{opacity:0;transform:translateY(2.5%)}54%,98.5%{opacity:1;transform:none}}
      @keyframes sideB{0%,50%,100%{opacity:0;transform:translateY(-2.5%)}4%,48.5%{opacity:1;transform:none}}
      @media (prefers-reduced-motion:reduce){.arcs,.flash{animation:none}}
      .today{flex:1;min-width:0}
      .today h2{margin-bottom:calc(32*var(--u))}
      .tiles{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:calc(26*var(--u))}
      .tiles.many{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:calc(330*var(--u));overflow-x:auto;scrollbar-width:none;margin:0 -12px -4px;padding:0 12px 4px}
      .tiles.many::-webkit-scrollbar{display:none}
      .tile b i{font-style:normal}.tile b small{font-size:calc(33*var(--u));font-weight:450;color:var(--ep-sub)}
      .pill.gasp{cursor:pointer;color:var(--ep-text);min-height:0}
      .gasp svg{width:calc(44*var(--u));height:calc(56*var(--u));margin:0 calc(-4*var(--u)) 0 calc(-4*var(--u))}
      .tile{position:relative;background:var(--card-background-color,#fff);border-radius:calc(50*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.18);padding:calc(44*var(--u)) calc(36*var(--u)) calc(46*var(--u)) calc(40*var(--u));text-align:left;height:calc(330*var(--u));display:flex;flex-direction:column;align-items:flex-start;color:var(--ep-text)}
      .tile .ic{width:calc(52*var(--u));height:calc(56*var(--u));margin:0 0 auto calc(4*var(--u));fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
      .tile .go{position:absolute;right:calc(58*var(--u));top:calc(52*var(--u));width:calc(24*var(--u));height:calc(42*var(--u));fill:none;stroke:var(--ep-sub);opacity:.35;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
      .tile span{font-size:calc(39*var(--u));line-height:1.2;font-weight:480;color:var(--ep-sub);margin:0 0 calc(22*var(--u))}
      .tile b{font-size:calc(45.5*var(--u));line-height:1.2;font-weight:500;white-space:nowrap}
      @container (min-width:560px){.tiles.many{grid-auto-flow:row;grid-template-columns:repeat(var(--n),minmax(calc(300*var(--u)),1fr));margin:0 0 -4px;padding:0 0 4px}}
      @container (min-width:760px){.top{flex-direction:row;align-items:center;gap:32px}.ring{margin:0 20px}}
      .head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:calc(34*var(--u)) calc(20*var(--u));margin-bottom:26px}
      h2{font-size:calc(52.5*var(--u));line-height:1.2;font-weight:500;margin:0}
      .pill{background:var(--ep-chip);border-radius:calc(50*var(--u));height:calc(131*var(--u));box-sizing:border-box;padding:0 calc(44*var(--u));font-size:calc(45.5*var(--u));font-weight:500;display:flex;align-items:center;gap:calc(24*var(--u));white-space:nowrap}
      .bolt{width:calc(30*var(--u));height:calc(48*var(--u));fill:var(--ep-low)}
      .pills{display:flex;gap:calc(16*var(--u))}
      .sun{width:calc(50*var(--u));height:calc(50*var(--u));fill:var(--ep-ret);stroke:var(--ep-ret);stroke-width:2;stroke-linecap:round}
      .chart{display:flex;position:relative}
      .scroll{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
      .scroll svg{pointer-events:none}
      .tip{position:absolute;top:-28px;left:0;height:calc(99*var(--u));box-sizing:border-box;padding:0 calc(36*var(--u));border-radius:calc(36*var(--u));background:#2d2d2d;color:#fff;font-size:calc(45*var(--u));display:flex;align-items:center;gap:calc(38*var(--u));white-space:nowrap;pointer-events:none;z-index:2;will-change:transform;font-variant-numeric:tabular-nums}
      .lay{position:absolute;inset:0 -12px 0 22px;overflow:hidden;pointer-events:none}
      .lay>*{position:absolute;left:0;top:0;will-change:transform}
      .vline{width:3.5px;margin-left:-1.75px;background:#808080;opacity:.4}
      .arrow{position:absolute;left:-12px;width:38px;height:44px;min-height:0;box-sizing:border-box;padding:0 0 14px;touch-action:pan-y;z-index:3;display:flex;align-items:center;justify-content:center;border-radius:12px}
      .arrow svg{width:calc(24*var(--u));height:calc(42*var(--u));fill:none;stroke:var(--ep-sub);opacity:.7;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
      .arrow.back svg{transform:scaleX(-1)}
      .seg button:disabled{opacity:.45;cursor:default}
      .veil{background:var(--primary-background-color,#f4f4f2);opacity:.45}
      .dot{width:7px;height:7px;margin:-5.5px 0 0 -5.5px;border:2px solid var(--ep-high);border-radius:50%;background:var(--card-background-color,#fff)}
      .d2{border-color:var(--ep-ret)}
      .tip,.lay{opacity:0;transition:opacity .12s}
      .touch .tip,.touch .lay{opacity:1}
      .glide .lay>*,.glide .tip{transition:transform .09s ease-out,opacity .12s}
      .hrs{transition:transform .2s ease-out}
      .rels{opacity:0;transition:opacity .2s}
      .touch .hrs,.blk .hrs{transform:translateY(19px)}
      .touch .rels,.blk .rels{opacity:1}
      .blkbar{transition:opacity .12s}.touch .blkbar{opacity:0}
      .blkbar rect{fill:#2d2d2d}.blkbar text{fill:#fff;font-size:calc(45*var(--u));font-weight:500}
      .blkbar path{fill:none;stroke:#a9a9a5;stroke-width:1.5}
      .tip span{display:flex;align-items:center;gap:5px}
      .tip i{width:calc(20*var(--u));height:calc(36*var(--u));border-radius:calc(10*var(--u))}
      text.rel{opacity:.65}
      .axis{flex:0 0 22px}
      .scroll{flex:1 1 0;margin-right:-12px;min-width:0;overflow:hidden;touch-action:pan-y;scrollbar-width:none}
      .scroll::-webkit-scrollbar{display:none}
      svg{display:block}
      .axis svg{overflow:visible}
      text{font-family:inherit;fill:var(--ep-sub);font-size:calc(40*var(--u));font-weight:450}
      .grid{stroke:var(--divider-color,rgba(128,128,128,.25));stroke-width:1}
      .bub rect{fill:#cfe9d9}.bub text{fill:#0c2b2b;font-size:calc(40*var(--u));font-weight:600}
.bub.back rect{fill:#fbe08a}
      .stem{stroke:#a9a9a5;stroke-width:1.5}
      .tri{fill:var(--ep-text);opacity:.75}
      .lbl{font-weight:480;font-size:calc(39.5*var(--u));color:var(--ep-sub);margin:2px 0 calc(28*var(--u))}
      .row{display:flex;gap:8px}
      .seg{flex:1;display:flex;background:var(--ep-chip);border-radius:calc(40*var(--u));padding:calc(10*var(--u));min-width:0}
      button{font:inherit;font-size:calc(45*var(--u));font-weight:500;color:var(--ep-sub);background:none;border:0;border-radius:calc(30*var(--u));min-height:calc(111*var(--u));padding:0 2px;cursor:pointer}
      .seg button{flex:1}
      .seg button[aria-pressed=true]{background:var(--card-background-color,#fff);color:var(--ep-text);box-shadow:0 0 0 1px rgba(128,128,128,.4)}
      .mode{background:var(--ep-chip);border-radius:calc(40*var(--u));padding:0 calc(32*var(--u));font-size:calc(40*var(--u));white-space:nowrap;color:var(--ep-text)}
      button:focus-visible{outline:2px solid var(--ep-high)}
      .best{font-size:calc(40*var(--u));margin-top:12px;line-height:1.4}
      .err{padding:24px 0;color:var(--ep-sub)}
    </style><ha-card>
      <div class="top"><button class="ring" data-more="power_entity"><svg viewBox="0 0 100 100"><circle class="disc" cx="50" cy="50" r="48"/>
        </svg><svg class="arcs" viewBox="0 0 100 100"><path d="${[0, 180].map((a) => { const p = (g) => `${50 + 48 * Math.cos(g * Math.PI / 180)} ${50 + 48 * Math.sin(g * Math.PI / 180)}`; return `M${p(a + 5.7)}A48 48 0 0 1 ${p(a + 174.3)}`; }).join('')}"/></svg>
        <span class="in"><span class="side a"><span class="flash">${EP_BOLT}</span><span class="w"></span></span>
        <span class="side b"><span class="cap">Stroom op het net is</span><span class="green">${EP_LEAF}<span class="pct"></span></span></span>
        <span class="dir"><span><i class="dt" style="font-style:normal"></i><svg viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg></span></span></span></button>
      <div class="today"><h2>Vandaag</h2><div class="tiles">
        <button class="tile" data-more="cost_entity"><svg class="ic" viewBox="0 0 24 24" style="stroke:#5cc9a7"><circle cx="12" cy="12" r="10"/><path d="M16 8.3A4.6 4.6 0 1 0 16 15.7M7 10.8h6M7 13.3h6"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Kosten</span><b class="cost"></b></button>
        <button class="tile" data-more="usage_entity"><svg class="ic" viewBox="-6 0 60 80" style="fill:#5de38d;stroke:none"><path d="M26 0 0 47h21v33l27-47H26z"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Stroom</span><b class="usage"></b></button>
        <button class="tile" data-more="gas_entity"><svg class="ic" viewBox="0 1 24 26" style="fill:#8fc3e8;stroke:none"><path d="M12.6 1.5c.6 3.6-1.3 5.3-3.1 7.4C7.600 11.100 6 13 6 16a6 6 0 0 0 12 0c0-2.300-.9-4.200-2.200-5.900-.3 1.200-.9 2-1.900 2.600.5-4.100-.1-8.100-1.300-11.200z"/><path d="M12 21.300a3 3 0 0 1-3-3c0-1.700 1.200-2.700 2.300-4.100 1.900 1.100 3.700 2.400 3.700 4.300a3 3 0 0 1-3 2.800z" style="fill:#4f97cf"/><path d="M5.500 25.800h13" style="fill:none;stroke:#8fc3e8;stroke-width:1.700;stroke-linecap:round"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Gas</span><b class="gas"></b></button>
        <button class="tile" data-more="battery_entity"><svg class="ic" viewBox="0 0 26 24" style="stroke:#8d79d6"><rect x="1.500" y="6" width="20" height="12" rx="3"/><path d="M24.300 10.500v3"/><rect class="soc" x="4" y="8.500" width="15" height="7" rx="1.200" style="fill:#8d79d6;stroke:none"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Batterij</span><b><i class="bat"></i> <small class="bats"></small></b></button>
        <button class="tile" data-more="solar_entity"><svg class="ic" viewBox="0 0 24 24" style="stroke:#e8cf5a"><circle cx="12" cy="12" r="4.8"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Zon</span><b class="solar"></b></button>
      </div></div></div>
      <div class="head"><div><h2 class="title"></h2></div><div class="pills"><div class="pill back"><svg class="sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg><span class="ret"></span></div><div class="pill">${EP_BOLT}<span class="now"></span></div><button class="pill gasp" data-more="gas_price_entity"><svg viewBox="2 1 20 26" style="fill:#8fc3e8;stroke:none"><path d="M12.6 1.5c.6 3.6-1.3 5.3-3.1 7.4C7.600 11.100 6 13 6 16a6 6 0 0 0 12 0c0-2.300-.9-4.200-2.200-5.900-.3 1.200-.9 2-1.900 2.600.5-4.100-.1-8.100-1.300-11.200z"/><path d="M12 21.300a3 3 0 0 1-3-3c0-1.700 1.200-2.700 2.300-4.100 1.900 1.100 3.700 2.400 3.700 4.300a3 3 0 0 1-3 2.800z" style="fill:#4f97cf"/><path d="M5.500 25.800h13" style="fill:none;stroke:#8fc3e8;stroke-width:1.700;stroke-linecap:round"/></svg><span class="gasv"></span></button></div></div>
      <div class="err" hidden></div>
      <div class="body"><div class="chart"><div class="axis"></div><div class="scroll"></div><div class="lay"><div class="veil"></div><div class="vline"></div><div class="dot d1"></div><div class="dot d2"></div></div><div class="tip"></div><button class="arrow"><svg viewBox="0 0 8 14"><path d="M7 1 1 7l6 6"/></svg></button></div>
      <div class="lbl">Vind de goedkoopste reeks uren</div>
      <div class="row"><div class="seg">${[0, 1, 2, 3, 4, 6].map((n) => `<button data-n="${n}">${n || 'Alle'}</button>`).join('')}</div>
      <button class="mode"></button></div><div class="best" hidden></div></div></ha-card>`;
    const $ = (q) => this.shadowRoot.querySelector(q);
    this.shadowRoot.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
      this._block = Number(b.dataset.n); this._sel = null; this._goBest = this._block > 0; this._render();
    }));
    this.shadowRoot.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => {
      const entityId = this._hass && this._id(b.dataset.more);
      if (entityId) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId } }));
    }));
    $('.mode').addEventListener('click', () => {
      this._mode = this._mode === 'hour' ? 'quarter' : 'hour';
      try { localStorage.setItem('energieprijzen-mode', this._mode); } catch (e) { /* geen opslag */ }
      this._sel = null; this._home = false; this._render();
    });
    // aanraken toont de prijs onder je vinger, loslaten verbergt hem; omhoog of omlaag vegen scrollt de pagina
    const sc = $('.scroll');
    const at = (cx) => {
      if (!this._g) return null;
      const t = this._g.t0 + ((cx - sc.getBoundingClientRect().left + sc.scrollLeft) / this._g.pxh) * EP_HOUR;
      const hit = this._g.items.find((i) => t >= i.t && t < i.end);
      return hit ? hit.t : null;
    };
    const show = (t) => { if (t !== this._sel) { this._sel = t; this._scrub(); } };
    let raf = 0, lastX = 0;
    const follow = (cx) => { lastX = cx; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (lock) { const t = at(lastX); if (t !== null) show(t); } }); };
    let start = null, lock = false, t1 = 0;
    const stop = () => { clearTimeout(t1); start = null; lock = false; show(null); idle(); };
    const grab = (cx) => { clearTimeout(t1); lock = true; const t = at(cx); if (t !== null) show(t); };
    sc.addEventListener('touchstart', (ev) => {
      if (ev.touches.length > 1) { stop(); return; }
      const p = ev.touches[0];
      start = { x: p.clientX, y: p.clientY };
      t1 = setTimeout(() => grab(start.x), 70);
    }, { passive: true });
    sc.addEventListener('touchmove', (ev) => {
      if (!start) return;
      const p = ev.touches[0], dx = Math.abs(p.clientX - start.x), dy = Math.abs(p.clientY - start.y);
      if (lock) follow(p.clientX);
      else if (dx > 4 && dx > dy) grab(p.clientX);
      else if (dy > 8) stop();
    }, { passive: true });
    // pijltje: wissel tussen vanaf nu en terugkijken; na een minuut vanzelf terug
    const idle = () => { clearTimeout(this._idle); if (this._past) this._idle = setTimeout(() => (this._sel !== null ? idle() : this._toNow()), 60000); };
    const ar = $('.arrow');
    let slid = false;
    ar.addEventListener('touchstart', (ev) => { const p = ev.touches[0]; slid = false; start = ev.touches.length > 1 ? null : { x: p.clientX, y: p.clientY }; }, { passive: true });
    ar.addEventListener('touchmove', (ev) => {
      if (!start) return;
      const p = ev.touches[0], dx = Math.abs(p.clientX - start.x), dy = Math.abs(p.clientY - start.y);
      if (lock) follow(p.clientX);
      else if (dx > 10 && dx > dy) { slid = true; grab(p.clientX); }
      else if (dy > 10) start = null;
    }, { passive: true });
    for (const e of ['touchend', 'touchcancel']) ar.addEventListener(e, () => { if (slid) stop(); start = null; });
    ar.addEventListener('click', () => {
      if (slid) { slid = false; return; }
      this._past = !this._past; this._sel = null;
      if (this._past) this._block = 0;
      this._render(); idle();
      sc.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    });
    sc.addEventListener('touchend', stop);
    sc.addEventListener('touchcancel', stop);
    sc.addEventListener('contextmenu', (ev) => ev.preventDefault());
    sc.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse') show(at(ev.clientX)); });
    sc.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') show(null); });
  }

  // cirkel en tegels: los van de grafiek, want het vermogen verandert elke seconde
  _today() {
    if (!this._hass || !this.shadowRoot) return;
    const val = (k) => { const st = this._hass.states[this._id(k)]; const n = st ? parseFloat(st.state) : NaN; return Number.isFinite(n) ? n : null; };
    const set = (q, t) => { const e = this.shadowRoot.querySelector(q); if (e.textContent !== t) e.textContent = t; };
    const nl = (n, d) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
    const kwh = (n) => (n === null ? '–' : nl(n, Math.abs(n) < 1 ? 2 : 1) + '\u00a0kWh');
    const ps = this._hass.states[this._id('power_entity')], kw = ps && ps.attributes && ps.attributes.unit_of_measurement === 'kW';
    const pw = val('power_entity'), w = pw === null ? null : pw * (kw ? 1000 : 1), cost = val('cost_entity');
    set('.w', w === null ? '–' : Math.abs(Math.round(w)) + ' watt');
    set('.dt', w !== null && w < 0 ? 'Teruglevering' : 'Stroomverbruik');
    const ring = this.shadowRoot.querySelector('.ring').classList;
    ring.toggle('out', w !== null && w < 0);
    // tempo bijstellen zonder dat de ring verspringt
    const rate = w === null ? 0.3 : epSpeed(w) / EP_SPIN;
    for (const q of ['.arcs', '.flash']) {
      const an = this.shadowRoot.querySelector(q).getAnimations()[0];
      if (an && Math.abs(an.playbackRate - rate) > 0.01) an.updatePlaybackRate(rate);
    }
    // aandeel groen: de uurwaarde, zoals in de app; anders de losse sensor
    const t = Date.now(), fc = this._hass.states[this._id('hour_entity')] || this._hass.states[this._id('quarter_entity')];
    const hr = ((fc && fc.attributes.forecast) || []).find((e) => e.sustainability_score && t >= new Date(e.start_date).getTime() && t < new Date(e.end_date).getTime());
    const green = hr ? hr.sustainability_score.permille / 10 : val('green_entity');
    ring.toggle('nogreen', green === null);
    // wat er niet is, tonen we niet
    const there = (k) => !!this._hass.states[this._id(k)];
    const power = there('power_entity');
    ring.toggle('nopower', !power);
    const vis = (e, on) => { e.style.display = on ? '' : 'none'; return on; };
    const a = vis(this.shadowRoot.querySelector('.ring'), this._c.show_ring && (power || green !== null));
    const n = [...this.shadowRoot.querySelectorAll('.tile')].filter((e) => vis(e, there(e.dataset.more))).length;
    const b = vis(this.shadowRoot.querySelector('.today'), this._c.show_tiles && n > 0);
    const tl = this.shadowRoot.querySelector('.tiles');
    tl.style.setProperty('--n', n || 1); tl.classList.toggle('many', n > 3);
    vis(this.shadowRoot.querySelector('.top'), a || b);
    set('.pct', green === null ? '' : Math.round(green) + '% groen');
    set('.cost', cost === null ? '–' : (cost < 0 ? '-' : '') + '€\u00a0' + nl(Math.abs(cost), 2));
    set('.usage', kwh(val('usage_entity')));
    set('.solar', kwh(val('solar_entity')));
    const soc = val('battery_entity'), bst = this._hass.states[this._id('battery_state_entity')], bs = bst ? String(bst.state).toLowerCase() : '';
    set('.bat', soc === null ? '–' : Math.round(soc) + '%');
    set('.bats', /discharg|ontla/.test(bs) ? 'ontlaadt' : /charg|laden|laadt/.test(bs) ? 'laadt' : '');
    this.shadowRoot.querySelector('.soc').setAttribute('width', (Math.min(100, Math.max(0, soc || 0)) * 0.15).toFixed(2));
    const gas = val('gas_entity'), gp = val('gas_price_entity');
    set('.gas', gas === null ? '–' : nl(gas, gas < 10 ? 2 : 1) + '\u00a0m³');
    set('.gasv', gp === null ? '' : this._ct(gp * 100));
    this.shadowRoot.querySelector('.gasp').style.display = gp === null ? 'none' : '';
  }

  _items(entity) {
    const st = this._hass && this._hass.states[entity];
    const step = this._m === 'hour' ? EP_HOUR : EP_HOUR / 4;
    return ((st && st.attributes.forecast) || [])
      .filter((e) => e.start_date && e.price_tax_included)
      .map((e) => { const t = new Date(e.start_date).getTime(); return { t, end: e.end_date ? new Date(e.end_date).getTime() : t + step, p: e.price_tax_included.amount / 100000 }; })
      .filter((i) => Number.isFinite(i.t) && Number.isFinite(i.p))
      .sort((a, b) => a.t - b.t);
  }

  // uurprijs = gemiddelde van de vier kwartieren; onvolledige uren slaan we over
  _hours(quarters) {
    const m = new Map();
    for (const q of quarters) { const t = Math.floor(q.t / EP_HOUR) * EP_HOUR; if (!m.has(t)) m.set(t, []); m.get(t).push(q.p); }
    return [...m].filter(([, p]) => p.length === 4).map(([t, p]) => ({ t, end: t + EP_HOUR, p: p.reduce((a, b) => a + b, 0) / 4 }));
  }

  // terugleververgoeding in ct per tijdstip; per uur is dat het gemiddelde van de kwartieren
  _returns(items) {
    const st = this._c.show_return ? this._hass.states[this._id('quarter_entity')] : null;
    const q = ((st && st.attributes.forecast) || []).filter((e) => e.return_price !== undefined && e.return_price !== null)
      .map((e) => ({ t: new Date(e.start_date).getTime(), r: Number(e.return_price) * 100 })).filter((e) => Number.isFinite(e.r));
    for (const i of items) {
      const m = q.filter((e) => e.t >= i.t && e.t < i.end);
      i.r = m.length ? m.reduce((a, e) => a + e.r, 0) / m.length : null;
    }
  }

  _best(future) {
    const n = this._block * (this._m === 'hour' ? 1 : 4);
    let best = null;
    for (let i = 0; n && i + n <= future.length; i++) {
      const avg = future.slice(i, i + n).reduce((s, x) => s + x.p, 0) / n;
      if (!best || avg < best.avg - 1e-9) best = { avg, t: future[i].t, end: future[i + n - 1].end };
    }
    return best;
  }

  _render() {
    if (!this.shadowRoot || !this._hass || !this._c) return;
    const $ = (q) => this.shadowRoot.querySelector(q);
    const width = Math.floor($('ha-card').clientWidth);
    if (!width) return;
    const view0 = this._view();
    this._m = view0.mode;
    const calc = this._m === 'hour' && this._calc, entity = this._id(calc ? 'quarter_entity' : this._m + '_entity');
    $('.mode').style.display = view0.both ? '' : 'none';
    const now = Date.now();
    const key = [this._m, this._block, !!this._past, width, Math.floor(now / (EP_HOUR / 12))].join('|');
    const st = this._hass.states[entity], sq = this._hass.states[this._id('quarter_entity')];
    if (key === this._key && st === this._st && sq === this._sq) return;
    this._key = key; this._st = st; this._sq = sq;
    const u = Math.min(width, 470) / 1189;
    $('ha-card').style.setProperty('--u', u + 'px');
    const textW = (t) => { EP_CTX.font = `600 ${40 * u}px ${getComputedStyle($('ha-card')).fontFamily}`; return EP_CTX.measureText(t).width; };

    $('.title').textContent = this._c.title;
    const every = calc ? this._hours(this._items(entity)) : this._items(entity);
    let items = every;
    const cur = items.find((i) => now >= i.t && now < i.end);
    $('.err').hidden = !!cur; $('.body').hidden = !cur; $('.pills').style.display = cur ? '' : 'none';
    if (!cur) { $('.err').textContent = entity ? 'Geen actuele prijzen gevonden in ' + entity + '.' : 'Geen sensor met prijzen gevonden. Kies hem in de instellingen van deze kaart.'; return; }
    $('.now').textContent = this._ct(cur.p);
    this._returns(items);
    $('.back').style.display = cur.r === null ? 'none' : '';
    $('.ret').textContent = cur.r === null ? '' : this._ct(cur.r);
    $('.mode').textContent = this._m === 'hour' ? 'Per uur' : 'Per kwartier';
    $('.mode').setAttribute('aria-label', 'Wissel tussen uur- en kwartierprijzen');
    this.shadowRoot.querySelectorAll('[data-n]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === this._block)));

    const ahead = every.filter((i) => i.t >= cur.t);
    // terugkijken: 22 uur terug en 16 uur vooruit
    const back = Math.min(22, (cur.t - every[0].t) / EP_HOUR);
    $('.arrow').style.display = back >= 3 ? '' : 'none';
    const past = !!this._past && back >= 3;
    if (past) items = every.filter((i) => i.t < cur.t + 16.25 * EP_HOUR);
    const cut = items.length < every.length;
    $('.arrow').classList.toggle('back', past);
    $('.arrow').setAttribute('aria-label', past ? 'Terug naar nu' : 'Eerdere uren bekijken');
    this.shadowRoot.querySelectorAll('[data-n]').forEach((b) => { b.disabled = past; });
    const future = items.filter((i) => i.t >= cur.t);
    const best = this._best(future);
    const el = $('.best');
    el.hidden = !this._block || !!best;
    $('.chart').classList.toggle('blk', !!best);
    if (!el.hidden) {
      el.textContent = `Er zijn nog geen ${this._block} uur aan prijzen bekend.`;
    }

    // schaal
    const deep = (i) => Math.min(i.p, i.r === null ? i.p : i.r);
    const neg = items.filter((i) => i.p < 0);
    const top = 14, base = neg.length ? 306 : 226, H = base + 50, bot = base;
    const ps = items.flatMap((i) => (i.r === null ? [i.p] : [i.p, i.r]));
    let hi = Math.max(40, Math.ceil((Math.max(...ps) + 9) / 10) * 10);
    let lo = Math.min(0, Math.floor(Math.min(...ps) / 10) * 10);
    const y = (p) => bot - ((p - lo) / (hi - lo)) * (bot - top);
    // ruimte voor twee ballonnen boven de duurste en onder de negatieve prijzen
    for (let n = 0; n < 20 && y(Math.max(...items.map((i) => i.p))) < 62; n++) hi += 10;
    for (let n = 0; neg.length && n < 20 && bot - y(Math.min(...neg.map(deep))) < 64; n++) lo -= 10;
    const view = width - 12 - 22;
    const hour = this._m === 'hour';
    const normal = Math.max(hour ? 14 : 19, view / (hour ? 22 : 17));
    const all = (items[items.length - 1].end - cur.t) / EP_HOUR + (hour ? 2 : 1.4) + 1;
    const pxh = past ? view / (back + (items[items.length - 1].end - cur.t) / EP_HOUR + 1.5) : Math.min(normal, view / all);
    const t0 = items[0].t;
    const last = items[items.length - 1].end;
    const tEnd = last + (past ? 2 : 6) * EP_HOUR;
    const x = (t) => ((t - t0) / EP_HOUR) * pxh;
    const W = Math.ceil(x(tEnd));
    this._g = { t0, pxh, items, x, y, hour, bot, width, cur };

    // hooguit een stuk of negen lijnen, ook bij extreme prijzen
    const step = hi - lo <= 60 ? 10 : [20, 50, 100, 200, 500, 1000].find((v) => (hi - lo) / v <= 8) || 2000;
    let axis = '', s = '', hrs = '', rels = '';
    const edge = Math.max(0, past ? x(cur.t - back * EP_HOUR) : x(cur.t) - pxh * (hour ? 2 : 1.4)); // linkerrand in beeld
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      axis += `<text x="18" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
      s += `<line class="grid" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>`;
    }
    $('.axis').innerHTML = `<svg width="22" height="${H}">${axis}</svg>`;

    for (let m = epMidnight(t0, 1); m < tEnd; m = epMidnight(m, 1)) {
      const name = m === epMidnight(now) ? 'vandaag' : m === epMidnight(now, 1) ? 'morgen' : new Date(m).toLocaleDateString('nl-NL', { weekday: 'long' });
      s += `<line class="grid" x1="${x(m)}" x2="${x(m)}" y1="${top}" y2="${bot}"/><text x="${x(m) + 6}" y="${top + 14}" style="opacity:.75">${name}</text>`;
    }
    for (let t = t0; t < tEnd; t += EP_HOUR) {
      const h = new Date(t).getHours();
      const tx = x(t) + (hour ? pxh / 2 : 0);
      if (!hour || h % 3 === 0) s += `<line class="grid" x1="${tx}" x2="${tx}" y1="${bot + 2}" y2="${bot + (h % 3 ? 6 : 9)}"/>`;
      if (h % 3 === 0 && tx > edge + 8) hrs += `<text x="${tx}" y="${base + 26}" text-anchor="middle">${String(h).padStart(2, '0')}</text>`;
    }

    const h0 = hour ? cur.t : now; // bij kwartieren telt de rij vanaf het moment zelf
    for (let t = h0, n = 0; t < tEnd; t += EP_HOUR, n++) {
      if (n % 2 && pxh < (n > 10 ? 26 : 13)) continue;
      rels += `<text class="rel" x="${x(t) + (hour ? pxh / 2 : 0)}" y="${base + 25}" text-anchor="middle">${n || 'nu'}</text>`;
    }
    s += `<g class="hrs">${hrs}</g><g class="rels">${rels}</g>`;

    const mean = this._g.mean = ahead.reduce((a, i) => a + i.p, 0) / ahead.length;
    const inBest = (i) => !best || (i.t >= best.t && i.end <= best.end);
    const mid = (i) => (x(i.t) + x(i.end)) / 2;
    if (hour) {
      const bw = this._g.bw = Math.min(Math.max(pxh * 0.46, Math.min(pxh * 0.72, 20 * u)), 26);
      const bar = (cx, p, fill, op = 1) => {
        const a = Math.min(y(p), y(0)), h = Math.max(1, Math.abs(y(p) - y(0)));
        return `<rect x="${cx - bw / 2}" y="${a}" width="${bw}" height="${h}" rx="${Math.min(3, h / 2)}" fill="${fill}" opacity="${op}"/>`;
      };
      for (const i of items) {
        const past = i.t < cur.t, gray = past || !inBest(i);
        s += bar(mid(i), i.p, gray ? 'var(--ep-past)' : i.p > mean ? 'var(--ep-high)' : 'var(--ep-low)');
        if (i.r !== null && Math.abs(i.r) > 0.05) {
          const l = mid(i) - bw / 2, d = i.r > 0 ? -1 : 1, k = Math.min(3, Math.abs(y(i.r) - y(0)) / 2);
          // onderste laag; alleen bij de nullijn afgerond, zodat hij strak op het groen aansluit
          s += `<path d="M${l} ${y(i.r)}V${y(0) + d * k}q0 ${-d * k} ${k} ${-d * k}h${bw - 2 * k}q${k} 0 ${k} ${d * k}V${y(i.r)}z" fill="var(--ep-ret${gray ? 'past' : ''})"/>`;
          if (i.p < 0 && i.r < i.p) s += bar(mid(i), i.p, 'var(--ep-' + (gray ? 'past' : 'low') + ')');
        }
      }
      if (!cut) for (let t = last; t < tEnd; t += EP_HOUR) s += bar(x(t) + pxh / 2, 15.5, 'var(--ep-none)');
    } else {
      const line = (arr) => arr.map((i, n) => `${n ? 'L' : 'M'}${x(i.t)} ${y(i.p)}L${x(i.end)} ${y(i.p)}`).join('');
      // vlak tussen twee traplijnen, zodat geel en groen op elkaar aansluiten zonder overlap
      const band = (arr, from, to) => arr.length ? line(arr.map((i) => ({ ...i, p: to(i) }))) + [...arr].reverse().map((i) => `L${x(i.end)} ${y(from(i))}L${x(i.t)} ${y(from(i))}`).join('') + 'Z' : '';
      const greenFrom = (i) => (i.r !== null && i.r > 0 ? Math.min(i.r, Math.max(i.p, 0)) : 0);
      const yellowFrom = (i) => (i.r < 0 ? Math.max(Math.min(i.p, 0), i.r) : 0);
      const fp = future.map((i) => i.p);
      const yh = y(Math.max(...fp)), yl = Math.max(y(Math.min(...fp)), yh + 1);
      s += `<defs><linearGradient id="ln" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yh}" y2="${yl}"><stop offset="0" stop-color="var(--ep-high)"/><stop offset="1" stop-color="var(--ep-low)"/></linearGradient>
        <linearGradient id="ar" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yh}" y2="${bot}"><stop offset="0" stop-color="var(--ep-low)" stop-opacity=".3"/><stop offset="1" stop-color="var(--ep-low)" stop-opacity=".16"/></linearGradient></defs>`;
      const past = items.filter((i) => i.t < cur.t);
      if (past.length) s += `<path d="${line(past)}L${x(cur.t)} ${y(cur.p)}" fill="none" stroke="var(--ep-past)" stroke-width="1.5"/>`;
      s += `<path d="${band(future.filter(inBest), greenFrom, (i) => i.p)}" fill="url(#ar)"/>`;
      if (best) s += `<path d="${line(future)}" fill="none" stroke="var(--ep-past)" stroke-width="1.5"/>`;
      const wr = items.filter((i) => i.r !== null);
      if (wr.length) {
        const rl = (arr) => line(arr.map((i) => ({ ...i, p: i.r })));
        const rp = wr.filter((i) => i.t < cur.t), rf = wr.filter((i) => i.t >= cur.t);
        if (rp.length) s += `<path d="${rl(rp)}" fill="none" stroke="var(--ep-retpast)" stroke-width="1.5"/>`;
        s += `<path d="${band(rf.filter(inBest), yellowFrom, (i) => i.r)}" fill="var(--ep-ret)" fill-opacity=".45"/>`;
        if (best) s += `<path d="${rl(rf)}" fill="none" stroke="var(--ep-retpast)" stroke-width="1.5"/>`;
        s += `<path d="${rl(rf.filter(inBest))}" fill="none" stroke="var(--ep-ret)" stroke-width="1.6"/>`;
      }
      s += `<path d="${line(future.filter(inBest))}" fill="none" stroke="url(#ln)" stroke-width="1.6"/>`;
      const lp = items[items.length - 1].p;
      s += `<line x1="${x(last)}" x2="${W}" y1="${y(lp)}" y2="${y(lp)}" stroke="var(--ep-past)" stroke-width="2" stroke-dasharray="2 4"/>`;
      s += `<circle cx="${x(now)}" cy="${y(cur.p)}" r="4.5" fill="var(--card-background-color,#fff)" stroke="var(--ep-high)" stroke-width="2"/>`;
    }

    if (hour) { const cx = mid(cur), ty = y(Math.max(cur.p, 0)) - 3; s += `<path class="tri" d="M${cx - 5} ${ty - 8}h10l-5 8z"/>`; }

    const home = past ? x(cur.t - back * EP_HOUR) : x(cur.t) - pxh * (hour ? 2 : 1.4);
    const max = Math.max(0, W - view);
    const aim = this._block && best ? Math.min(Math.max(x(best.end) + pxh - view, home), x(best.t) - pxh) : home;
    this._homeX = Math.round(Math.min(Math.max(aim, 0), max));

    // balkje met haakje boven het goedkoopste blok
    if (best) {
      const won = future.filter(inBest), rs = won.filter((i) => i.r !== null);
      const min = Math.floor((best.t - now) / 60000);
      const wait = min < 0 ? 'nu' : min < 60 ? `+${min} min` : `+${Math.floor(min / 60)} uur`;
      // tekst, dan per prijs een gekleurd streepje; past het niet, dan iets kleiner
      const head = `${epTime(best.t)} tot ${epTime(best.end)} uur · ${wait}`;
      const prices = [[best.avg, best.avg > mean ? '--ep-high' : '--ep-low']];
      if (rs.length === won.length) prices.push([rs.reduce((q, i) => q + i.r, 0) / rs.length, '--ep-ret']);
      const font = getComputedStyle($('ha-card')).fontFamily;
      const wid = (t) => { EP_CTX.font = `500 ${45 * u}px ${font}`; return EP_CTX.measureText(t).width; };
      const pad = 32 * u, full = 2 * pad + wid(head) + prices.reduce((q, [v]) => q + 54 * u + wid(this._ct(v)), 0);
      const k = Math.min(1, (view - 10) / full), bwid = full * k, bh = 99 * u;
      const xa = x(best.t), xb = x(best.end), cx = (xa + xb) / 2;
      const yt = Math.max(y(Math.max(0, ...won.map((i) => i.p))) - 14, bh + 12);
      const bx = Math.min(Math.max(cx - bwid / 2, this._homeX + 2), this._homeX + view - bwid - 8), by = yt - 12 - bh;
      const mid1 = by + bh / 2, ty = mid1 + 16 * u * k;
      s += `<g class="blkbar"><path d="M${xa} ${y(Math.max(0, won[0].p))}V${yt}H${xb}V${y(Math.max(0, won[won.length - 1].p))}M${cx} ${yt}V${by + bh}"/>
        <rect x="${bx}" y="${by}" width="${bwid}" height="${bh}" rx="${36 * u}"/><text x="${bx + pad * k}" y="${ty}" style="font-size:${45 * u * k}px">${head}</text>`;
      let px = bx + (pad + wid(head)) * k;
      for (const [v, c] of prices) {
        s += `<rect x="${px + 24 * u * k}" y="${mid1 - 18 * u}" width="${20 * u * k}" height="${36 * u}" rx="${10 * u * k}" style="fill:var(${c})"/><text x="${px + 54 * u * k}" y="${ty}" style="font-size:${45 * u * k}px">${this._ct(v)}</text>`;
        px += (54 * u + wid(this._ct(v))) * k;
      }
      s += '</g>';
    }

    // ballonnen
    const bh = Math.round(79 * u), pad = 54 * u, xl = this._homeX + 1, xr = this._homeX + view - 5;
    const plan = (i) => {
      // groen = prijs, geel eronder = terugleververgoeding
      const rows = [[this._ct(i.p), '']].concat(i.r === null ? [] : [[this._ct(i.r), 'back']]);
      const w = Math.max(...rows.map((l) => textW(l[0]))) + pad, h = rows.length * (bh + 3) - 3, cx = mid(i);
      const below = i.p < 0, tip = below ? y(deep(i)) : y(i.p);
      return { rows, w, h, cx, below, tip, x: Math.max(xl, Math.min(cx - w / 2, xr - w)), y: Math.max(1, below ? tip + 10 : tip - 14 - h - (hour ? 0 : 10)) };
    };
    const bubble = (b) => {
      // schuift een ballon opzij, dan wijst het lijntje schuin naar zijn eigen punt
      const sx = Math.max(b.x + 12, Math.min(b.cx, b.x + b.w - 12));
      return `<line class="stem" x1="${sx}" x2="${b.cx}" y1="${b.below ? b.y : b.y + b.h}" y2="${b.tip}"/>` + b.rows.map(([t, c], n) => {
        const lw = textW(t) + pad, lx = b.x + (b.w - lw) / 2, ly = b.y + n * (bh + 3);
        return `<g class="bub ${c}"><rect x="${lx}" y="${ly}" width="${lw}" height="${bh}" rx="${bh / 2}"/><text x="${lx + lw / 2}" y="${ly + bh / 2 + 14.5 * u}" text-anchor="middle">${t}</text></g>`;
      }).join('');
    };
    if (!this._block) {
      const mn = future.reduce((a, b) => (b.p < a.p ? b : a)), mx = future.reduce((a, b) => (b.p > a.p ? b : a));
      const a = plan(mn), b = plan(mx);
      const clash = () => mx !== mn && b.x < a.x + a.w + 4 && b.x + b.w + 4 > a.x && b.y < a.y + a.h + 4 && b.y + b.h + 4 > a.y;
      // eerst de duurste erboven; is daar geen plek, dan naast elkaar
      if (clash() && !b.below && a.y - b.h - 5 >= 1) b.y = a.y - b.h - 5;
      if (clash()) {
        const [l, r] = a.cx <= b.cx ? [a, b] : [b, a];
        l.x = Math.max(xl, Math.min(l.x, r.x - l.w - 5));
        r.x = Math.min(xr - r.w, Math.max(r.x, l.x + l.w + 5));
      }
      s += bubble(a); if (mx !== mn) s += bubble(b);
    }

    const sc = $('.scroll'), keep = sc.scrollLeft;
    sc.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Stroomprijzen, nu ${this._ct(cur.p)}">${s}</svg>`;
    // thuispositie: bij eerste keer, andere weergave, nieuwe breedte of nieuw uur/kwartier
    $('.arrow').style.top = base + 6 + 'px';
    const hk = [this._m, past, width, cur.t, this._block, last].join('|');
    if (this._goBest || !this._home || this._hk !== hk) sc.scrollLeft = this._homeX;
    else sc.scrollLeft = keep;
    this._home = true; this._hk = hk; this._goBest = false;
    this._scrub();
  }

  // losse laag boven de grafiek: alleen verschuiven, niets opnieuw tekenen
  _scrub() {
    const $ = (q) => this.shadowRoot.querySelector(q);
    const ch = $('.chart'), g = this._g;
    const sel = g && this._sel !== null ? g.items.find((i) => i.t === this._sel) : null;
    const was = ch.classList.contains('touch');
    if (!sel) { ch.classList.remove('touch', 'glide'); return; }
    ch.classList.toggle('glide', was);
    const px = (g.x(sel.t) + g.x(sel.end)) / 2 - $('.scroll').scrollLeft;
    const put = (q, tx, ty) => { const e = $(q); e.style.transform = `translate3d(${tx}px,${ty}px,0)`; return e; };
    put('.vline', px, 0).style.height = g.bot + 'px';
    const vals = [sel.p, 0].concat(sel.r === null ? [] : [sel.r]).map(g.y), a = Math.min(...vals);
    const veil = put('.veil', px - (g.bw || 0) / 2, a);
    veil.style.display = g.hour ? '' : 'none';
    veil.style.width = (g.bw || 0) + 'px'; veil.style.height = Math.max(...vals) - a + 'px';
    put('.d1', px, g.y(sel.p)).style.display = g.hour ? 'none' : '';
    put('.d2', px, g.y(sel.r || 0)).style.display = g.hour || sel.r === null ? 'none' : '';
    const m = Math.round((sel.t - g.cur.t) / 60000), am = Math.abs(m);
    const dur = am < 60 ? am + 'm' : Math.floor(am / 60) + 'u';
    const dot = (c, p) => `<span><i style="background:var(${c})"></i>${this._ct(p)}</span>`;
    const tip = $('.tip');
    tip.innerHTML = `<b style="font-weight:500">${epTime(sel.t)}</b><span>${m === 0 ? 'nu' : m > 0 ? 'over ' + dur : dur + ' geleden'}</span>`
      + dot(sel.t < g.cur.t ? '--ep-past' : sel.p > g.mean ? '--ep-high' : '--ep-low', sel.p) + (sel.r === null ? '' : dot('--ep-ret', sel.r));
    const full = g.width - 24, tw = tip.offsetWidth;
    tip.style.transform = `translate3d(${Math.max(0, Math.min(22 + px - tw / 2, full - tw))}px,0,0)`;
    ch.classList.add('touch');
  }
}
if (!customElements.get('energieprijzen-card')) customElements.define('energieprijzen-card', EnergieprijzenCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'energieprijzen-card', name: 'Energieprijzen', description: 'Stroomprijzen per uur en kwartier, met terugleverprijs (onofficieel, voor Zonneplan)', documentationURL: 'https://github.com/ThijsN94/energieprijzen-card', preview: true });
console.info(`energieprijzen-card ${EP_VERSION}`);
