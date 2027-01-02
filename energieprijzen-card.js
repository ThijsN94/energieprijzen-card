/*!
 * energieprijzen-card 2.1.0
 * Twee onofficiële kaarten voor Home Assistant bij de integratie "zonneplan_one":
 * energieprijzen-card (uur- en kwartierprijzen) en energie-inzichten-card (kosten en verbruik per dag, maand en jaar).
 * Er wordt niets geschakeld. Alleen de knop "Oudere gegevens ophalen" start een actie van de integratie. Niet gemaakt door of verbonden aan Zonneplan.
 * MIT-licentie - https://github.com/ThijsN94/energieprijzen-card
 */
const EP_VERSION = '2.1.0';
// Lettertype: Instrument Sans (SIL Open Font License 1.1); zonder internet valt de kaart terug op het lettertype van Home Assistant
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
  return_entity: ['sensor.zonneplan_electricity_returned_today'],
  return_year_entity: ['sensor.zonneplan_electricity_returned_this_year', 'sensor.zonneplan_teruggeleverd_dit_jaar'],
  use_cost_entity: ['sensor.zonneplan_electricity_delivery_costs_today'],
  return_cost_entity: ['sensor.zonneplan_electricity_production_costs_today'],
  gas_price_entity: ['sensor.zonneplan_current_tariff_gas', 'sensor.zonneplan_current_gas_tariff'],
};
// tempo van de ring (en het knipperen) in graden per seconde, gemeten aan de app: 727 W = 82, 2385 W = 251
const EP_BONUS_MAX = 7500; // kWh per jaar met zonnebonus
const EP_SPIN = 250; // basissnelheid in de CSS (1,44 s per rondje)
const epSpeed = (w) => Math.min(500, Math.max(12, 7.4 + 0.1023 * Math.abs(w)));

// vast kenmerk (translation_key) in de integratie: zo vinden we een sensor ook als hij anders heet
const EP_KEYS = {
  hour_entity: 'current_hourly_electricity_tariff', quarter_entity: 'current_quarter_hourly_electricity_tariff', power_entity: 'electricity_average',
  cost_entity: 'total_costs_today', usage_entity: 'electricity_consumption_today', solar_entity: 'yield_today', return_entity: 'electricity_returned_today',
  return_year_entity: 'electricity_returned_this_year', use_cost_entity: 'electricity_delivery_costs_today', return_cost_entity: 'electricity_production_costs_today',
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
    this._c = { title: 'Energieprijzen', show_ring: true, show_tiles: true, show_return: true, show_bonus: true, show_bonus_color: true, show_gas: true, show_battery: true, load_font: true, decimals: 2 };
    for (const [k, v] of Object.entries(config || {})) if (v !== undefined && v !== null && v !== '') this._c[k] = v;
    this._found = {}; this._none = {};
    let mode = this._c.default_mode === 'quarter' ? 'quarter' : 'hour';
    try { mode = localStorage.getItem('energieprijzen-mode') || mode; } catch (e) { /* geen opslag */ }
    this._mode = mode === 'quarter' ? 'quarter' : 'hour';
    this._block = 0;
    try { this._by = localStorage.getItem('energieprijzen-klaar') || ''; } catch (e) { this._by = ''; }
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
      for (const k of ['hour_entity', 'quarter_entity', 'power_entity', 'cost_entity', 'use_cost_entity', 'return_cost_entity', 'usage_entity', 'return_entity', 'return_year_entity', 'solar_entity', 'gas_entity', 'gas_price_entity', 'battery_entity', 'battery_state_entity']) {
        const id = EnergieprijzenCard.prototype._id.call(self, k);
        if (id) c[k] = id;
      }
    }
    return { ...c, show_ring: true, show_tiles: true, show_split: false, show_return: true, show_bonus: true, show_bonus_color: true, show_gas: true, show_battery: true, load_font: true };
  }

  static getConfigForm() {
    const ent = (name) => ({ name, selector: { entity: { domain: 'sensor' } } });
    const bool = (name) => ({ name, default: name !== 'show_split', selector: { boolean: {} } });
    const labels = {
      decimals: 'Decimalen centen', title: 'Titel boven de grafiek', default_mode: 'Weergave bij eerste gebruik', hour_entity: 'Uurprijzen (met forecast)',
      quarter_entity: 'Kwartierprijzen (met forecast)', power_entity: 'Actueel vermogen (P1- of Zonneplan-meter)', cost_entity: 'Kosten vandaag',
      usage_entity: 'Stroomverbruik vandaag', solar_entity: 'Zonopbrengst vandaag', return_entity: 'Teruggeleverd vandaag', return_year_entity: 'Teruggeleverd dit jaar', use_cost_entity: 'Kosten verbruik vandaag', return_cost_entity: 'Opbrengst teruglevering vandaag', show_split: 'Uitgebreide tegels', gas_entity: 'Gasverbruik vandaag', gas_price_entity: 'Gasprijs', show_gas: 'Gas tonen', battery_entity: 'Batterij geladen (%)', battery_state_entity: 'Batterij laadt of ontlaadt', show_battery: 'Batterij tonen', show_ring: 'Cirkel tonen', show_tiles: 'Tegels tonen',
      show_return: 'Terugleverprijs (geel) tonen', show_bonus: 'Zonnebonus meerekenen', show_bonus_color: 'Zonnebonus in andere kleur', battery_power_entity: 'Batterijvermogen (W of kW)', load_font: 'Eigen lettertype gebruiken',
    };
    const helpers = {
      decimals: 'Aantal cijfers achter de komma bij de prijzen.',
      default_mode: 'Daarna onthoudt elk apparaat je laatste keuze.',
      show_return: 'Alleen zichtbaar als de integratie een terugleverprijs geeft.',
      show_bonus: 'Uit: de prijs zonder bonus. Gaat vanzelf uit boven 7.500 kWh teruggeleverd dit jaar.',
      show_bonus_color: 'Aan: uren met zonnebonus zijn donkergeel. Uit: alles in dezelfde kleur geel.',
      show_split: 'Extra: een balkje en verdeling onder elk getal. Zet hiervoor eerst in Zonneplan ONE de sensoren Afname vandaag en Teruglevering vandaag (beide in €) aan; die staan standaard uit.',
      show_gas: 'Alleen zichtbaar als de integratie een gasverbruik of gasprijs geeft.',
      show_battery: 'Alleen zichtbaar als de integratie een batterijpercentage geeft.',
      load_font: 'Uit: de kaart gebruikt het lettertype van Home Assistant.',
    };
    for (const k of Object.keys(EP_ENTITIES)) helpers[k] = 'Leeg = automatisch: ' + EP_ENTITIES[k][0];
    helpers.hour_entity = 'Leeg = automatisch. Staat de uursensor uit, dan berekent de kaart de uren uit de kwartieren.';
    helpers.return_entity = 'Leeg = automatisch. Hiermee berekent de kaart welk deel van je zonnestroom je zelf gebruikt.';
    helpers.return_year_entity = 'Leeg = automatisch: sensor.zonneplan_teruggeleverd_dit_jaar (of de Engelse naam). Boven 7.500 kWh gaat de zonnebonus uit. Let op: de sensor telt alle teruglevering mee, dus dat kan iets te vroeg zijn.';
    helpers.use_cost_entity = 'Leeg = automatisch: Afname vandaag in euro. Staat in de integratie standaard uit; zet hem daar eerst aan.';
    helpers.return_cost_entity = 'Leeg = automatisch: Teruglevering vandaag in euro. Staat in de integratie standaard uit; zet hem daar eerst aan.';
    helpers.battery_power_entity = 'Niet verplicht. Kies hem zelf; dan zie je hoe hard de batterij laadt of ontlaadt.';
    helpers.gas_entity = helpers.gas_price_entity = 'Leeg = automatisch. Heb je geen gas, dan blijft dit gewoon leeg.';
    helpers.battery_entity = 'Leeg = automatisch de Zonneplan-batterij. Een ander merk kies je hier zelf.';
    helpers.power_entity = 'Leeg = automatisch: sensor.p1_meter_power, anders de Zonneplan-meter (ververst ongeveer elke 5 minuten).';
    return {
      schema: [
        { name: 'title', selector: { text: {} } },
        { name: 'default_mode', selector: { select: { mode: 'dropdown', options: [{ value: 'hour', label: 'Per uur' }, { value: 'quarter', label: 'Per kwartier' }] } } },
        { name: 'decimals', default: '2', selector: { select: { mode: 'dropdown', options: ['0', '1', '2'].map((value) => ({ value, label: value })) } } },
        ...['hour_entity', 'quarter_entity', 'power_entity', 'cost_entity', 'use_cost_entity', 'return_cost_entity', 'usage_entity', 'return_entity', 'return_year_entity', 'solar_entity', 'gas_entity', 'gas_price_entity', 'battery_entity', 'battery_state_entity', 'battery_power_entity'].map(ent),
        ...['show_ring', 'show_tiles', 'show_split', 'show_return', 'show_bonus', 'show_bonus_color', 'show_gas', 'show_battery', 'load_font'].map(bool),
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
      :host{display:block;--u:.33px;--ep-low:#2bdb72;--ep-high:#05a144;--ep-past:#cfcac5;--ep-ret:#fbd75b;--ep-bonus:#f0a400;--ep-retpast:#e3d6ab;--ep-none:rgba(128,128,128,.16);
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
      .tile{position:relative;background:var(--card-background-color,#fff);border-radius:calc(50*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.18);padding:calc(44*var(--u)) calc(36*var(--u)) calc(46*var(--u)) calc(40*var(--u));text-align:left;height:calc((330 + var(--sub,0))*var(--u));display:flex;flex-direction:column;align-items:flex-start;color:var(--ep-text)}
      .tile .ic{width:calc(52*var(--u));height:calc(56*var(--u));margin:0 0 auto calc(4*var(--u));fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
      .tile .go{position:absolute;right:calc(58*var(--u));top:calc(52*var(--u));width:calc(24*var(--u));height:calc(42*var(--u));fill:none;stroke:var(--ep-sub);opacity:.35;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
      .tile span{font-size:calc(39*var(--u));line-height:1.2;font-weight:480;color:var(--ep-sub);margin:0 0 calc(22*var(--u))}
      .tiles.cmp .tile{height:calc((262 + var(--sub,0))*var(--u));padding-top:calc(34*var(--u));padding-bottom:calc(30*var(--u))}.tiles.cmp .tile .go{top:calc(40*var(--u))}.tiles.cmp .tile span{margin-bottom:calc(10*var(--u))}.tiles.cmp{gap:calc(20*var(--u))}
      .tile .sub{height:calc(var(--sub,0)*var(--u));width:100%;font-size:calc(34*var(--u));line-height:1;color:var(--ep-sub);font-weight:480;white-space:nowrap}.sub>div{display:flex;align-items:center;height:calc(44*var(--u))}.sub>div>i{width:calc(14*var(--u));height:calc(27*var(--u));border-radius:9px;margin-right:calc(12*var(--u));flex:none}.sub>.bar2{gap:2px;height:calc(16*var(--u));margin:calc(16*var(--u)) 0 calc(8*var(--u));border-radius:9px;overflow:hidden}.sub>.bar2>i{width:auto;height:100%;min-width:2px;margin:0;border-radius:0}
      .tile b{font-size:calc(45.5*var(--u));line-height:1.2;font-weight:500;white-space:nowrap}
      @container (min-width:560px){.tiles.many{grid-auto-flow:row;grid-template-columns:repeat(var(--n),minmax(calc(300*var(--u)),1fr));margin:0 0 -4px;padding:0 0 4px}}
      @container (min-width:760px){.top{flex-direction:row;align-items:center;gap:32px}.ring{margin:0 20px}}
      .head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:calc(34*var(--u)) calc(20*var(--u));margin-bottom:26px}
      h2{font-size:calc(52.5*var(--u));line-height:1.2;font-weight:500;margin:0}
      .pill{background:var(--ep-chip);border-radius:calc(50*var(--u));height:calc(131*var(--u));box-sizing:border-box;padding:0 calc(44*var(--u));font-size:calc(45.5*var(--u));font-weight:500;display:flex;align-items:center;gap:calc(24*var(--u));white-space:nowrap}
      .bolt{width:calc(30*var(--u));height:calc(48*var(--u));fill:var(--ep-low)}
      .pills{display:flex;gap:calc(16*var(--u))}
      .sun{width:calc(50*var(--u));height:calc(50*var(--u));fill:#f7c531;stroke:#f7c531;stroke-width:2;stroke-linecap:round}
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
      .lbl{display:flex;align-items:center;justify-content:space-between;gap:8px}.by{display:flex;align-items:center;background:var(--ep-chip);color:var(--ep-text);border-radius:99px;white-space:nowrap;margin:calc(-14*var(--u)) 0}.by label{position:relative;padding:calc(24*var(--u)) calc(36*var(--u));cursor:pointer;overflow:hidden}.by.on label{padding-right:calc(10*var(--u))}.byx{display:none;padding:calc(24*var(--u)) calc(34*var(--u)) calc(24*var(--u)) calc(18*var(--u));background:none;border:0;min-height:0;color:inherit;cursor:pointer}.by.on .byx{display:block}.byx svg{display:block;width:calc(30*var(--u));height:calc(30*var(--u));fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}.by.on{background:#2d2d2d;color:#fff}.by input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0;padding:0}.by input::-webkit-calendar-picker-indicator{position:absolute;inset:0;width:100%;height:100%}
      .dl{stroke:var(--ep-text);stroke-width:1.5;stroke-dasharray:3 3}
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
        <button class="tile" data-more="cost_entity"><svg class="ic" viewBox="0 0 24 24" style="stroke:#5cc9a7"><circle cx="12" cy="12" r="10"/><path d="M16 8.3A4.6 4.6 0 1 0 16 15.7M7 10.8h6M7 13.3h6"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Kosten</span><b class="cost"></b><div class="sub"></div></button>
        <button class="tile" data-more="usage_entity"><svg class="ic" viewBox="-6 0 60 80" style="fill:#5de38d;stroke:none"><path d="M26 0 0 47h21v33l27-47H26z"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Stroom</span><b class="usage"></b><div class="sub"></div></button>
        <button class="tile" data-more="gas_entity"><svg class="ic" viewBox="0 1 24 26" style="fill:#8fc3e8;stroke:none"><path d="M12.6 1.5c.6 3.6-1.3 5.3-3.1 7.4C7.600 11.100 6 13 6 16a6 6 0 0 0 12 0c0-2.300-.9-4.200-2.200-5.900-.3 1.200-.9 2-1.900 2.600.5-4.100-.1-8.100-1.300-11.200z"/><path d="M12 21.300a3 3 0 0 1-3-3c0-1.700 1.200-2.700 2.300-4.100 1.900 1.100 3.700 2.400 3.700 4.300a3 3 0 0 1-3 2.800z" style="fill:#4f97cf"/><path d="M5.500 25.800h13" style="fill:none;stroke:#8fc3e8;stroke-width:1.700;stroke-linecap:round"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Gas</span><b class="gas"></b><div class="sub"></div></button>
        <button class="tile" data-more="battery_entity"><svg class="ic" viewBox="0 0 26 24" style="stroke:#8d79d6"><rect x="1.500" y="6" width="20" height="12" rx="3"/><path d="M24.300 10.500v3"/><rect class="soc" x="4" y="8.500" width="15" height="7" rx="1.200" style="fill:#8d79d6;stroke:none"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span class="batl">Batterij</span><b><i class="bat"></i> <small class="bats"></small></b><div class="sub"></div></button>
        <button class="tile" data-more="solar_entity"><svg class="ic" viewBox="0 0 24 24" style="stroke:#e8cf5a"><circle cx="12" cy="12" r="4.8"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4"/></svg><svg class="go" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg><span>Zon</span><b class="solar"></b><div class="sub"></div></button>
      </div></div></div>
      <div class="head"><div><h2 class="title"></h2></div><div class="pills"><div class="pill back"><svg class="sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg><span class="ret"></span></div><div class="pill">${EP_BOLT}<span class="now"></span></div><button class="pill gasp" data-more="gas_price_entity"><svg viewBox="2 1 20 26" style="fill:#8fc3e8;stroke:none"><path d="M12.6 1.5c.6 3.6-1.3 5.3-3.1 7.4C7.600 11.100 6 13 6 16a6 6 0 0 0 12 0c0-2.300-.9-4.200-2.200-5.900-.3 1.200-.9 2-1.900 2.600.5-4.100-.1-8.100-1.300-11.200z"/><path d="M12 21.300a3 3 0 0 1-3-3c0-1.700 1.200-2.700 2.300-4.100 1.900 1.100 3.700 2.400 3.700 4.300a3 3 0 0 1-3 2.800z" style="fill:#4f97cf"/><path d="M5.500 25.800h13" style="fill:none;stroke:#8fc3e8;stroke-width:1.700;stroke-linecap:round"/></svg><span class="gasv"></span></button></div></div>
      <div class="err" hidden></div>
      <div class="body"><div class="chart"><div class="axis"></div><div class="scroll"></div><div class="lay"><div class="veil"></div><div class="vline"></div><div class="dot d1"></div><div class="dot d2"></div></div><div class="tip"></div><button class="arrow"><svg viewBox="0 0 8 14"><path d="M7 1 1 7l6 6"/></svg></button></div>
      <div class="lbl"><span>Vind de goedkoopste reeks uren</span><div class="by"><label><span class="byt"></span><input type="time" aria-label="Klaar vóór"></label><button class="byx" aria-label="Tijd wissen"><svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></div></div>
      <div class="row"><div class="seg">${[0, 1, 2, 3, 4, 6].map((n) => `<button data-n="${n}">${n || 'Alle'}</button>`).join('')}</div>
      <button class="mode"></button></div><div class="best" hidden></div></div></ha-card>`;
    const $ = (q) => this.shadowRoot.querySelector(q);
    this.shadowRoot.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
      this._block = Number(b.dataset.n); this._sel = null; this._goBest = this._block > 0; this._render();
    }));
    // klaar vóór een tijd; zonder gekozen blok zoeken we meteen naar 1 uur
    const by = $('.by input');
    const setBy = (v) => { this._by = v; if (v && !this._block) this._block = 1; this._sel = null; this._goBest = this._block > 0; try { localStorage.setItem('energieprijzen-klaar', v); } catch (e) { /* geen opslag */ } this._render(); };
    by.addEventListener('change', () => setBy(by.value));
    by.addEventListener('click', () => { if (by.showPicker) try { by.showPicker(); } catch (e) { /* opent vanzelf */ } });
    $('.byx').addEventListener('click', () => { by.value = ''; setBy(''); });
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
    const soc = val('battery_entity'), bst = this._hass.states[this._id('battery_state_entity')], bs = bst ? String(bst.state).toLowerCase() : '';
    set('.bat', soc === null ? '–' : Math.round(soc) + '%');
    const bp = val('battery_power_entity'), bps = this._hass.states[this._id('battery_power_entity')], bw = bp === null ? null : Math.abs(bp) * (bps.attributes && bps.attributes.unit_of_measurement === 'kW' ? 1000 : 1);
    const bdo = bw !== null && bw < 15 ? 'in rust' : /discharg|ontla/.test(bs) ? 'ontlaadt' : /charg|laden|laadt/.test(bs) ? 'laadt' : /idle|standby|rust/.test(bs) ? 'in rust' : '', bkw = bw === null || bw < 15 ? '' : bw < 1000 ? Math.round(bw) + '\u00a0W' : nl(bw / 1000, 1) + '\u00a0kW';
    set('.batl', this._c.show_split === true || bw === null || !bdo ? 'Batterij' : 'Batterij ' + bdo);
    set('.bats', this._c.show_split === true ? '' : bw !== null ? bkw : /discharg|ontla/.test(bs) ? 'ontlaadt' : /charg|laden|laadt/.test(bs) ? 'laadt' : '');
    // zelfverbruik = (opgewekt - teruggeleverd) / opgewekt; met een batterij klopt die som niet
    const sol = val('solar_entity'), ret = val('return_entity');
    const self = sol > 0 && ret !== null && ret <= sol && !there('battery_entity') ? Math.round((sol - ret) / sol * 100) : null;
    set('.solar', kwh(sol)); 
    // verdeling onder in de tegels: een balkje met daaronder de bedragen
    const uc = val('use_cost_entity'), rc = val('return_cost_entity'), us = val('usage_entity'), G = 'var(--ep-low)', Y = 'var(--ep-bonus)', B = '#5b9cc4';
    const eur = (v) => (v < 0 ? '-' : '') + '€\u00a0' + nl(Math.abs(v), 2), parts = {};
    if (cost !== null && uc !== null && (Math.abs(uc) > 0.004 || Math.abs(rc || 0) > 0.004)) {
      const back = rc || 0, gasCost = there('gas_entity') ? cost - (uc - back) : 0;
      parts.cost_entity = [[G, Math.abs(uc), eur(uc)], [Y, Math.abs(back), eur(-back)]].concat(gasCost > 0.02 ? [[B, gasCost, eur(gasCost) + ' gas']] : []);
    }
    if (us > 0 && (uc || ret > 0)) parts.usage_entity = [[G, us, uc ? nl(uc / us * 100, 1) + ' ct/kWh' : 'van het net'], [Y, ret || 0, rc !== null && ret > 0 && (rc !== 0 || ret > 0.05) ? nl(rc / ret * 100, 1) + ' ct/kWh' : nl(ret || 0, ret < 1 ? 2 : ret < 100 ? 1 : 0) + ' kWh terug']];
    if (self !== null) parts.solar_entity = [[B, self, self + '% zelf'], [Y, 100 - self, 100 - self + '% terug']];
    if (soc !== null) parts.battery_entity = [['#8d79d6', Math.max(0, Math.min(100, soc)), [bdo, bkw].filter(Boolean).join(' ')], ['var(--ep-chip)', 100 - Math.max(0, Math.min(100, soc)), null]];
    const on = this._c.show_split === true; let most = 0;
    this.shadowRoot.querySelectorAll('.tile').forEach((e) => {
      const p = (on && e.style.display !== 'none' && parts[e.dataset.more] || []).filter((q, i) => i === 0 || q[1] > 0.004).filter((q) => q[1] > 0 || /solar|battery/.test(e.dataset.more)), el = e.querySelector('.sub');
      const h = p.length ? `<div class="bar2">${p.filter((q) => q[1] > 0).map((q) => `<i style="background:${q[0]};flex:${q[1]} 0 0"></i>`).join('')}</div>` + p.filter((q) => q[2]).map((q) => `<div><i style="background:${q[0]}"></i>${q[2]}</div>`).join('') : '';
      if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
      most = Math.max(most, p.length && p.filter((q) => q[2]).length);
    });
    tl.style.setProperty('--sub', most ? 40 + most * 44 : 0); tl.classList.toggle('cmp', most > 0);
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

  // zonnebonus: uit met de schakelaar, of zodra er dit jaar 7.500 kWh is teruggeleverd
  _bonus() {
    if (this._c.show_bonus === false) return false;
    const st = this._hass.states[this._id('return_year_entity')], n = st ? parseFloat(st.state) : NaN;
    const unit = st && st.attributes && st.attributes.unit_of_measurement;
    return !(Number.isFinite(n) && n * (unit === 'MWh' ? 1000 : unit === 'Wh' ? 0.001 : 1) >= EP_BONUS_MAX);
  }

  // terugleververgoeding in ct per tijdstip; per uur is dat het gemiddelde van de kwartieren
  _returns(items) {
    const st = this._c.show_return ? this._hass.states[this._id('quarter_entity')] : null;
    const bonus = this._bonus();
    const q = ((st && st.attributes.forecast) || []).map((e) => (bonus || e.return_price_base === undefined ? e : { ...e, return_price: e.return_price_base, bonus_active: false })).filter((e) => e.return_price !== undefined && e.return_price !== null)
      .map((e) => ({ t: new Date(e.start_date).getTime(), r: Number(e.return_price) * 100, b: e.bonus_active === true && this._c.show_bonus_color !== false })).filter((e) => Number.isFinite(e.r));
    for (const i of items) {
      const m = q.filter((e) => e.t >= i.t && e.t < i.end);
      i.b = m.filter((e) => e.b).length * 2 > m.length; i.r = m.length ? m.reduce((a, e) => a + e.r, 0) / m.length : null;
    }
  }

  // eerstvolgende keer dat het de gekozen tijd is
  _deadline() {
    if (!this._by) return 0;
    const [h, m] = this._by.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  _best(future) {
    const n = this._block * (this._m === 'hour' ? 1 : 4), dl = this._deadline();
    if (dl) future = future.filter((i) => i.end <= dl);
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
    this.style.setProperty('--ep-ret', this._c.show_bonus_color === false ? '#f7c531' : '');
    const key = [this._m, this._by, this._bonus(), this._c.show_bonus_color, this._block, !!this._past, width, Math.floor(now / (EP_HOUR / 12))].join('|');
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
    $('.byt').textContent = this._by ? 'klaar vóór ' + this._by : 'klaar vóór…'; $('.by').classList.toggle('on', !!this._by); if ($('.by input').value !== (this._by || '') && this.shadowRoot.activeElement !== $('.by input')) $('.by input').value = this._by || '';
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
      el.textContent = this._by ? `Vóór ${this._by} past er geen blok van ${this._block} uur meer.` : `Er zijn nog geen ${this._block} uur aan prijzen bekend.`;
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
    const dl = this._block && !past ? this._deadline() : 0;
    if (dl && dl < tEnd) s += `<line class="dl" x1="${x(dl)}" x2="${x(dl)}" y1="${top}" y2="${bot}"/>`;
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
          s += `<path d="M${l} ${y(i.r)}V${y(0) + d * k}q0 ${-d * k} ${k} ${-d * k}h${bw - 2 * k}q${k} 0 ${k} ${d * k}V${y(i.r)}z" fill="var(--ep-${gray ? 'retpast' : i.b ? 'bonus' : 'ret'})"/>`;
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
        // stukken met en zonder zonnebonus apart, elk in hun eigen geel
        const parts = []; for (const i of rf.filter(inBest)) { const q = parts[parts.length - 1]; if (q && q[0].b === i.b && q[q.length - 1].end === i.t) q.push(i); else parts.push([i]); }
        const yc = (q) => (q[0].b ? 'bonus' : 'ret');
        for (const q of parts) s += `<path d="${band(q, yellowFrom, (i) => i.r)}" fill="var(--ep-${yc(q)})" fill-opacity="${q[0].b ? '.6' : '.45'}"/>`;
        if (best) s += `<path d="${rl(rf)}" fill="none" stroke="var(--ep-retpast)" stroke-width="1.5"/>`;
        parts.forEach((q, n) => { const nx = parts[n + 1]; s += `<path d="${rl(q)}${nx && nx[0].t === q[q.length - 1].end ? `L${x(nx[0].t)} ${y(nx[0].r)}` : ''}" fill="none" stroke="var(--ep-${yc(q)})" stroke-width="1.6"/>`; });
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
      + dot(sel.t < g.cur.t ? '--ep-past' : sel.p > g.mean ? '--ep-high' : '--ep-low', sel.p) + (sel.r === null ? '' : dot(sel.b ? '--ep-bonus' : '--ep-ret', sel.r));
    const full = g.width - 24, tw = tip.offsetWidth;
    tip.style.transform = `translate3d(${Math.max(0, Math.min(22 + px - tw / 2, full - tw))}px,0,0)`;
    ch.classList.add('touch');
  }
}
// lettertype Instrument Sans (Latijns deel), meegeleverd zodat er niets van internet wordt geladen
// Copyright 2022 The Instrument Sans Project Authors, SIL Open Font License 1.1, zie OFL.txt
const EP_FONT = new FontFace('Energieprijzen Sans', 'url(data:font/woff2;base64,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)', { weight: '400 700' });

// ---------- Energie-inzichten ----------
// ---------------------------------------------------------------- inzichten: kosten, stroom, zon en gas per dag, maand en jaar
const EI_ICON = {
  chg: '<svg viewBox="0 0 24 24"><path d="M4 21.500V5a2.500 2.500 0 0 1 2.500-2.500h5A2.500 2.500 0 0 1 14 5v16.500M2.500 21.500h13M14 12h1.500a2 2 0 0 1 2 2v2.700a1.900 1.900 0 0 0 3.800 0V9.500L18 6.200"/><path d="M9.800 6.500 7 11.300h4L8.200 16"/></svg>',
  bat: '<svg viewBox="0 0 24 24"><rect x="1.5" y="6.5" width="18" height="11" rx="2.5"/><path d="M22.3 10.5v3"/><path d="M4.5 9.500h5v5h-5z" fill="currentColor"/></svg>',
  cost: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M16 8.3A4.6 4.6 0 1 0 16 15.7M7 10.8h6M7 13.3h6"/></svg>',
  power: '<svg viewBox="-16 0 80 80"><path d="M26 0 0 47h21v33l27-47H26z" style="fill:currentColor;stroke:none"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.8"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  gas: '<svg viewBox="0 0 24 24"><path d="M12 2.500c.5 4-5.500 6.500-5.500 12a5.500 5.500 0 0 0 11 0c0-2.500-1.200-4.300-2.300-5.600-.3 1.300-1 2-1.700 2.400.3-3.300-.3-6.800-1.500-8.800z"/></svg>',
};
const EI_TABS = { cost: 'Kosten', power: 'Stroom', gas: 'Gas', sun: 'Zon', bat: 'Batterij', chg: 'Laden' };
// statistieken die de integratie zelf bewaart; de code erachter verschilt per huis
const EI_STATS = {
  used: /^zonneplan_one:electricity_delivered_/, back: /^zonneplan_one:electricity_produced_/, gas: /^zonneplan_one:gas_/,
  cost: /^zonneplan_one:energy_supply_delivery_costs_(?!excl_tax)/, paid: /^zonneplan_one:energy_supply_production_compensation_(?!excl_tax)/,
};
const eiNl = (n, d) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const eiEur = (n) => (n === null ? '–' : (n < -0.004 ? '-' : '') + '€\u00a0' + eiNl(Math.abs(n), 2));
const eiQty = (n) => (n === null ? '–' : eiNl(n, Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 1 || n === 0 ? 1 : 2));

// ophalen van oudere gegevens: actie van Zonneplan ONE, per soort, met het bijbehorende meldingsnummer
const EI_FETCH = [['used', 'electricity', 'stroom', /zonneplan_one:electricity_delivered_/], ['cost', 'energy_supply_costs', 'kosten', /zonneplan_one:energy_supply_delivery_costs_/], ['gas', 'gas', 'gas', /zonneplan_one:gas_/]];

// is het ophalen halverwege gestopt, dan springt de teller daar terug; zo'n grote min kan in het echt niet
const EI_JUMP = { used: -1, back: -1, gas: -1, sun: -1 };
let EI_JOB = null, EI_LIVE = null;
const eiStore = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('energie-inzichten-' + k)); if (v === null) localStorage.removeItem('energie-inzichten-' + k); else localStorage.setItem('energie-inzichten-' + k, JSON.stringify(v)); } catch (e) { /* geen opslag */ } return null; };
const eiIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

class EnergieInzichtenCard extends HTMLElement {
  setConfig(c) {
    this._c = { load_font: true, show_fetch: true, default_tab: 'cost', default_period: 'day', ...c };
    this._tab = this._tab || this._c.default_tab; this._per = this._per || this._c.default_period; this._at = this._at || new Date();
    if (!this.shadowRoot) this._build();
    // andere keuze in de instellingen: opnieuw zoeken wat er te tonen is
    const pick = JSON.stringify(['solar_entity', 'battery_entity', 'show_solar', 'show_control', 'show_gas', 'gas_in_cost', 'show_battery', 'show_charge'].map((k) => (this._c[k] === undefined ? null : this._c[k])));
    if (this._picked !== undefined && this._picked !== pick && this._hass) { this._cache = {}; this._xc = {}; this._start(); }
    this._picked = pick;
    if (this._c.load_font && typeof EP_FONT !== 'undefined') EP_FONT.load().then((f) => document.fonts.add(f)).catch(() => {});
    this._draw();
  }
  static getStubConfig() { return { default_tab: 'cost', default_period: 'day', show_solar: true, show_control: true, show_gas: true, gas_in_cost: true, show_battery: true, show_charge: true, show_fetch: true, load_font: true }; }
  static getConfigForm() {
    const labels = { default_tab: 'Eerste tab', default_period: 'Eerste periode', solar_entity: 'Zonopbrengst vandaag', battery_entity: 'Batterijpercentage', show_solar: 'Live opwek, Modus en Systeem tonen', show_control: 'Energiesturing tonen', show_gas: 'Gas tonen', gas_in_cost: 'Gas meetellen bij Kosten', show_battery: 'Batterij tonen', show_charge: 'Laadpaal tonen', show_fetch: 'Knop om oudere gegevens op te halen', load_font: 'Eigen lettertype gebruiken' };
    const list = (o) => ({ select: { mode: 'dropdown', options: Object.entries(o).map(([value, label]) => ({ value, label })) } });
    return {
      schema: [{ name: 'default_tab', selector: list(EI_TABS) }, { name: 'default_period', selector: list({ day: 'Dag', month: 'Maand', year: 'Jaar' }) },
        { name: 'solar_entity', selector: { entity: { domain: 'sensor' } } }, { name: 'battery_entity', selector: { entity: { domain: 'sensor' } } }, ...['show_solar', 'show_control', 'show_gas', 'gas_in_cost', 'show_battery', 'show_charge', 'show_fetch'].map((name) => ({ name, default: true, selector: { boolean: {} } })), { name: 'load_font', default: true, selector: { boolean: {} } }],
      computeLabel: (s) => labels[s.name],
      computeHelper: (s) => ({
        show_solar: 'Knoppen op het tabblad Zon. Werkt vanzelf met zonnepanelen van Zonneplan. Je kunt er alleen mee kijken, niet schakelen.',
        show_control: 'Zet eerst in Zonneplan ONE de sensor Powerplay totaal aan, bij elke zonnepaneelinstallatie. Die staat standaard uit. Je vindt hem bij Instellingen > Apparaten en diensten > Zonneplan ONE.',
        show_gas: 'Werkt vanzelf als Zonneplan ONE je gasverbruik doorgeeft. Je hoeft niets aan te zetten.',
        gas_in_cost: 'Telt je gas mee op het tabblad Kosten. Werkt alleen als het tabblad Gas aanstaat.',
        show_battery: 'Werkt vanzelf met een Zonneplan-batterij. Zet voor het vermogen en de kleuren in de grafiek eerst in Zonneplan ONE de sensoren Vermogen en Powerplay-scenario aan. Die staan standaard uit.',
        show_charge: 'Werkt vanzelf met een Zonneplan-laadpaal. Zet voor het laadvermogen eerst in Zonneplan ONE de sensor Laadpaalvermogen aan. Die staat standaard uit.',
        show_fetch: 'De knop staat onderaan de kaart. Alleen beheerders zien hem.',
        battery_entity: 'Leeg = automatisch de Zonneplan-batterij. Ander merk? Kies hier het percentage.',
        solar_entity: 'Leeg = automatisch. Panelen van een ander merk? Kies dan hier je eigen sensor.',
      })[s.name],
    };
  }
  getCardSize() { return 9; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }

  set hass(h) {
    const first = !this._hass; this._hass = h;
    if (this.shadowRoot) this.shadowRoot.querySelector('ha-card').classList.toggle('dark', !!(h.themes && h.themes.darkMode));
    if (first) this._start(); else if (this._pv && this._pv.length && this._tab === 'sun') this._links();
  }
  // Live opwek, Modus en Systeem, zoals onder de grafiek in de app. Tikken opent de details; er wordt niets geschakeld.
  _links() {
    const el = this.shadowRoot && this.shadowRoot.querySelector('.links'); if (!el) return;
    const pv = this._pv || [], on = this._tab === 'sun' && pv.length > 0; el.hidden = !on; if (!on) { el._k = ''; return; }
    const S = this._hass.states, st = (id) => { const e = id && S[id]; return e && !/^(unknown|unavailable|)$/.test(e.state) ? e.state : null; }, age = (p) => { const t = st(p.seen); return t === null ? null : Date.now() - new Date(t).getTime(); };
    // 's nachts komt er geen nieuwe meting: dan is de opwek nul, maar het systeem nog gewoon verbonden
    const watt = (p) => { const v = st(p.w), a = age(p); return v === null ? null : a !== null && a > 1800000 ? 0 : +v; }, mode = (p) => { const v = st(p.mode); return v === null ? null : v === 'on' ? 'Slim automatisch' : 'Uit'; }, sys = (p) => { const a = age(p); return a === null ? 'Geen gegevens' : a < 86400000 ? 'Verbonden' : 'Geen verbinding'; };
    const same = (f) => { const l = pv.map(f).filter((v) => v !== null); return !l.length ? null : l.every((v) => v === l[0]) ? l[0] : 'Verschillend'; }, W = pv.map(watt).filter((v) => v !== null), sh = (v) => (v === null ? '–' : eiNl(v, 0) + ' watt');
    const list = [['w', 'Live opwek', sh(W.length ? W.reduce((a, b) => a + b, 0) : null), (p) => sh(watt(p)), '<svg class="f" viewBox="0 0 24 24"><path d="M14.500 1 4 14h6.500L9 23l11-13.500h-6.700z"/></svg>'],
      ['mode', 'Modus', same(mode), (p) => mode(p) || '–', '<svg viewBox="0 0 24 24"><path d="M7 17.500h7.500a6 6 0 0 0 6-6V4H13a6 6 0 0 0-6 6zM3 21.500 14 10.500"/></svg>'],
      ['seen', 'Systeem', same(sys), sys, '<svg viewBox="0 0 24 24"><path d="M3 4h18v10H3zM12 4v10M3 9h18"/><path d="M9.500 14h5v6h-5z" fill="var(--ep-sub)"/></svg>']].filter((q) => q[2] !== null);
    const go = '<svg class="go" viewBox="0 0 8 14"><path d="m1 1 6 6-6 6"/></svg>', esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const html = list.map(([k, n, v, f, ic]) => { const open = pv.length > 1 && this._open === k; return `<div class="lk${open ? ' open' : ''}"><button data-k="${k}"${pv.length > 1 ? ` aria-expanded="${open}"` : ''}>${ic}<b>${n}</b><em${k === 'w' ? ' class="w"' : ''}>${v}</em>${go}</button>${open ? pv.map((p, i) => `<button class="sub1" data-k="${k}" data-i="${i}"><b>${esc(p.name)}</b><em>${f(p)}</em></button>`).join('') : ''}</div>`; }).join('');
    if (el._k !== html) { el._k = html; el.innerHTML = html; }
  }
  connectedCallback() {
    EI_LIVE = this; if (!this._pie) this._pie = { dag: true, maand: false, ...eiStore('cirkels') }; this._job = EI_JOB || eiStore('melding'); // loopt er iets, of staat er nog een melding?
    this._ro = new ResizeObserver(() => this._draw()); this._ro.observe(this);
    // elke vijf minuten verversen, zo vaak komt er ook nieuwe data binnen
    this._timer = setInterval(() => { if (document.visibilityState === 'visible' && this._ids) this._load(true); }, 300000);
  }
  disconnectedCallback() { if (this._ro) this._ro.disconnect(); clearInterval(this._timer); }

  async _start() {
    try {
      const rows = await this._hass.callWS({ type: 'recorder/list_statistic_ids', statistic_type: 'sum' });
      const ids = {};
      for (const [k, re] of Object.entries(EI_STATS)) { const r = rows.find((x) => re.test(x.statistic_id)); if (r) ids[k] = r.statistic_id; }
      const has = new Set(rows.map((r) => r.statistic_id));
      const sun = [this._c.solar_entity, ...Object.values(this._hass.entities || {}).filter((e) => e.platform === 'zonneplan_one' && e.translation_key === 'yield_today').map((e) => e.entity_id), 'sensor.zonneplan_yield_today'].find((e) => e && has.has(e));
      if (sun) ids.sun = sun;
      // kosten van voor de definitieve dagkosten: de dagsensoren, die lopen vaak verder terug
      const old = (key, name) => [...Object.values(this._hass.entities || {}).filter((e) => e.platform === 'zonneplan_one' && e.translation_key === key).map((e) => e.entity_id), name].find((e) => has.has(e));
      const oc = old('electricity_delivery_costs_today', 'sensor.zonneplan_electricity_delivery_costs_today'), op = old('electricity_production_costs_today', 'sensor.zonneplan_electricity_production_costs_today');
      if (oc) ids[ids.cost ? 'costOld' : 'cost'] = oc;
      if (op) ids[ids.paid ? 'paidOld' : 'paid'] = op;
      // energiesturing (Powerplay): een teller per installatie, samen het bedrag uit de app
      this._ctl = this._c.show_control === false ? [] : Object.values(this._hass.entities || {}).filter((e) => e.platform === 'zonneplan_one' && e.translation_key === 'powerplay_total' && has.has(e.entity_id)).map((e) => e.entity_id);
      // batterij: percentage, vermogen en scenario horen bij hetzelfde apparaat
      const ents = Object.values(this._hass.entities || {}).filter((e) => e.platform === 'zonneplan_one'), se = ents.find((e) => e.translation_key === 'state_of_charge'), soc = this._c.battery_entity || (se && se.entity_id);
      this._bat = null;
      if (soc && this._c.show_battery !== false) {
        const own = se && soc === se.entity_id, of = (key, all) => { const e = own ? ents.find((q) => q.translation_key === key && (all || q.device_id === se.device_id)) : null; return e && e.entity_id; };
        this._bat = { soc, own, power: of('power'), state: of('battery_state'), scen: of('powerplay_scenario'), day: of('total_day') };
        for (const [k, id] of [['batE', [of('total_earned', true), this._bat.day].find((q) => has.has(q))], ['batIn', of('delivery_today')], ['batOut', of('production_today')]]) if (id && has.has(id)) ids[k] = id;
      }
      // laadpaal en de prijzen om gas- en laadkosten mee te berekenen
      const one = (key) => { const e = ents.find((q) => q.translation_key === key); return e && e.entity_id; }, ch = one('charge_point_energy_delivered_session');
      this._chg = null;
      if (ch && has.has(ch) && this._c.show_charge !== false) { ids.chg = ch; this._chg = { kwh: ch, state: one('charge_point_state'), power: one('charge_point_power'), cost: one('charge_point_session_cost'), km: one('charge_point_session_charged_distance') }; }
      // zonnepanelen: per installatie het vermogen, de modus en de laatste meting
      this._pv = this._c.show_solar === false ? [] : ents.filter((e) => e.translation_key === 'last_measured_value').map((e) => {
        const of = (k) => { const q = ents.find((x) => x.device_id === e.device_id && x.translation_key === k); return q && q.entity_id; }, d = (this._hass.devices || {})[e.device_id] || {};
        return { name: d.name_by_user || d.name || 'Zonnepanelen', w: e.entity_id, mode: of('powerplay_enabled'), seen: of('last_measured') };
      });
      this._price = { gas: one('current_gas_tariff') || 'sensor.zonneplan_current_gas_tariff', chg: one('current_electricity_tariff') || 'sensor.zonneplan_current_electricity_tariff' };
      this._ids = ids;
      this._tabs = ['cost', 'power', 'gas', 'sun', 'bat', 'chg'].filter((t) => (t === 'bat' ? this._bat : t === 'gas' && this._c.show_gas === false ? false : ids[t === 'power' ? 'used' : t]));
      if (!this._tabs.includes(this._tab)) this._tab = this._tabs[0];
      // alle maanden in een keer: nodig voor de jaren, en zo weten we hoe ver terug er gegevens zijn
      await this._findGap(); await this._load(false); await this._unfinished(); this._draw();
    } catch (e) { this._error = 'De statistieken konden niet worden geladen.'; console.warn('energie-inzichten-card', e); this._draw(); }
  }

  // begin en einde van de gekozen periode
  _range(per = this._per, at = this._at) {
    const y = at.getFullYear(), m = at.getMonth(), d = at.getDate();
    return per === 'day' ? [new Date(y, m, d), new Date(y, m, d + 1)] : per === 'month' ? [new Date(y, m, 1), new Date(y, m + 1, 1)] : [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
  }
  async _get(period, a, b) {
    const ctl = this._ctl || [], ids = Object.values(this._ids).concat(ctl);
    const r = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: a.toISOString(), end_time: b.toISOString(), statistic_ids: ids, period, types: ['change'], units: { energy: 'kWh', volume: 'm³' } });
    const o = {}, G = this._gap;
    if (G) for (const k of ['cost', 'paid']) {
      const g = G[k], e = new Date(G.b), m = new Date(e.getFullYear(), e.getMonth(), 1).getTime(); if (!g) continue;
      r[this._ids[k]] = (r[this._ids[k]] || []).map((x) => (new Date(x.start).getTime() === (period === 'month' ? m : G.b) ? { ...x, change: g.own === null ? (period === 'month' ? x.change - g.was : null) : x.change - g.was + g.own } : x));
    }
    for (const [k, id] of Object.entries(this._ids)) o[k] = (r[id] || []).filter((x) => x.change !== null && !(x.change < (EI_JUMP[k] || -25))).map((x) => [new Date(x.start).getTime(), x.change]);
    if (ctl.length) { const m = new Map(); for (const id of ctl) for (const x of r[id] || []) if (x.change !== null) { const t = new Date(x.start).getTime(); m.set(t, (m.get(t) || 0) + x.change); } o.ctl = [...m].sort((x, y) => x[0] - y[0]); }
    for (const k of ['cost', 'paid']) {
      if (!o[k + 'Old']) continue;
      if (this._exact === undefined) this._exact = await this._exactFrom(a, b);
      // een maand telt pas als definitief als hij vanaf de eerste dag compleet is
      const ok = (t) => t + 7200000 >= this._exact || (G && t <= G.a), good = o[k].filter((x) => ok(x[0])), seen = new Set(good.map((x) => x[0]));
      o[k] = o[k + 'Old'].filter((x) => !ok(x[0]) && !seen.has(x[0])).concat(good).sort((x, y) => x[0] - y[0]); delete o[k + 'Old'];
    }
    return o;
  }
  // is het ophalen van de kosten halverwege gestopt, dan zit er een gat en begint de teller daarna opnieuw: zoek die plek en het echte bedrag van die dag
  async _findGap() {
    this._gap = null; const { cost, paid } = this._ids; if (!cost || !/^zonneplan_one:/.test(cost)) return;
    try {
      const now = new Date(), r = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: new Date(now.getFullYear() - 5, 0, 1).toISOString(), end_time: now.toISOString(), statistic_ids: [cost, paid].filter(Boolean), period: 'day', types: ['change', 'sum'] });
      const d = (r[cost] || []).filter((x) => x.change !== null && x.change !== undefined), at = (x) => new Date(x.start).getTime(), hole = (i) => at(d[i]) - at(d[i - 1]) > 1.5 * 86400000;
      const j = d.findIndex((x, i) => i > 0 && x.change < (hole(i) ? -1 : -8)); if (j < 1) return;
      const b = at(d[j]), own = (rows) => { const x = (rows || []).find((q) => at(q) === b); return x ? { own: hole(j) && Math.abs(x.sum) < 60 ? x.sum : null, was: x.change } : null; };
      this._gap = { a: at(d[j - 1]), b, cost: own(r[cost]), paid: own(r[paid]) }; this._exact = b;
    } catch (err) { console.warn('energie-inzichten-card', err); }
  }
  // eerste dag met definitieve dagkosten
  async _exactFrom(a, b) {
    const id = this._ids.cost, ask = async (x, y, period) => ((await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: new Date(x).toISOString(), end_time: new Date(y).toISOString(), statistic_ids: [id], period, types: ['change'] }))[id] || []).filter((q) => q.change !== null)[0];
    const m = await ask(a, b, 'month'); if (!m) return Infinity;
    const d = await ask(new Date(m.start), new Date(new Date(m.start).getTime() + 32 * 86400000), 'day'); return new Date((d || m).start).getTime();
  }
  async _load(refresh) {
    const [a, b] = this._range(), key = this._per + a.getTime(), now = new Date();
    this._cache = this._cache || {};
    if (refresh || !this._cache.all) this._cache.all = await this._get('month', new Date(now.getFullYear() - 5, 0, 1), new Date(now.getFullYear() + 1, 0, 1));
    if (this._per !== 'year' && (refresh || !this._cache[key])) { this._draw(true); const got = await this._get(this._per === 'day' ? 'hour' : 'day', a, b); if (key.startsWith('day')) { got.price = await this._prices(a, b); if (this._bat) Object.assign(got, await this._battery(a, b)); } this._cache[key] = got; }
    if (this._per + this._range()[0].getTime() === key) this._draw();
    await this._extra(refresh);
  }

  // gemiddelde stroomprijs per uur, om de dagkosten over de uren te verdelen
  async _prices(a, b) {
    const e = Object.values(this._hass.entities || {}).find((x) => x.platform === 'zonneplan_one' && x.translation_key === 'current_electricity_tariff'), id = e ? e.entity_id : 'sensor.zonneplan_current_electricity_tariff';
    try {
      const r = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: a.toISOString(), end_time: b.toISOString(), statistic_ids: [id], period: 'hour', types: ['mean'] });
      return (r[id] || []).filter((x) => typeof x.mean === 'number').map((x) => [new Date(x.start).getTime(), x.mean]);
    } catch (err) { return []; }
  }
  // kosten van gas of laden: per uur verbruik maal de prijs van dat uur, alleen opgehaald als je dat tabblad bekijkt
  _gasCost() { return !!(this._ids && this._ids.gas && this._price && this._price.gas && this._c.show_gas !== false && this._c.gas_in_cost !== false); }
  async _extra(refresh) {
    const t = this._tab, src = t === 'cost' && this._gasCost() ? 'gas' : t; if (!this._ids || !this._ids[src] || !this._price || !this._price[src]) return;
    const [a, b] = this._range(), key = t + this._per + a.getTime(); this._xc = this._xc || {};
    if (this._xc[key] && !refresh) return;
    const id = this._ids[src], pid = this._price[src], ask = async (i, type) => ((await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: a.toISOString(), end_time: b.toISOString(), statistic_ids: [i], period: 'hour', types: [type], units: { energy: 'kWh', volume: 'm³' } }))[i] || []).filter((x) => typeof x[type] === 'number');
    try {
      const [q, p] = await Promise.all([ask(id, 'change'), ask(pid, 'mean')]), P = new Map(p.map((x) => [new Date(x.start).getTime(), x.mean]));
      let all = 0, got = 0, cost = 0; const M = new Map(), slot = (d) => (this._per === 'day' ? d.getHours() : this._per === 'year' ? d.getMonth() : d.getDate() - 1);
      for (const x of q) { const v = Math.max(0, x.change), pr = P.get(new Date(x.start).getTime()); all += v; if (pr !== undefined) { got += v; cost += v * pr; } const dd = new Date(x.start), k = this._per === 'year' ? dd.getMonth() * 100 + dd.getDate() : slot(dd), m = M.get(k) || [0, 0, 0]; m[0] += v; if (pr !== undefined) { m[1] += v; m[2] += v * pr; } M.set(k, m); }
      // ontbreekt van een klein deel de prijs, dan telt dat mee tegen het gemiddelde; ontbreekt er veel, dan geen bedrag
      this._xc[key] = got > 0 && got >= all * .9 ? { cost: cost * all / got, rate: cost / got * 100 } : { cost: null, rate: null };
      // per uur, dag of maand, voor het tabblad Kosten: dagen (of uren) zonder gasprijs tellen niet mee
      const Z = new Map(); for (const [k, [v, g, c]] of M) { const i = this._per === 'year' ? Math.floor(k / 100) : k, z = Z.get(i) || { q: 0, c: null, miss: false }; if (v <= 0.0005) z.c = z.c || 0; else if (g > 0 && g >= v * .9) { z.q += v; z.c = (z.c || 0) + c * v / g; } else z.miss = true; Z.set(i, z); }
      this._xc[key].slots = Z;
    } catch (err) { this._xc[key] = { cost: null, rate: null }; }
    if (this._tab === t && t + this._per + this._range()[0].getTime() === key) this._draw();
  }
  // verloop van het batterijpercentage: per vijf minuten zolang die bewaard zijn, daarvoor per uur; met het scenario van dat moment
  async _battery(a, b) {
    const id = this._bat.soc, sc = this._bat.scen, ask = async (period) => ((await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: a.toISOString(), end_time: b.toISOString(), statistic_ids: [id], period, types: ['mean'] }))[id] || []).filter((x) => typeof x.mean === 'number');
    const out = { soc: [], scen: [] };
    try {
      const [f, h] = await Promise.all([ask('5minute'), ask('hour')]), t0 = f.length ? new Date(f[0].start).getTime() : Infinity;
      out.soc = h.map((x) => [new Date(x.start).getTime() + 1800000, x.mean]).filter((x) => x[0] < t0).concat(f.map((x) => [new Date(x.start).getTime() + 150000, x.mean]));
      if (sc) { const q = await this._hass.callWS({ type: 'history/history_during_period', start_time: a.toISOString(), end_time: b.toISOString(), entity_ids: [sc], minimal_response: true, no_attributes: true, significant_changes_only: false }); out.scen = (q[sc] || []).map((x) => [(x.lu || x.lc) * 1000, x.s]); }
    } catch (err) { console.warn('energie-inzichten-card', err); }
    return out;
  }
  // kosten per uur: verbruik maal uurprijs, met het verschil naar verbruik verdeeld zodat het dagbedrag precies klopt
  _hours(D, a) {
    const src = (this._cache || {})['day' + a.getTime()], P = Array(24).fill(null), T = D.tot;
    for (const [t, v] of (src && src.price) || []) P[new Date(t).getHours()] = v;
    const used = D.s.used || [], need = used.filter((v) => v !== null).length, have = P.filter((v, i) => v !== null && used[i] !== null && used[i] !== undefined).length;
    if (!need || have < need / 2 || T.cost === null || T.cost === undefined) return null;
    const avg = P.filter((v) => v !== null).reduce((x, y) => x + y, 0) / P.filter((v) => v !== null).length;
    const split = (q, total) => { const U = q.reduce((x, y) => x + (y || 0), 0); if (!(U > 0)) return q.map(() => 0); const raw = q.map((v, i) => (v || 0) * (P[i] === null ? avg : P[i])), R = raw.reduce((x, y) => x + y, 0); return raw.map((v, i) => v + (total - R) * (q[i] || 0) / U); };
    const c = split(used, T.cost), p = D.s.back && T.paid ? split(D.s.back, T.paid) : null;
    return used.map((v, i) => (v === null ? null : c[i] - (p ? p[i] : 0) - ((D.s.ctl && D.s.ctl[i]) || 0) + ((D.s.gasCost && D.s.gasCost[i]) || 0)));
  }

  // gegevens van de gekozen periode: per vakje de waarden, en de totalen
  _data() {
    const [a, b] = this._range(), C = this._cache || {}, src = this._per === 'year' ? C.all : C[this._per + a.getTime()];
    if (!src) return null;
    const n = this._per === 'day' ? 24 : this._per === 'year' ? 12 : new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    const slot = (t) => { const d = new Date(t); return this._per === 'day' ? d.getHours() : this._per === 'year' ? d.getMonth() : d.getDate() - 1; };
    const s = {}, tot = {};
    for (const k of Object.keys(this._ids).concat((this._ctl || []).length ? ['ctl'] : [])) {
      s[k] = Array(n).fill(null); tot[k] = null;
      for (const [t, v] of src[k] || []) if (t >= a.getTime() && t < b.getTime()) { const i = slot(t); s[k][i] = (s[k][i] || 0) + v; tot[k] = (tot[k] || 0) + v; }
    }
    // zelfverbruik = opgewekt min teruggeleverd, alleen waar beide bekend zijn
    let sun = 0, self = 0;
    s.self = Array.from({ length: n }, (_, i) => {
      const y = s.sun ? s.sun[i] : null, r = s.back ? s.back[i] : null;
      if (y === null || r === null) return null;
      const v = Math.min(y, Math.max(0, y - r)); sun += y; self += v; return v;
    });
    tot.self = sun > 0 ? self / sun : null;
    // kosten: afname min vergoeding; het tarief alleen over de tijd waarvan de kosten bekend zijn
    s.net = Array.from({ length: n }, (_, i) => (s.cost && s.cost[i] !== null ? s.cost[i] - ((s.paid && s.paid[i]) || 0) - ((s.ctl && s.ctl[i]) || 0) : null));
    // alleen meetellen waar de kosten bekend zijn, dan klopt de optelling
    if (s.ctl && this._per !== 'day') tot.ctl = s.ctl.reduce((x, v, i) => x + (s.cost && s.cost[i] !== null ? v || 0 : 0), 0);
    tot.net = tot.cost === undefined || tot.cost === null ? null : tot.cost - (tot.paid || 0) - (tot.ctl || 0);
    let q = tot.used, r = tot.back;
    if (this._per !== 'day' && s.cost && s.used) { q = r = 0; s.cost.forEach((v, i) => { if (v !== null) { q += s.used[i] || 0; r += (s.back && s.back[i]) || 0; } }); }
    tot.rate = tot.cost !== null && tot.cost !== undefined && q > 0 ? tot.cost / q * 100 : null;
    tot.backRate = tot.paid !== null && tot.paid !== undefined && r > 0.005 ? tot.paid / r * 100 : null;
    tot.q = q; tot.r = r;
    tot.gap = !!(s.cost && s.used && this._per !== 'day' && s.used.some((v, i) => v !== null && s.cost[i] === null));
    return { n, s, tot };
  }
  _first() { const all = (this._cache || {}).all, l = all ? Object.entries(all).filter(([k, v]) => k !== 'ctl' && !/^(bat|chg)/.test(k) && v.length).map((x) => x[1]).map((v) => v[0][0]) : []; return l.length ? Math.min(...l) : Date.now(); }

  _build() {
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>
      :host{display:block}
      ha-card{--ep-text:var(--primary-text-color,#0c2b2b);--ep-sub:var(--secondary-text-color,#6b6b6b);--green:#5ae089;--yellow:#ebd35e;--blue:#96c4e5;--ic:#2ed36b;--hbt:#0c2b2b;--purple:#9c82d9;--bar:#5ecca5;--bp:#9f85e2;--gd:#17a34a;--bg:#5ecca5;--hp:#c2b0e4;--hs:#96c4e5;--sky:#96c4e5;--hpt:#0c2b2b;--pt:#0c2b2b;--hc:#e0dfdb;--hg:#5ae089;--hgt:#0c2b2b;--hy:#edd261;--hyt:#0c2b2b;--hb:#cbd9e6;--box:var(--card-background-color,#fff);--seg:#e6e6e4;--on:#fff;
        display:block;background:var(--primary-background-color,#f4f4f2);border:0;box-shadow:none;padding:12px;color:var(--ep-text);font-family:'Energieprijzen Sans',var(--ha-font-family-body,Roboto,sans-serif);font-size:calc(42*var(--u));line-height:1.25;-webkit-user-select:none;user-select:none}
      ha-card.dark{--gd:#11632f;--hs:#1a7fb5;--sky:#1a80b6;--hp:#64529a;--bp:#8a72c0;--bg:#3f9a78;--hpt:#fff;--ic:#1f9d50;--hbt:#fff;--bar:#1f9d50;--pt:#fff;--hc:var(--box);--hgt:#fff;--green:#1f9d50;--yellow:#b89f45;--blue:#5b8cad;--purple:#8a72c0;--hg:#1a7540;--hy:#97823c;--hyt:#fff;--hb:#37495a;--box:#232323;--seg:#1f1f1f;--on:#353535}
      button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
      button:focus-visible{outline:2px solid var(--green);outline-offset:2px}
      .seg{display:flex;background:var(--seg);border-radius:calc(44*var(--u));padding:calc(9*var(--u))}
      .seg button{flex:1;height:calc(118*var(--u));border-radius:calc(36*var(--u));color:var(--ep-sub);font-weight:480;display:flex;align-items:center;justify-content:center;gap:calc(22*var(--u))}
      .seg button[aria-pressed=true]{background:var(--on);color:var(--ep-text);box-shadow:0 1px 2px rgba(0,0,0,.14)}
      .tabs button[aria-pressed=true] svg{color:var(--c)}ha-card.dark .tabs button[aria-pressed=true]{color:var(--c)}
      .tabs svg{width:calc(50*var(--u));height:calc(50*var(--u));fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
      .heroes{display:grid;gap:calc(26*var(--u));margin-top:calc(34*var(--u))}
      .hero{border-radius:calc(46*var(--u));padding:calc(44*var(--u)) calc(50*var(--u));background:var(--box);box-shadow:0 1px 2px rgba(0,0,0,.1);display:flex;flex-direction:column;justify-content:flex-end;min-width:0}
      .hero span{color:var(--ep-sub);font-size:calc(42*var(--u));font-weight:480}
      .hero b{font-weight:550;font-size:calc(56*var(--u));margin-top:calc(18*var(--u));white-space:nowrap}
      .hero.big{height:calc(330*var(--u))}.hero.big b{font-size:calc(92*var(--u));letter-spacing:-.01em}.hero.big b small{font-size:.72em;font-weight:550}
      .hero.c{background:var(--hc)}ha-card:not(.dark) .hero.c{box-shadow:none}.hero.g{background:var(--hg);color:var(--hgt)}.hero.y{background:var(--hy);color:var(--hyt)}.hero.p{background:var(--hp);color:var(--hpt)}.hero.p span{color:inherit;opacity:.6}.bolt{width:calc(56*var(--u));height:calc(56*var(--u));fill:currentColor;vertical-align:-.16em;margin-right:calc(10*var(--u))}.tabs.many button:not([aria-pressed=true]) span{display:none}.tabs.many button[aria-pressed=true]{flex:1.9}.hero.s{background:var(--hs);color:var(--hbt)}.hero.s span{color:inherit;opacity:.65}.hero.b{background:var(--hb);color:var(--hbt)}
      .hero.g span,.hero.y span,.hero.b span{color:inherit;opacity:.72}
      .nav{display:flex;align-items:center;margin:calc(34*var(--u)) 0 calc(24*var(--u))}
      .nav>button.ar{width:calc(138*var(--u));height:calc(138*var(--u));border:1px solid color-mix(in srgb,var(--ep-sub) 38%,transparent);border-radius:calc(34*var(--u));display:flex;align-items:center;justify-content:center}
      .nav .ar svg{width:calc(28*var(--u));height:calc(48*var(--u));fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
      .nav .ar:disabled{opacity:.25;cursor:default}
      .when{flex:1;height:calc(138*var(--u));text-align:center;font-weight:500;font-size:calc(48*var(--u));display:flex;align-items:center;justify-content:center;gap:calc(26*var(--u))}
      .when:disabled{cursor:default}.when svg{width:calc(42*var(--u));height:calc(42*var(--u));fill:none;stroke:var(--ep-sub);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      .plot{position:relative;touch-action:pan-y}.plot svg{display:block;width:100%;overflow:visible}
      .plot text{fill:var(--ep-sub);font-size:calc(38*var(--u))}.plot .grid{stroke:color-mix(in srgb,var(--ep-sub) 26%,transparent);stroke-width:1}
      .plot.load svg{opacity:.35}.plot svg:not(.pie){pointer-events:none}.plot{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
      .plot path{transition:opacity .15s}.plot path.on{opacity:.3}ha-card{touch-action:pan-y}ha-card.sw{overflow:hidden}
      .plot .tip,.plot .vl,.plot .pt{animation:eitip .12s}@keyframes eitip{from{opacity:0}}
      .plot .tip{position:absolute;top:calc(-24*var(--u));left:0;height:calc(99*var(--u));box-sizing:border-box;padding:0 calc(36*var(--u));border-radius:calc(36*var(--u));background:#2d2d2d;color:#fff;font-size:calc(45*var(--u));display:flex;align-items:center;gap:calc(38*var(--u));white-space:nowrap;pointer-events:none;z-index:2;font-variant-numeric:tabular-nums}
      .plot .tip span{display:flex;align-items:center;gap:calc(16*var(--u))}.plot .tip i{width:calc(20*var(--u));height:calc(36*var(--u));border-radius:calc(10*var(--u))}
      .plot .vl{position:absolute;top:0;left:calc(-3*var(--u));width:calc(6*var(--u));background:color-mix(in srgb,var(--ep-sub) 42%,transparent);pointer-events:none}
      .plot .pt{position:absolute;left:calc(-15*var(--u));top:calc(-15*var(--u));width:calc(30*var(--u));height:calc(30*var(--u));box-sizing:border-box;border-radius:50%;border:2px solid var(--primary-background-color,#fff);pointer-events:none}.plot .pt[hidden]{display:none}
      .leg{display:flex;justify-content:center;gap:calc(50*var(--u));color:var(--ep-sub);font-size:calc(40*var(--u));height:calc(100*var(--u));align-items:center;white-space:nowrap}
      .leg i,.row i{display:inline-block;width:calc(20*var(--u));height:calc(36*var(--u));border-radius:calc(10*var(--u));margin-right:calc(22*var(--u));flex:none}
      .leg span{display:flex;align-items:center}.leg b{color:var(--ep-text);font-weight:550;margin-left:calc(14*var(--u))}
      .pie circle{transition:r .25s}.pie text{fill:var(--pt);font-size:calc(50*var(--u));font-weight:550}.pie text.o{fill:var(--ep-text);font-size:calc(42*var(--u));font-weight:500}.pie line{stroke:var(--ep-sub);opacity:.5;stroke-width:1.2}.pie text.s{font-size:calc(38*var(--u));font-weight:480;opacity:.8}
      h3{font-weight:550;font-size:calc(42*var(--u));margin:calc(54*var(--u)) 0 calc(24*var(--u))}
      .links{margin-top:calc(56*var(--u));display:flex;flex-direction:column;gap:calc(26*var(--u))}.links[hidden]{display:none}
      .lk{background:var(--box);border-radius:calc(46*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.1);overflow:hidden}
      .lk button{width:100%;min-height:max(44px,calc(170*var(--u)));padding:0 calc(50*var(--u));display:flex;align-items:center;gap:calc(34*var(--u));text-align:left;box-sizing:border-box}
      .lk button>b{flex:1;font-weight:520;font-size:calc(50*var(--u));min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lk button>em{font-style:normal;color:var(--ep-sub);font-size:calc(40*var(--u));white-space:nowrap}.lk button>em.w{background:color-mix(in srgb,var(--yellow) 24%,transparent);color:var(--ep-text);font-weight:500;border-radius:99px;padding:calc(20*var(--u)) calc(36*var(--u))}
      .lk svg{width:calc(56*var(--u));height:calc(56*var(--u));flex:none;fill:none;stroke:var(--ep-sub);stroke-width:1.9;stroke-linejoin:round;stroke-linecap:round;opacity:.65}.lk svg.f{fill:var(--ep-sub);stroke:none}.lk svg.go{width:calc(26*var(--u));height:calc(44*var(--u));stroke:var(--ep-text);opacity:1;transition:transform .2s}.lk.open svg.go{transform:rotate(90deg)}
      .lk .sub1{min-height:44px;padding-left:calc(140*var(--u));border-top:1px solid color-mix(in srgb,var(--ep-sub) 20%,transparent)}.lk .sub1>b{font-weight:450;font-size:calc(42*var(--u))}
      .rows{background:var(--box);border-radius:calc(46*var(--u));padding:calc(14*var(--u)) calc(50*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.1)}
      .row{display:flex;align-items:center;min-height:calc(112*var(--u));white-space:nowrap}.row span{flex:1;font-weight:480;display:flex;align-items:center;font-size:calc(46*var(--u))}
      .row em{font-style:normal;color:var(--ep-sub);font-size:calc(42*var(--u));margin-right:calc(40*var(--u))}.row b{font-weight:550;font-size:calc(46*var(--u));min-width:calc(170*var(--u));text-align:right}
      .row.sum{border-top:1px solid color-mix(in srgb,var(--ep-sub) 30%,transparent)}
      .note{color:var(--ep-sub);font-size:calc(38*var(--u));line-height:1.45;margin:calc(28*var(--u)) calc(50*var(--u)) 0}.note:empty{display:none}
      .fetch{margin:calc(44*var(--u)) 0 calc(10*var(--u));font-size:calc(40*var(--u))}
      .fetch .open{width:100%;min-height:44px;color:var(--ep-sub);text-decoration:underline;text-underline-offset:3px}
      .fetch.hint .open{background:var(--box);color:var(--ep-text);text-decoration:none;font-weight:500;border-radius:calc(40*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.1)}
      .box,.busy{background:var(--box);border-radius:calc(46*var(--u));padding:calc(44*var(--u)) calc(50*var(--u));box-shadow:0 1px 2px rgba(0,0,0,.1);max-width:560px;margin:0 auto}
      .fetch b{font-weight:550;font-size:calc(46*var(--u))}.fetch p{margin:calc(22*var(--u)) 0;color:var(--ep-sub);line-height:1.45}
.fetch .day{color:var(--ep-text);font-weight:500;margin-bottom:0}.fetch .msg{font-variant-numeric:tabular-nums}
      .box label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:500}
      .box input{font:inherit;font-size:16px;color:var(--ep-text);background:var(--seg);border:0;border-radius:10px;padding:10px 12px;min-height:44px;box-sizing:border-box;color-scheme:light}ha-card.dark .box input{color-scheme:dark;background:var(--on)}
      .acts{display:flex;gap:10px;margin-top:calc(34*var(--u))}.acts button,.done{flex:1;min-height:44px;border-radius:12px;background:var(--seg);font-weight:500}ha-card.dark .acts .no,ha-card.dark .done{background:var(--on)}.acts .yes{background:#15803d;color:#fff}.done{width:100%}
      .pb{height:8px;border-radius:9px;background:var(--seg);overflow:hidden;margin-top:calc(30*var(--u))}ha-card.dark .pb{background:var(--on)}.pb i{display:block;height:100%;width:0;background:var(--green);border-radius:9px;transition:width .4s}
      .seg.sub{margin-top:calc(26*var(--u))}.seg.sub[hidden]{display:none}
      .pr{display:flex;gap:calc(26*var(--u))}.pr .per{flex:1;min-width:0}
      .view{flex:none;width:calc(136*var(--u));border-radius:calc(44*var(--u));background:var(--seg);color:var(--ep-sub);display:flex;align-items:center;justify-content:center}.view[hidden]{display:none}.view svg{width:calc(62*var(--u));height:calc(62*var(--u));fill:currentColor}
      .err{padding:20px 8px;color:var(--ep-sub)}
      @container (min-width:640px){.wide{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:0 28px;align-items:start}.side h3{margin-top:calc(60*var(--u))}}
      .in{container-type:inline-size}
      [hidden]{display:none!important}
      @media (prefers-reduced-motion:no-preference){.bar{animation:up .28s ease-out both;transform-box:fill-box;transform-origin:bottom}@keyframes up{from{transform:scaleY(0)}}}
    </style><ha-card><div class="in">
      <div class="seg tabs" role="group" aria-label="Onderwerp"></div>
      <div class="err" hidden></div>
      <div class="wide"><div><div class="heroes"></div>
      <div class="nav"><button class="ar prev" aria-label="Vorige periode"><svg viewBox="0 0 8 14"><path d="M7 1 1 7l6 6"/></svg></button><button class="when" aria-live="polite"></button><button class="ar next" aria-label="Volgende periode"><svg viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg></button></div>
      <div class="plot"></div><div class="leg"></div>
      <div class="pr"><div class="seg per" role="group" aria-label="Periode"><button data-p="day">Dag</button><button data-p="month">Maand</button><button data-p="year">Jaar</button></div><button class="view" hidden></button></div><div class="seg sub" role="group" aria-label="Grafiek" hidden><button data-s="e">Opbrengst</button><button data-s="a">Activiteit</button></div></div>
      <div class="side"><div class="links" hidden></div><h3></h3><div class="rows"></div><p class="note"></p></div></div>
      <div class="fetch" hidden><button class="open"></button>
        <div class="box" hidden><b></b><p class="more"></p><div class="new"><p>Zonneplan ONE haalt je stroom, teruglevering en kosten op bij Zonneplan, en gas als je dat hebt. Kies de begindatum van je contract, of later.</p>
          <label>Vanaf <input type="date"></label>
          <p>Bewaarde statistieken vanaf die dag worden opnieuw ingevuld. Maak voor de zekerheid eerst een back-up van Home Assistant.</p></div>
          <p>Bij veel dagen last Zonneplan pauzes in. De kaart gaat dan vanzelf verder, maar het kan uren duren. Totalen kloppen pas als alles binnen is. Intussen kunnen de prijzen in Home Assistant even wegvallen.</p>
          <div class="acts"><button class="no">Annuleren</button><button class="yes">Ophalen</button></div></div>
        <div class="busy" hidden><b></b><div class="pb"><i></i></div><p class="day"></p><p class="msg"></p><button class="done" hidden>Melding sluiten</button></div></div>
    </div></ha-card>`;
    const r = this.shadowRoot, $ = (q) => r.querySelector(q);
    $('.tabs').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { this._tab = b.dataset.t; this._pick = this._pin = null; this._anim = true; this._draw(); this._extra(); } });
    // kosten van een maand of jaar als staafjes of als cirkels, net als in de app
    $('.view').addEventListener('click', () => { const k = this._per === 'day' ? 'dag' : 'maand'; this._pie[k] = !this._pie[k]; eiStore('cirkels', this._pie); this._pick = this._pin = null; this._anim = true; this._draw(); });
    $('.links').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return; const k = b.dataset.k, pv = this._pv;
      if (pv.length > 1 && b.dataset.i === undefined) { this._open = this._open === k ? null : k; this._links(); return; }
      const id = pv[+(b.dataset.i || 0)][k]; if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
    });
    $('.sub').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { this._act = b.dataset.s === 'a'; this._pick = this._pin = null; this._anim = true; this._draw(); } });
    $('.per').addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || b.dataset.p === this._per) return;
      // kijk je naar nu, dan blijf je bij nu; anders begin je vooraan in de gekozen periode (of bij het aangetikte vakje)
      const [a] = this._range(), isNow = this._isNow(), deeper = { year: 2, month: 1, day: 0 }[this._per] > { year: 2, month: 1, day: 0 }[b.dataset.p];
      if (this._pick !== null && this._pick !== undefined && deeper) this._at = this._per === 'year' ? new Date(a.getFullYear(), this._pick, 1) : new Date(a.getFullYear(), a.getMonth(), this._pick + 1);
      else this._at = isNow ? new Date() : a;
      if (this._at > new Date()) this._at = new Date();
      this._per = b.dataset.p; this._go();
    });
    const step = (n) => { const [a] = this._range(); this._at = this._per === 'day' ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + n) : this._per === 'month' ? new Date(a.getFullYear(), a.getMonth() + n, 1) : new Date(a.getFullYear() + n, 0, 1); this._go(); };
    $('.prev').addEventListener('click', () => step(-1)); $('.next').addEventListener('click', () => step(1));
    $('.fetch .open').addEventListener('click', () => {
      // voorstel: 1 januari van het jaar waarin je gegevens beginnen
      const f = new Date(this._first()), inp = $('.box input'), iso = eiIso;
      const y = f.getMonth() === 0 && f.getDate() === 1 ? f.getFullYear() - 1 : f.getFullYear();
      inp.max = iso(new Date(Date.now() - 86400000)); inp.value = iso(new Date(y, 0, 1)); this._box = true; this._draw();
    });
    $('.fetch .no').addEventListener('click', () => { this._box = false; this._draw(); });
    $('.fetch .yes').addEventListener('click', () => { if (this._resume) { this._box = false; this._fetchOld(this._resume); return; } const v = $('.box input').value; if (/^20\d\d-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00') < new Date()) { this._box = false; this._fetchOld(EI_FETCH.filter(([k]) => k !== 'gas' || this._ids.gas).map((f) => ({ f, from: v }))); } });
    $('.fetch .done').addEventListener('click', () => { this._job = EI_JOB = null; eiStore('melding', null); this._draw(); });
    $('.when').addEventListener('click', () => { if (!this._isNow()) { this._at = new Date(); this._go(); } });
    // vegen laat de waarde zien zolang je vinger op de grafiek ligt; na aantikken blijft hij staan
    const pl = $('.plot'), slotAt = (x) => { const g = this._g; if (!g) return null; return Math.max(0, Math.min(g.n - 1, Math.floor((x - pl.getBoundingClientRect().left - g.left) / g.w))); };
    const show = (p) => { if (p !== this._pick) { this._pick = p; this._mark(); } };
    let from = null, slide = false, slid = -1e4, hold = 0;
    const end = () => { clearTimeout(hold); if (slide) { slide = false; slid = performance.now(); this._pin = null; show(null); } from = null; };
    pl.addEventListener('touchstart', (ev) => {
      end(); if (ev.touches.length !== 1 || !this._info) return;
      from = { x: ev.touches[0].clientX, y: ev.touches[0].clientY }; hold = setTimeout(() => { if (from) { slide = true; show(slotAt(from.x)); } }, 220);
    }, { passive: true });
    pl.addEventListener('touchmove', (ev) => {
      if (!from) return;
      const t = ev.touches[0], dx = Math.abs(t.clientX - from.x), dy = Math.abs(t.clientY - from.y);
      if (!slide && dx > 6 && dx > dy) { clearTimeout(hold); slide = true; } else if (!slide && dy > 10) { clearTimeout(hold); from = null; return; }
      if (slide) show(slotAt(t.clientX));
    }, { passive: true });
    for (const e of ['touchend', 'touchcancel']) pl.addEventListener(e, end);
    pl.addEventListener('contextmenu', (ev) => ev.preventDefault());
    // tikken op een staaf opent die maand of dag; op de dag zelf blijft de waarde staan
    pl.addEventListener('click', (ev) => {
      if (performance.now() - slid < 400 || !this._info) return;
      const i = slotAt(ev.clientX); if (i === null) return;
      if (this._per === 'day') { this._pin = this._pin === i ? null : i; show(this._pin); return; }
      const [a] = this._range(), d = this._per === 'year' ? new Date(a.getFullYear(), i, 1) : new Date(a.getFullYear(), a.getMonth(), i + 1);
      if (d > new Date()) return;
      this._at = d; this._per = this._per === 'year' ? 'month' : 'day'; this._go();
    });
    // zijwaarts vegen naast de grafiek: naar het tabblad ernaast
    const card = $('ha-card'), parts = () => [...$('.in').children].filter((e) => !e.classList.contains('tabs')), move = (x) => { for (const e of parts()) e.style.transform = x ? `translateX(${x}px)` : ''; };
    let sw = null, go = 0;
    const next = () => this._tabs[this._tabs.indexOf(this._tab) - Math.sign(go)];
    card.addEventListener('touchstart', (ev) => {
      const p = ev.composedPath(); sw = null; go = 0;
      if (ev.touches.length !== 1 || !this._tabs || p.some((e) => e.classList && (e.classList.contains('tabs') || e.classList.contains('box') || (e === pl && this._info)))) return;
      sw = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, on: false };
    }, { passive: true });
    card.addEventListener('touchmove', (ev) => {
      if (!sw) return;
      const t = ev.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
      if (!sw.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { sw = null; return; } if (Math.abs(dx) < 12 || Math.abs(dx) <= Math.abs(dy)) return; sw.on = true; card.classList.add('sw'); }
      go = dx; move(next() ? dx : dx / 4);
    }, { passive: true });
    const drop = (ok) => {
      if (!sw) return; const on = sw.on, to = ok && Math.abs(go) > 60 ? next() : null, w = card.clientWidth; sw = null; if (!on) return;
      const start = to ? go - Math.sign(go) * w : next() ? go : go / 4; move(0);
      if (to) { this._tab = to; this._pick = this._pin = null; this._anim = true; this._draw(); this._extra(); }
      const ms = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 220;
      const done = parts().map((e) => e.animate([{ transform: `translateX(${start}px)` }, { transform: 'none' }], { duration: ms, easing: 'ease-out' }).finished); Promise.allSettled(done).then(() => { if (!sw) card.classList.remove('sw'); });
    };
    card.addEventListener('touchend', () => drop(true)); card.addEventListener('touchcancel', () => drop(false));
    pl.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse') show(slotAt(ev.clientX)); });
    pl.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') show(this._pin === undefined ? null : this._pin); });
  }
  // balkje met de waarde, en een lijn erbij; tekent de grafiek zelf niet opnieuw, dus het vegen loopt soepel
  _mark() {
    const el = this.shadowRoot.querySelector('.plot'), i = this._pick, on = this._info && this._g && i !== null && i !== undefined && i < this._g.n, d = on ? this._info(i) : null;
    el.querySelectorAll('path[data-i]').forEach((p) => p.classList.toggle('on', !!d && +p.dataset.i === i));
    let tip = el.querySelector('.tip'), ln = el.querySelector('.vl'), dot = el.querySelector('.pt');
    if (!d) { for (const e of [tip, ln, dot]) if (e) e.remove(); return; }
    if (!tip) { el.insertAdjacentHTML('beforeend', '<div class="vl"></div><div class="pt"></div><div class="tip"></div>'); tip = el.querySelector('.tip'); ln = el.querySelector('.vl'); dot = el.querySelector('.pt'); }
    tip.innerHTML = `<span>${d.name}</span>` + d.items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
    tip.style.transform = `translateX(${Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, d.x - tip.offsetWidth / 2))}px)`;
    ln.style.transform = `translateX(${d.x}px)`; ln.style.height = d.h + 'px';
    dot.hidden = d.y === undefined; if (d.y !== undefined) { dot.style.transform = `translate(${d.x}px,${d.y}px)`; dot.style.background = d.items[0][0]; }
  }
  // is het ophalen eerder gestopt? Bepaalt per soort vanaf welke dag het verder moet
  async _unfinished() {
    this._resume = null;
    const svc = (this._hass.services || {}).zonneplan_one;
    if (this._c.show_fetch === false || !(this._hass.user && this._hass.user.is_admin) || !(svc && svc.fetch_statistics)) return;
    const mem = eiStore('ophalen');
    const y = new Date().getFullYear(), ids = this._ids, ask = async (k, period, a, b) => ((await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: a.toISOString(), end_time: b.toISOString(), statistic_ids: [ids[k]], period, types: ['change'] }))[ids[k]] || []).filter((x) => x.change !== null).map((x) => [new Date(x.start), x.change]);
    const kinds = EI_FETCH.filter(([k]) => ids[k] && /^zonneplan_one:/.test(ids[k])), at = {}, month = {};
    if (this._gap) at.cost = eiIso(new Date(this._gap.a));
    for (const [k] of kinds) {
      const m = month[k] = await ask(k, 'month', new Date(y - 5, 0, 1), new Date(y + 1, 0, 1)), low = EI_JUMP[k] || -25, i = m.findIndex((x) => x[1] < low);
      if (i < 1 || at[k]) continue;
      const e = m[i][0], d = await ask(k, 'day', m[i - 1][0], new Date(e.getFullYear(), e.getMonth() + 1, 1)), j = d.findIndex((x) => x[1] < low);
      if (j > 0) at[k] = eiIso(d[j - 1][0]);
    }
    if (!Object.keys(at).length && !mem) return;
    let first = null;
    if (month.used && month.used.length) { const f = month.used[0][0], d = await ask('used', 'day', f, new Date(f.getFullYear(), f.getMonth() + 1, 1)); if (d.length) first = eiIso(d[0][0]); }
    const todo = kinds.map((f) => {
      const k = f[0], m = mem && mem.at ? mem.at[k] : undefined;
      if (at[k]) return { f, from: at[k], begin: first };
      if (mem) return m === 'done' ? null : { f, from: m || mem.from };
      return k !== 'used' && first && month[k].length && month[k][0][0] > new Date(first + 'T00:00') ? { f, from: first } : null;
    }).filter(Boolean);
    if (todo.length) this._resume = todo;
    // was de kaart nog bezig toen de app dichtging? Dan de draad weer oppakken
    if (todo.length && mem && mem.auto !== false && !EI_JOB && !eiStore('melding') && this._c.show_fetch !== false && this._hass.user && this._hass.user.is_admin) this._fetchOld(todo, mem);
  }
  // haalt de soorten na elkaar op; de voortgang lezen we uit de meldingen van de integratie
  async _fetchOld(todo, old) {
    if (EI_JOB && !EI_JOB.end) return;
    const job = EI_JOB = this._job = { pct: 0, text: old ? 'Stand opvragen.' : 'Bezig met starten.' }, day0 = (v) => new Date(v + 'T00:00').getTime(), now = Date.now(), nice = (v) => new Date(v + 'T00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
    const had = (old && old.begin) || {}, begin = todo.map((x) => [x.begin, had[x.f[0]], x.from].filter(Boolean).sort()[0]);
    const gone = Object.keys(had).filter((k) => !todo.some((x) => x.f[0] === k)).reduce((a, k) => a + Math.max(1, now - day0(had[k])), 0); // soorten die al klaar zijn
    const size = begin.map((v) => Math.max(1, now - day0(v))), all = size.reduce((a, b) => a + b, gone), start = begin.map(day0);
    const mem = { from: old ? old.from : todo.map((x) => x.from).sort()[0], at: {}, begin: Object.assign({}, had, Object.fromEntries(todo.map((x, i) => [x.f[0], begin[i]]))), since: old ? old.since || now - 10800000 : 0 }, keep = () => eiStore('ophalen', mem), live = () => (EI_LIVE && EI_LIVE._hass ? EI_LIVE : this);
    for (const [k] of EI_FETCH) { const x = todo.find((q) => q.f[0] === k); mem.at[k] = x ? x.from : 'done'; }
    keep(); this._draw();
    const tick = setInterval(() => { if (job.until) live()._progress(); }, 1000); // aftellen
    const pctOf = (i, v) => (size.slice(0, i).reduce((a, b) => a + b, gone) + Math.max(0, Math.min(size[i], day0(v) - start[i]))) / all * 100;
    job.pct = pctOf(0, todo[0].from);
    const show = (o) => { Object.assign(job, o); if (o.end) eiStore('melding', { text: o.text, fail: !!o.fail, end: true, at: Date.now() }); live()._job = job; live()._progress(); };
    let wake = null, unsub = null, since = 0, seen = {}, join = !!old;
    try {
      unsub = await this._hass.connection.subscribeMessage((ev) => {
        if (ev.type === 'current') seen = ev.notifications || {};
        // na een onderbroken verbinding komt alles opnieuw binnen: alleen meldingen van deze ronde tellen
        if (wake) for (const [id, n] of Object.entries(ev.notifications || {})) if (ev.type !== 'current' || new Date(n.created_at).getTime() > since) wake(id, n, ev.type);
      }, { type: 'persistent_notification/subscribe' });
      for (let i = 0, tries = 0; i < todo.length;) {
        const x = todo[i], [k, endpoint, name, re] = x.f, before = size.slice(0, i).reduce((a, b) => a + b, gone);
        const res = await new Promise((ok, fail) => {
          const quiet = () => { clearTimeout(job.tm); job.tm = setTimeout(() => fail(new Error('geen bericht')), 900000); };
          const at = (m) => (m ? { day: `Gebleven bij ${name} van ${nice(m[1])}`, pct: (before + Math.max(0, Math.min(size[i], day0(m[1]) - start[i]))) / all * 100 } : {});
          quiet(); since = join ? mem.since : Date.now() - 2000; mem.since = since; keep();
          wake = (id, n, type) => {
            if (!re.test(id) || type === 'removed') return;
            quiet();
            const title = n.title || '', msg = n.message || '', day = (/Fetched (\d{4}-\d\d-\d\d)/.exec(msg) || [])[1];
            if (/complete/.test(title)) ok(null);
            else if (/failed/.test(title)) { const at = (/Rate limit.* at (\d{4}-\d\d-\d\d)/.exec(msg) || [])[1]; if (at) ok({ at, t: new Date(n.created_at).getTime() || Date.now() }); else fail(new Error('mislukt')); }
            else if (/paused/.test(title)) { const sec = +(/waiting (\d+) seconds/.exec(msg) || [])[1] || 60, t = new Date(n.created_at).getTime() || Date.now(); show({ ...at(/ at (\d{4}-\d\d-\d\d)/.exec(msg)), text: 'Zonneplan vraagt even te wachten.', until: t + sec * 1000 }); }
            else if (day) { if (day > x.from) { mem.at[k] = day; keep(); } show({ pct: (before + Math.max(0, Math.min(size[i], day0(day) - start[i]))) / all * 100, day: `Bezig met ${name} van ${nice(day)}`, text: '', until: 0 }); }
          };
          if (join) { // alleen meekijken met wat Home Assistant al doet
            join = false;
            const hit = Object.entries(seen).find(([id, n]) => { const t = new Date(n.created_at).getTime(), age = Date.now() - t; return re.test(id) && t > since && age < (/complete|failed/.test(n.title) ? 43200000 : 600000); });
            if (hit) wake(hit[0], hit[1], 'current'); else fail(new Error('niets'));
            return;
          }
          live()._hass.callService('zonneplan_one', 'fetch_statistics', { endpoint, start_date: x.from }).catch(fail);
        });
        wake = null; clearTimeout(job.tm);
        const stop = res && res.at;
        if (!stop) { mem.at[k] = 'done'; keep(); show({ pct: (before + size[i]) / all * 100, day: '', text: `Klaar met ${name}.`, until: 0 }); i++; tries = 0; continue; }
        // kwam er in deze ronde weinig binnen, dan is een kwartier te kort: een uur wachten
        const pause = day0(stop) - day0(x.from) >= 60 * 86400000 ? 900000 : 3600000;
        // limiet bereikt: even wachten en verder vanaf de dag die niet lukte
        tries = stop > x.from ? 1 : tries + 1;
        if (stop > x.from) { x.from = stop; mem.at[k] = stop; keep(); }
        if (tries > 12) throw new Error('limiet');
        const end = res.t + pause;
        show({ day: `Gebleven bij ${name} van ${nice(x.from)}`, pct: (before + Math.max(0, Math.min(size[i], day0(x.from) - start[i]))) / all * 100, text: 'De limiet van Zonneplan is bereikt.', until: end });
        while (Date.now() < end) await new Promise((ok) => { job.tm = setTimeout(ok, 1000); });
        show({ text: 'Verder met ophalen.', until: 0 });
      }
      eiStore('ophalen', null);
      show({ pct: 100, day: '', until: 0, text: 'Opgehaald. De kaart wordt bijgewerkt.' });
      await new Promise((ok) => setTimeout(ok, 4000)); // de database schrijft de laatste dagen nog weg
      const me = live(); me._cache = {}; me._exact = undefined; await me._start();
      show({ end: true, at: Date.now(), text: 'Klaar. Oudere zonopbrengst kan Zonneplan ONE niet ophalen, die begint dus later.' });
    } catch (e) {
      if (e.message === 'niets') { EI_JOB = null; live()._job = null; return; }
      console.warn('energie-inzichten-card', e); mem.auto = false; keep();
      const why = { limiet: 'Zonneplan staat nu niet meer verzoeken toe. Tik later op Verdergaan, dan gaat de kaart door waar hij gebleven was.', 'geen bericht': 'Er kwam geen voortgang meer binnen. Kijk bij de meldingen van Home Assistant of tik later op Verdergaan.' }[e.message] || `Het ophalen is gestopt${/^mislukt$/.test(e.message) ? ': Zonneplan gaf voor een dag geen gegevens' : ''}. Van vóór de start van je contract zijn er geen gegevens.`;
      const me = live(); me._cache = {}; me._exact = undefined; await me._start(); show({ end: true, at: Date.now(), fail: true, text: why });
    } finally { clearInterval(tick); clearTimeout(job.tm); wake = null; if (unsub) unsub(); live()._draw(); }
  }
  _progress() {
    const j = this._job; if (!j || !this.shadowRoot) return; const $ = (q) => this.shadowRoot.querySelector(q);
    $('.busy b').textContent = j.fail ? 'Niet alles is opgehaald' : j.end ? 'Gegevens opgehaald' : `Gegevens ophalen, ${Math.round(j.pct)}%`;
    $('.pb').hidden = !!j.end; $('.pb i').style.width = j.pct + '%';
const left = j.until && !j.end ? Math.max(0, Math.ceil((j.until - Date.now()) / 1000)) : 0;
    $('.busy .day').textContent = j.end ? '' : j.day || ''; $('.busy .day').hidden = !!j.end || !j.day;
    $('.busy .msg').textContent = (j.end && j.at ? new Date(j.at).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ': ' : '') + [j.text, left ? `Verder over ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.` : '', j.end ? '' : 'Ga je uit de app, dan pakt de kaart het op zodra je terug bent.'].filter(Boolean).join(' ');
    $('.done').hidden = !j.end;
  }
  _isNow() { const [a, b] = this._range(), t = Date.now(); return t >= a.getTime() && t < b.getTime(); }
  _go() { this._pick = this._pin = null; this._anim = true; this._draw(); this._load(false).catch(() => { this._error = 'De statistieken konden niet worden geladen.'; this._draw(); }); }

  _draw(loading) {
    if (!this.shadowRoot) return;
    const $ = (q) => this.shadowRoot.querySelector(q), width = this.clientWidth;
    if (!width) return;
    const u = Math.min(width, 440) / 1189; $('ha-card').style.setProperty('--u', u + 'px');
    const none = this._ids && !this._tabs.length;
    $('.err').hidden = !(this._error || none); $('.wide').hidden = !!(this._error || none || !this._ids);
    $('.err').textContent = this._error || (none ? 'Geen statistieken van Zonneplan ONE gevonden. Heb je de integratie net geïnstalleerd? Probeer het dan over een uur nog eens.' : '');
    if (this._error || none || !this._ids) return;
    const u0 = (this.shadowRoot.querySelector('.tabs').clientWidth || 360) / 1189; // schaal voor de tussenruimte
    const col = { cost: 'var(--bar)', power: 'var(--ic)', gas: 'var(--sky)', sun: 'var(--yellow)', bat: 'var(--bp)', chg: 'var(--sky)' };
    const tabs = this._tabs.map((t) => `<button data-t="${t}" style="--c:${col[t]}" aria-label="${EI_TABS[t]}" aria-pressed="${t === this._tab}">${EI_ICON[t]}<span>${EI_TABS[t]}</span></button>`).join('');
    if ($('.tabs').dataset.h !== tabs) { $('.tabs').innerHTML = tabs; $('.tabs').dataset.h = tabs; }
    { const bar = $('.tabs'), key = bar.clientWidth + tabs; if (bar.clientWidth && bar._k !== key) { bar._k = key; bar.classList.remove('many'); const room = bar.clientWidth / this._tabs.length; bar.classList.toggle('many', [...bar.children].some((q) => q.firstElementChild.getBoundingClientRect().width + q.lastElementChild.getBoundingClientRect().width + 22 * u0 + 18 > room)); } }
    this.shadowRoot.querySelectorAll('.per button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === this._per)));
    const [a, b] = this._range(), now = this._isNow(), fmt = (o) => a.toLocaleDateString('nl-NL', o);
    const label = this._per === 'day' ? (now ? 'Vandaag' : fmt({ day: 'numeric', month: 'long', year: 'numeric' })) : this._per === 'month' ? fmt({ month: 'long', year: 'numeric' }) : 'Jaar ' + a.getFullYear();
    $('.when').innerHTML = label + (now ? '' : '<svg viewBox="0 0 20 20" aria-label="terug naar nu"><path d="M6.500 3 3 6.500 6.500 10M3.500 6.500h9a4 4 0 0 1 0 8H7"/></svg>'); $('.when').disabled = now;
    $('.next').disabled = now || b > new Date(); $('.prev').disabled = a.getTime() <= this._first();
    const D = this._data() || { n: this._per === 'day' ? 24 : this._per === 'year' ? 12 : 31, s: {}, tot: {} }, T = new Proxy(D.tot, { get: (o, k) => (o[k] === undefined ? null : o[k]) });
    const wait = loading || !this._data(), cap = label[0].toUpperCase() + label.slice(1), t = this._tab;
    const hero = (cls, name, v, unit = '') => `<div class="hero ${cls}"><span>${name}</span><b>${wait ? '…' : v}${unit ? ` <small>${unit}</small>` : ''}</b></div>`;
    const row = (c, name, q, v, sum) => `<div class="row${sum ? ' sum' : ''}"><span>${c ? `<i style="background:${c}"></i>` : ''}${name}</span>${q === null ? '' : `<em>${q}</em>`}<b>${v}</b></div>`;
    const since = (k) => { const all = this._cache.all[k]; return all && all.length ? new Date(all[0][0]).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }) : ''; };
    // begint de geschiedenis pas halverwege deze periode, dan zeggen we dat erbij
    const late = (k) => { const all = this._cache.all[k]; return all && all.length && this._per === 'year' && all[0][0] > a.getTime() && all[0][0] < b.getTime(); };
    const ct = (v) => (v === null ? '–' : eiNl(v, 2) + '\u00a0ct');
    const X = this._xc && this._xc[t + this._per + a.getTime()], H = $('.heroes'), S = D.s; let series = [], rows = '', title = '', note = '';
    if (t !== 'bat') $('.sub').hidden = true;
    if (t === 'cost') {
      // gas telt mee in het totaal, alleen waar ook de stroomkosten bekend zijn, dan klopt de optelling
      const G = this._gasCost(), busy = G && !X; let gq = 0, gc = null, miss = false;
      if (G && X) {
        D.s.gasCost = S.gas.map((v, i) => { const known = this._per === 'day' ? T.cost !== null : S.cost[i] !== null, z = X.slots && X.slots.get(i); if (!known || v === null) return null; if (!z) { if (v > 0.0005) miss = true; return null; } if (z.miss) miss = true; if (z.c === null) return null; gq += z.q; gc = (gc || 0) + z.c; return z.c; });
        if (T.net !== null && gc !== null) { T.net += gc; T.gasCost = gc; S.net = S.net.map((v, i) => (v === null ? null : v + (D.s.gasCost[i] || 0))); }
      }
      const net = busy && T.net !== null ? '…' : eiEur(T.net);
      H.style.gridTemplateColumns = '1fr'; H.innerHTML = hero('c', 'Verbruikskosten', net).replace('<b>', '<b style="font-size:calc(72*var(--u))">');
      series = [{ name: 'Verbruikskosten', c: 'var(--bar)', v: S.net, f: eiEur }]; title = 'Kostenopbouw';
      rows = row('var(--green)', 'Stroom', eiQty(T.q) + ' kWh', eiEur(T.cost)) + (this._ids.paid ? row('var(--yellow)', 'Teruglevering', (T.r ? eiQty(T.r) : '–') + ' kWh', eiEur(T.paid === null ? null : -T.paid)) : '') + ((this._ctl || []).length ? row('var(--purple)', 'Energiesturing', null, eiEur(T.cost === null ? null : -(T.ctl || 0))) : '') + (G ? row('var(--sky)', 'Gas', (gq ? eiQty(gq) : '–') + ' m³', busy ? '…' : eiEur(gc)) : '') + row('', 'Verbruikskosten', null, net, true);
      note = (late('cost') ? `De kosten zijn pas bekend vanaf ${since('cost')}. ` : '') + (this._ids.costOld && a.getTime() < this._exact && T.cost !== null ? `Kosten van vóór ${new Date(this._exact).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })} kunnen iets afwijken van de app. ` : '') + (D.tot.gap && !late('cost') ? `De kosten zijn pas bekend vanaf ${since('cost')}. ` : '') + (miss ? (gc === null ? 'Van deze periode is de gasprijs niet bewaard, dus gas telt niet mee. ' : 'Van een deel van deze periode is de gasprijs niet bewaard. Dat gas telt niet mee. ') : '') + (G && (gc !== null || busy) ? 'Gas is berekend met je verbruik en de gasprijs. Zonder vaste kosten, zoals netbeheer.' : 'Zonder gas en vaste kosten, zoals netbeheer.');
    } else if (t === 'power') {
      H.style.gridTemplateColumns = '1fr 1fr'; H.innerHTML = hero('big g', cap, eiQty(T.used), 'kWh').replace('<div', '<div style="grid-column:1/-1"') + hero('c', 'Kosten', eiEur(T.cost)) + hero('c', 'Gemiddeld tarief', ct(T.rate));
      series = [{ name: 'Stroomverbruik', c: 'var(--green)', v: S.used }].concat(this._ids.back ? [{ name: 'Teruglevering', c: 'var(--yellow)', v: S.back, neg: true }] : []); title = 'Jouw gemiddelde tarieven';
      rows = row('var(--green)', 'Stroomtarief', eiQty(T.used) + ' kWh', ct(T.rate)) + (this._ids.back ? row('var(--yellow)', 'Teruglevertarief', (T.back ? eiQty(T.back) : '–') + ' kWh', ct(T.backRate)) : '');
      note = (late('used') ? `Het verbruik is pas bekend vanaf ${since('used')}. ` : '') + (D.tot.gap ? `Kosten en tarieven zijn pas bekend vanaf ${since('cost')}.` : '');
    } else if (t === 'gas') {
      H.style.gridTemplateColumns = '1fr 1fr'; H.innerHTML = hero('big s', cap, eiQty(T.gas), 'm³').replace('<div', '<div style="grid-column:1/-1"') + hero('c', 'Gaskosten', X ? eiEur(X.cost) : '…') + hero('c', 'Gemiddeld tarief', X ? ct(X.rate) : '…'); note = X && X.cost !== null ? 'De gaskosten zijn berekend met je verbruik en de gasprijs van Zonneplan, zonder vaste kosten.' : X ? 'Van deze periode is de gasprijs niet bewaard, dus de kosten zijn niet bekend.' : '';
      series = [{ name: 'Gasverbruik', c: 'var(--sky)', v: S.gas, unit: 'm³' }];
    } else if (t === 'chg') {
      const C = this._chg, st = (id) => { const e = id && this._hass.states[id]; return e && !/^(unknown|unavailable|)$/.test(e.state) ? e : null; }, s1 = st(C.state), w = st(C.power), kw = st(C.kwh), eu = st(C.cost), km = st(C.km);
      H.style.gridTemplateColumns = '1fr 1fr'; H.innerHTML = hero('big s', cap, eiQty(T.chg), 'kWh').replace('<div', '<div style="grid-column:1/-1"') + hero('c', 'Laadkosten', X ? eiEur(X.cost) : '…') + hero('c', 'Gemiddeld tarief', X ? ct(X.rate) : '…');
      series = [{ name: 'Geladen stroom', c: 'var(--sky)', v: S.chg }];
      if (now && this._per === 'day') {
        const word = s1 ? (/charging/i.test(s1.state) ? 'Laadt' : /vehicle/i.test(s1.state) ? 'Auto aangesloten' : 'Stand-by') : null, pow = w && +w.state > 0 ? eiNl(+w.state * (w.attributes && w.attributes.unit_of_measurement === 'kW' ? 1000 : 1), 0) + ' watt' : null;
        title = 'Laatste laadsessie'; rows = (word ? row('', 'Status', pow, word) : '') + (kw ? row('', 'Geladen', null, eiQty(+kw.state) + ' kWh') : '') + (eu ? row('', 'Kosten', null, eiEur(+eu.state)) : '') + (km ? row('', 'Afstand', null, eiNl(+km.state, 0) + ' km') : '');
      }
      note = X && X.cost !== null ? 'De laadkosten zijn berekend met de stroomprijs per uur, zonder netverdiensten. Zonnestroom telt mee alsof je die inkoopt.' : X ? 'Van deze periode is de stroomprijs niet bewaard, dus de kosten zijn niet bekend.' : '';
    } else if (t === 'bat') {
      const B = this._bat, st = (id) => { const e = id && this._hass.states[id]; return e && !/^(unknown|unavailable)$/.test(e.state) ? e : null; }, kwh = (v) => eiQty(v === undefined ? null : v) + ' kWh', live = this._per === 'day' && now, has = (k) => !!this._ids[k];
      const pct = st(B.soc), pw = st(B.power), sc = st(B.scen), bs = st(B.state), word = bs ? (/discharg|ontla/i.test(bs.state) ? 'Ontlaadt' : /charg|laad|laden/i.test(bs.state) ? 'Laadt op' : 'In rust') : null;
      H.style.gridTemplateColumns = '1fr 1fr';
      const big = (n, v, x) => hero('big p', n, v, x).replace('<div', '<div style="grid-column:1/-1"'), inout = (has('batIn') ? hero('c', 'Geladen', kwh(T.batIn)) : '') + (has('batOut') ? hero('c', 'Ontladen', kwh(T.batOut)) : '');
      if (live) {
        const w = pw ? Math.abs(pw.state) * (pw.attributes && pw.attributes.unit_of_measurement === 'kW' ? 1000 : 1) : null, name = sc ? (/grid/.test(sc.state) ? 'Net ondersteunen' : 'Huisoptimalisatie') : w !== null && word ? word : w !== null ? 'Vermogen' : 'Batterij';
        const second = w !== null ? hero('c', name, `<svg class="bolt" viewBox="0 0 24 24"><path d="M14.500 1 4 14h6.500L9 23l11-13.500h-6.700z"/></svg>${eiNl(w, 0)} watt`) : word ? hero('c', name, word) : '';
        H.innerHTML = big('Batterijpercentage', pct ? eiNl(+pct.state, 0) : '–', '%') + (has('batE') ? hero('c', 'Vandaag', eiEur(T.batE === undefined ? null : T.batE)) + second : '');
        if (inout) { title = 'Jouw batterij'; rows = (has('batIn') ? row('var(--green)', 'Geladen', null, kwh(T.batIn)) : '') + (has('batOut') ? row('var(--gd)', 'Ontladen', null, kwh(T.batOut)) : ''); }
      } else H.innerHTML = (has('batE') ? big(`Opbrengst ${cap.charAt(0).toLowerCase()}${cap.slice(1)}`, eiEur(T.batE)) : '') + inout;
      // maand en jaar: opbrengst in euro's of wat er is geladen en ontladen
      const two = this._per !== 'day' && has('batE') && has('batIn') && has('batOut'), act = this._per !== 'day' && has('batIn') && has('batOut') && (this._act || !has('batE'));
      $('.sub').hidden = !two; this.shadowRoot.querySelectorAll('.sub button').forEach((q) => q.setAttribute('aria-pressed', String((q.dataset.s === 'a') === !!act)));
      series = act ? [{ name: 'Geladen', c: 'var(--green)', v: S.batIn }, { name: 'Ontladen', c: 'var(--gd)', v: S.batOut, neg: true }] : has('batE') ? [{ name: 'Opbrengst', c: 'var(--bp)', v: S.batE, f: eiEur }] : has('batOut') ? [{ name: 'Ontladen', c: 'var(--bp)', v: S.batOut }] : [];
      note = act ? 'Er wordt meestal iets minder ontladen dan geladen. Dat komt door omzetverlies en is normaal.' : this._per !== 'day' && !series.length ? 'Voor maand en jaar zijn er geen gegevens van deze batterij.' : this._per === 'day' && B.own && !B.scen ? 'Zet in Zonneplan ONE de sensor Powerplay-scenario aan, dan zie je ook wanneer de batterij het stroomnet helpt.' : '';
    } else {
      H.style.gridTemplateColumns = T.self === null && !wait ? '1fr' : '1.25fr 1fr'; H.innerHTML = hero('big y', cap, eiQty(T.sun), 'kWh') + (T.self === null && !wait ? '' : hero('big b', 'Zelfverbruik', T.self === null ? '–' : Math.round(T.self * 100) + '%'));
      series = [{ name: 'Productie', c: 'var(--yellow)', v: S.sun }].concat(S.self && S.self.some((v) => v !== null) ? [{ name: 'Zelfverbruik', c: 'var(--blue)', v: S.self, over: true }] : []); title = 'Jouw zonnestroom';
      const sf = T.self === null ? null : (S.self || []).reduce((x, y) => x + (y || 0), 0);
      rows = row('var(--yellow)', 'Opgewekt', null, eiQty(T.sun) + ' kWh') + (sf === null ? '' : row('var(--blue)', 'Zelf gebruikt', null, eiQty(sf) + ' kWh')) + (this._ids.back ? row('', 'Teruggeleverd', null, eiQty(T.back) + ' kWh', true) : '');
      const lb = this._ids.back && late('back') ? this._cache.all.back[0][0] : 0, ls = late('sun') ? this._cache.all.sun[0][0] : 0;
      note = ls && ls >= lb ? `De zonopbrengst en het zelfverbruik zijn pas bekend vanaf ${since('sun')}.` : lb ? `Teruglevering en zelfverbruik zijn pas bekend vanaf ${since('back')}.` : '';
    }
    this._links(); $('.side').hidden = !rows && $('.links').hidden; $('.rows').hidden = !rows; $('.side h3').textContent = title; $('.rows').innerHTML = rows; $('.note').textContent = wait ? '' : note;
    // knop voor oudere gegevens: alleen voor beheerders, en opvallend als er in deze periode iets ontbreekt
    const svc = this._hass.services && this._hass.services.zonneplan_one, may = this._c.show_fetch !== false && this._hass.user && this._hass.user.is_admin && svc && svc.fetch_statistics && !wait;
    const miss = !wait && t !== 'sun' && t !== 'bat' && t !== 'chg' && (late('used') || late('cost') || D.tot.gap || a.getTime() <= this._first());
    if (!wait) { $('.fetch').hidden = !may && !this._job; $('.fetch').classList.toggle('hint', !!miss); }
    const go = this._resume, nd = (v) => new Date(v + 'T00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
    if (!wait && go) $('.fetch').classList.add('hint');
    $('.fetch .open').textContent = go ? 'Het ophalen is niet afgemaakt. Verdergaan?' : miss ? 'Oudere gegevens ontbreken. Ophalen?' : 'Oudere gegevens ophalen';
    $('.box b').textContent = go ? 'Verdergaan met ophalen' : 'Oudere gegevens ophalen'; $('.new').hidden = !!go; $('.more').hidden = !go; $('.fetch .yes').textContent = go ? 'Verdergaan' : 'Ophalen';
    if (go) $('.more').textContent = `De kaart gaat verder met ${go.map((x) => `${x.f[2]} vanaf ${nd(x.from)}`).join(' en ')}.`;
    $('.fetch .open').hidden = !!(this._box || this._job); $('.box').hidden = !this._box || !!this._job; $('.busy').hidden = !this._job; this._progress();
    const day = this._per === 'day', hrs = t === 'cost' && day ? this._hours(D, a) : null, pies = this._pie || { dag: true };
    const pie = t === 'cost' && (day ? pies.dag || !hrs : pies.maand), vb = $('.view'), pv = pie ? 'bar' : 'pie';
    if (hrs && !pie) { series[0].v = hrs; if (!wait) $('.note').textContent = `De kosten per uur zijn berekend met je verbruik en de stroomprijs. Samen zijn ze precies het dagbedrag. ${note}`; }
    vb.hidden = t !== 'cost' || (day && !hrs); vb.setAttribute('aria-label', pie ? 'Toon als staafjes' : 'Toon als cirkels');
    if (vb.dataset.v !== pv) { vb.dataset.v = pv; vb.innerHTML = pie ? '<svg viewBox="0 0 24 24"><path d="M3 13h4v5H3zM9 9h4v9H9zM15 4h4v14h-4zM2 20h18v1.6H2z" transform="translate(1 -1)"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="15.6" cy="8" r="6.2"/><circle cx="5.4" cy="14" r="3.6"/><circle cx="14.8" cy="19" r="2.6"/></svg>'; }
    if (t === 'bat' && day) this._chartBat($('.plot'), $('.leg'), u, a); else this._chart($('.plot'), $('.leg'), series, D, T, u, pie, a);
    $('.plot').classList.toggle('load', !!wait);
  }

  // batterij over de dag: lijn met gekleurd vlak, paars als hij het stroomnet helpt en groen voor je eigen huis
  _chartBat(el, leg, u, a) {
    const W = el.clientWidth, h = 560 * u, top = 26 * u, left = 88 * u, bottom = 84 * u, src = (this._cache || {})['day' + a.getTime()] || {}, P = src.soc || [], Q = src.scen || [];
    const t0 = a.getTime(), t1 = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1).getTime(), x = (t) => left + (t - t0) / (t1 - t0) * (W - left), y = (v) => top + (100 - v) / 100 * (h - top);
    const kind = (t) => { let c = null; for (const q of Q) { if (q[0] > t) break; c = q[1]; } return c && /home/.test(c) ? 'bg' : 'bp'; };
    let s = '';
    for (let v = 0; v <= 100; v += 20) s += `<line class="grid" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 22 * u}" y="${y(v) + 13 * u}" text-anchor="end">${v}</text>`;
    for (let i = 0; i <= 24; i += 4) s += `<text x="${Math.min(x(new Date(a.getFullYear(), a.getMonth(), a.getDate(), i).getTime()), W - 44 * u)}" y="${h + 62 * u}" text-anchor="middle">${String(i % 24).padStart(2, '0')}:00</text>`;
    // stukken met dezelfde kleur; bij een gat van meer dan anderhalf uur stopt de lijn
    const parts = []; let cur = null;
    P.forEach((p, i) => {
      const k = kind(p[0]), gap = i && p[0] - P[i - 1][0] > 5400000;
      if (!cur || gap || cur.k !== k) { const from = cur && !gap ? cur.p[cur.p.length - 1] : null; cur = { k, p: from ? [from] : [] }; parts.push(cur); }
      cur.p.push(p);
    });
    for (const q of parts) { const d = q.p.map((p) => `${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('L'); s += `<path d="M${x(q.p[0][0]).toFixed(1)} ${y(0)}L${d}L${x(q.p[q.p.length - 1][0]).toFixed(1)} ${y(0)}z" fill="var(--${q.k})" opacity=".28"/><path d="M${d}" fill="none" stroke="var(--${q.k})" stroke-width="${Math.max(1.5, 6 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`; }
    const slots = Math.round((t1 - t0) / 900000); this._g = { left, w: (W - left) / slots, n: slots };
    this._info = (i) => { let hit = null; const m = t0 + (i + .5) * 900000; for (const p of P) if (Math.abs(p[0] - m) < 1900000 && (!hit || Math.abs(p[0] - m) < Math.abs(hit[0] - m))) hit = p; return hit && { x: x(hit[0]), y: y(hit[1]), h: y(0), name: new Date(hit[0]).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }), items: [[`var(--${kind(hit[0])})`, eiNl(hit[1], 0) + '%']] }; };
    if (!P.length) s += `<text x="${(W + left) / 2}" y="${h / 2}" text-anchor="middle">Geen verloop bekend van deze dag</text>`;
    el.innerHTML = `<svg height="${h + bottom}" role="img" aria-label="Batterijpercentage over de dag">${s}</svg>`; leg.style.display = '';
    const dot = (c, n) => `<span><i style="background:var(--${c})"></i>${n}</span>`;
    leg.innerHTML = Q.length ? dot('bp', 'Stroomnet helpen') + dot('bg', 'Huisoptimalisatie') : dot('bp', 'Batterijpercentage'); this._mark();
  }

  _chart(el, leg, series, D, T, u, pie, a) {
    const W = el.clientWidth, h = 560 * u, top = 26 * u, money = series.some((q) => q.f === eiEur), left = 88 * u + (money ? 14 * u : 0), bottom = 84 * u;
    this._g = this._info = null;
    if (pie) {
      // kosten zijn er alleen per dag: een cirkel, met de teruglevering ernaast
const R = 320 * u, gap = 12 * u, H = h + bottom + 100 * u, cy = H / 2;
      const all = [['Stroom', T.cost, 'green'], ['Teruglevering', -(T.paid || 0), 'yellow'], ['Energiesturing', -(T.ctl || 0), 'purple'], ['Gas', T.gasCost || 0, 'sky']].filter((q) => Math.abs(q[1] || 0) > 0.004), big = Math.max(0, ...all.map((q) => Math.abs(q[1])));
      const rad = all.map((q) => Math.max(27 * u, R * Math.sqrt(Math.abs(q[1]) / big))), tot = rad.reduce((x, y) => x + 2 * y, 0) + gap * Math.max(0, all.length - 1), k = Math.min(1, W / (tot || 1));
      let x = (W - tot * k) / 2, svg = ''; let pos = x; const spots = rad.map((v) => { const q = v * k, c = pos + q; pos += 2 * q + gap * k; return [c, q]; });
      all.forEach(([n, v, col], i) => {
        const q = rad[i] * k, cx = x + q, t = eiEur(v); x += 2 * q + gap * k;
        svg += `<circle cx="${cx}" cy="${cy}" r="${q}" fill="var(--${col})"><title>${n} ${t}</title></circle>`;
        if (q >= 125 * u) { svg += `<text x="${cx}" y="${cy - 4 * u}" text-anchor="middle">${t}</text><text class="s" x="${cx}" y="${cy + 46 * u}" text-anchor="middle">${n === 'Teruglevering' && q < 150 * u ? 'Terug' : n}</text>`; return; }
        // te klein voor tekst: bedrag erbuiten met een lijntje, om en om boven en onder
        const d = col === 'purple' ? -1 : 1, w = t.length * 11 * u, edge = W + 14 * u;
        // schuif het bedrag opzij, of zet het verder weg, tot het vrij is van de cirkel ernaast
        let far = 88 * u, tx = cx;
        for (; far < 260 * u; far += 14 * u) {
          const near = q + far - 8 * u; let left = w - 14 * u, right = edge - w;
          spots.forEach(([bx, br], j) => { if (j === i || near >= br) return; const half = Math.sqrt(br * br - near * near) + 12 * u + w; if (j < i) left = Math.max(left, bx + half); else right = Math.min(right, bx - half); });
          tx = Math.max(left, Math.min(right, cx)); if (left <= right && Math.abs(tx - cx) < w) break;
        }
        svg += `<line x1="${cx}" x2="${cx}" y1="${cy + d * (q + 18 * u)}" y2="${cy + d * (q + far)}"/><text class="o" x="${tx}" y="${cy + d * (q + far + 30 * u) + 14 * u}" text-anchor="middle">${t}</text>`;
      });
      el.innerHTML = `<svg class="pie" height="${H}" role="img" aria-label="${all.map((q) => `${q[0]} ${eiEur(q[1])}`).join(', ') || 'Nog geen kosten'}">${svg || `<text class="o" x="${W / 2}" y="${cy}" text-anchor="middle">${T.cost === null ? 'Nog geen kosten bekend' : eiEur(0)}</text>`}</svg>`;
      leg.innerHTML = ''; leg.style.display = 'none'; return;
    }
    leg.style.display = '';
    const all = series.flatMap((s) => s.v || []).filter((v) => v !== null), up = Math.max(0, ...all), neg = series.find((s) => s.neg);
    const lo = Math.min(0, ...all, ...(neg && neg.v ? neg.v.map((v) => -(v || 0)) : []));
    const raw = (up - lo || 1) / 5, mag = 10 ** Math.floor(Math.log10(raw)), tiny = !money && up > 0 && up <= .35 && lo > -.35, step = tiny ? .05 : [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-9);
    const max = tiny ? .35 : Math.max(step, Math.ceil(up / step - 1e-9) * step), min = lo < -1e-9 && -lo < step * .5 ? Math.min(lo * 1.1, -step * .15) : Math.floor(lo / step + 1e-9) * step, y = (v) => top + (max - v) / (max - min) * (h - top);
    const w = (W - left) / D.n, bw = Math.max(2, Math.min(w * .58, 30 * u)); let s = '';
    const dec = step < 1 ? (step * 10 % 1 ? 2 : 1) : step % 1 ? 1 : 0;
    for (let v = Math.ceil(min / step - 1e-9) * step, i = 0; v <= max + step / 2 && i < 20; v += step, i++) s += `<line class="grid" x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 22 * u}" y="${y(v) + 13 * u}" text-anchor="end">${(v < -1e-9 ? '-' : '') + (money ? '€' : '') + (money ? eiNl(Math.abs(v) < 1e-9 ? 0 : Math.abs(v), dec) : eiNl(Math.abs(v) < 1e-9 ? 0 : Math.abs(v), dec).replace(/(,\d*?)0+$/, '$1').replace(/,$/, ''))}</text>`;
    const anim = this._anim ? ' class="bar"' : ''; this._anim = false;
    for (let i = 0; i < D.n; i++) {
      const x = left + i * w + (w - bw) / 2;
      for (const q of series) {
        const v = q.v && q.v[i]; if (!v) continue;
        const val = q.neg ? -v : v, t0 = y(Math.max(0, val)), hh = Math.max(2, Math.abs(y(val) - y(0)));
        // onderaan recht, bovenaan rond; het blauwe deel loopt recht door in het gele
        const r = Math.min(bw / 2, hh), flat = q.over && series[0].v[i] - v > 0.02 * max;
        s += `<path${anim} data-i="${i}" fill="${q.c}" d="${val < 0 ? `M${x} ${y(0)}h${bw}v${hh - r}a${bw / 2} ${r} 0 0 1 ${-bw} 0z` : flat ? `M${x} ${y(0)}v${-hh}h${bw}v${hh}z` : `M${x} ${y(0)}v${-(hh - r)}a${bw / 2} ${r} 0 0 1 ${bw} 0v${hh - r}z`}"><title></title></path>`;
      }
      const name = this._per === 'day' ? i : this._per === 'year' ? ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][i] : i + 1;
      if (this._per === 'year' || (this._per === 'day' ? i % 3 === 0 : i % 2 === 0)) s += `<text x="${x + bw / 2}" y="${h + 62 * u}" text-anchor="middle"${this._per === 'year' ? ` style="font-size:${34 * u}px"` : ''}>${name}</text>`;
    }
    el.innerHTML = `<svg height="${h + bottom}" role="img" aria-label="${series.map((q) => q.name).join(' en ')}">${s}</svg>`;
    this._g = { left, w, n: D.n };
    this._info = (i) => ({ x: left + (i + .5) * w, h,
      name: this._per === 'day' ? `${i}:00–${i + 1}:00` : new Date(a.getFullYear(), this._per === 'year' ? i : a.getMonth(), this._per === 'year' ? 1 : i + 1).toLocaleDateString('nl-NL', this._per === 'year' ? { month: 'long' } : { day: 'numeric', month: 'short' }),
      items: series.map((q) => { const v = q.v && q.v[i] !== undefined ? q.v[i] : null; return [q.c, q.f ? q.f(v) : (v !== null && Math.abs(v) < .005 ? '0' : eiQty(v === null ? null : q.neg ? -v : v)) + (v === null ? '' : ' ' + (q.unit || 'kWh'))]; }) });
    leg.innerHTML = series.map((q) => `<span><i style="background:${q.c}"></i>${q.name}</span>`).join(''); this._mark();
  }
}
if (!customElements.get('energie-inzichten-card')) customElements.define('energie-inzichten-card', EnergieInzichtenCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'energie-inzichten-card', name: 'Energie-inzichten', description: 'Kosten, stroom, gas, zon, batterij en laadpaal per dag, maand en jaar (onofficieel, voor Zonneplan)', documentationURL: 'https://github.com/ThijsN94/energieprijzen-card' });

if (!customElements.get('energieprijzen-card')) customElements.define('energieprijzen-card', EnergieprijzenCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'energieprijzen-card', name: 'Energieprijzen', description: 'Stroomprijzen per uur en kwartier, met terugleverprijs (onofficieel, voor Zonneplan)', documentationURL: 'https://github.com/ThijsN94/energieprijzen-card', preview: true });
console.info(`energieprijzen-card ${EP_VERSION}`);
