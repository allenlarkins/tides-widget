const M = Modifier, P = ColorProvider, { Normal, Medium, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: P("#A5DDFE", "#012A3E"), ink: P("#012333", "#E5F4FE"), soft: P("#204E66", "#A5C0CF"), muted: P("#24536C", "#8EADBD"), box: P("#7DCFFE", "#003A54"), line: P("#5E8DA7", "#587787"), accent: P("#024E6E", "#85D2FE"), onAccent: P("#FFFFFF", "#012A3E"), track: P("#83B6D3", "#3A5D6E"), band: P("#024E6E", "#024E6E"), onBand: P("#FFFFFF", "#E5F4FE"), softOnBand: P("#B8CDD6", "#A5C6D6"), markOnBand: P("#A5DDFE", "#85D2FE") };
const MARINE = p => "https://marine-api.open-meteo.com/v1/marine?latitude=" + p.lat.toFixed(2) + "&longitude=" + p.lon.toFixed(2) + "&hourly=sea_level_height_msl,sea_surface_temperature&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=3&cell_selection=sea";
const GEO = "https://geocoding-api.open-meteo.com/v1/search?name=";
const HOUR = 3600000;

// from start.js and parts.js, as they are
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '\u2E7F' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const hero = (K, value, room, m = M, most = 34) => say(value, heroSize(value, room, most), FontWeight.Bold, K.ink, m, { maxLines: 2 });
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};

const isF = ctx => (ctx.state.unit ?? ctx.units.temperature) === "fahrenheit";
const fromIp = async url => {   // the phone's rough place, from its connection
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json(), lat = +j.latitude, lon = +j.longitude;
  if (j.success === false || !isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) throw new Error("No place");
  return { name: j.city || j.region || "Near me", lat, lon };
};
const at = (t, list, x) => { const i = (x - t.t0) / HOUR, a = Math.floor(i), v0 = list[a], v1 = list[a + 1] ?? v0; return v0 == null ? null : v1 == null ? v0 : v0 + (v1 - v0) * (i - a); };

widget = {
  initialState: { pin: null, where: null, t: null, unit: null },
  refreshMinutes: 1440,
  leftOut: { small: ["refresh"], tall: ["refresh"] },
  async load(ctx) {
    let here = ctx.state.pin;
    if (!here) { try { here = await fromIp("https://ipwho.is/"); } catch (e) { here = await fromIp("https://get.geojs.io/v1/ip/geo.json"); } }
    const r = await fetch(MARINE(here));
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json(), h = d.hourly ?? {}, lv = h.sea_level_height_msl ?? [], sst = h.sea_surface_temperature ?? [];
    if (!h.time?.length || lv.filter(v => v != null).length < 24) throw new Error("No tide data here");
    const t0 = h.time[0] * 1000, ex = [];
    for (let i = 1; i < lv.length - 1; i++) {
      const a = lv[i - 1], b = lv[i], c = lv[i + 1];
      if (a == null || b == null || c == null) continue;
      const high = b > a && b >= c, low = b < a && b <= c;
      if (!high && !low) continue;
      const den = a - 2 * b + c, o = den ? 0.5 * (a - c) / den : 0;
      ex.push([Math.round(t0 + (i + o) * HOUR), Math.round((b - 0.25 * (a - c) * o) * 100) / 100, high ? 1 : 0]);
    }
    ctx.state.t = { zone: d.timezone, off: d.utc_offset_seconds ?? 0, t0, lv, sst, ex, got: Date.now() };
    ctx.state.where = { name: here.name };
  },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    unit(ctx) { ctx.state.unit = isF(ctx) ? "celsius" : "fahrenheit"; },
    async place(ctx, a) {
      const text = String(a?.text ?? "").trim();
      if (/^(here|auto|near me|gps|phone)$/i.test(text)) ctx.state.pin = null;
      else {
        const r = await fetch(GEO + encodeURIComponent(text.split(",")[0].trim()) + "&count=1&language=en&format=json");
        if (!r.ok) throw new Error("HTTP " + r.status);
        const hit = (await r.json()).results?.[0];
        if (!hit) throw new Error("Place not found");
        ctx.state.pin = { name: hit.name, lat: hit.latitude, lon: hit.longitude };
      }
      await widget.load(ctx);
    },
  },
  timeline(ctx) {
    const end = ctx.now + 49 * HOUR, first = Math.ceil((ctx.now + 1000) / (2 * HOUR)) * 2 * HOUR, fixed = [];
    for (let i = 1; i <= 2; i++) { const d = new Date(ctx.now); fixed.push(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getTime() + 1000); }
    for (const e of ctx.state.t?.ex ?? []) if (e[0] > ctx.now && e[0] < end) fixed.push(e[0] + 60000);
    const out = [...fixed];   // the 2-hour steps move the dot; skip a step close to a tide or midnight
    for (let x = first; x < end; x += 2 * HOUR) if (!fixed.some(y => Math.abs(y - x) < 45 * 60000)) out.push(x);
    return out.sort((a, b) => a - b).slice(0, 34).map(x => ({ at: x, state: {} }));
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.size, t = ctx.state.t, E = edge(ctx), fs = ctx.fontScale, F = isF(ctx), now = ctx.now, q = Math.floor(now / (2 * HOUR)) * 2 * HOUR;
    const pinned = !!ctx.state.pin, name = ctx.state.pin?.name ?? ctx.state.where?.name ?? "Near me";
    const us = ctx.units.system === "us", len = v => (us ? (v * 3.281).toFixed(1) + " ft" : v.toFixed(1) + " m");
    const deg = c => (c == null ? "–" : (F ? Math.round(c * 1.8 + 32) : c.toFixed(1)) + "°" + (F ? "F" : "C"));
    const zone = t?.zone ?? ctx.timeZone, h12 = ctx.units.hours === 12;
    const clock = ms => formatOf(ctx.locale, { hour: "numeric", minute: "2-digit", hour12: h12, timeZone: zone }).format(new Date(ms));
    const today = dayOf(now, zone), when = ms => (dayOf(ms, zone) === today ? "" : formatOf(ctx.locale, { weekday: "short", timeZone: zone }).format(new Date(ms)) + " ") + clock(ms);
    const narrow = W < 200, refreshBtn = m => IconButton(m.size(40), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { bold: true, tint: K.accent, contentDescription: "Refresh" }));
    const key = f !== "small" && !narrow ? IconButton(M.align(Alignment.TopEnd).padding({ top: Math.max(8, E - 12), end: Math.max(8, E - 12) }).size(44), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { bold: true, tint: K.accent, contentDescription: "Refresh" })) : null;
    const top = Row(M.padding({ end: key ? 32 : 0 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(4) },
      Box(M.requiredSize(32).clip(CircleShape).clickable(action("place")), { contentAlignment: Alignment.CenterStart }, Icon(pinned ? "mapPin" : "location", M.size(20), { tint: K.accent, contentDescription: (pinned ? "Place you chose" : "Place near your phone") + ", change" })), say(name, 15, Normal, K.soft, M.weight(1, false), { autoSize: TextAutoSize.StepBased({ minFontSize: 11, maxFontSize: 15 }) }));
    const root = (...kids) => Surface({ color: K.ground, contentColor: K.ink }, Box(M.fillMaxSize(), Column(M.fillMaxSize(), kids), key));
    const pad = (...kids) => Column(M.fillMaxWidth().padding({ horizontal: E, top: Math.max(8, E - 6) }), kids);

    // The day's tide: the band's upper edge is the sea level, a dot at now.
    const mid = dayOf(now, zone) * DAY - (t?.off ?? 0) * 1000, ok = t && t.t0 <= mid && t.t0 + (t.lv.length - 1) * HOUR >= mid + DAY;
    const levelAt = x => (ok ? at(t, t.lv, x) : Math.sin((x - mid) / DAY * Math.PI * 3.9));
    const band = (m, bh, labels) => {
      const n = 24, xs = Array.from({ length: n + 1 }, (_, i) => mid + DAY * i / n), vs = xs.map(x => levelAt(x) ?? 0);
      const lo = Math.min(...vs), hi = Math.max(...vs), span = Math.max(0.2, hi - lo), deep = labels ? 0.45 : 0.55;
      const y = v => 10 + (1 - (v - lo) / span) * bh * deep, X = i => W * i / n;
      const path = Path(vs.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + y(v).toFixed(1)).join(" ") + " L" + W + " " + bh + " L0 " + bh + " Z");
      const nx = Math.min(W - 16, Math.max(16, (q - mid) / DAY * W)), ny = Math.min(bh - 16, y(levelAt(q) ?? 0)), up = (levelAt(q + 600000) ?? 0) >= (levelAt(q) ?? 0);
      const pic = Canvas(M.fillMaxSize().semantics({ contentDescription: "Tide today, now " + (up ? "rising" : "falling") }), { viewport: [W, bh], contentScale: ContentScale.FillBounds }, d => {
        d.drawPath({ path, color: K.band });
        if (ok) { d.drawCircle({ color: K.ground, radius: 8, center: Offset(nx, ny) }); d.drawCircle({ color: K.accent, radius: 5, center: Offset(nx, ny) }); }
      });
      const marks = labels ? CompositionLocalProvider(LocalLayoutDirection.provides(LayoutDirection.Ltr), Row(M.align(Alignment.BottomStart).fillMaxWidth().padding({ horizontal: E, bottom: 8 }), { horizontalArrangement: Arrangement.SpaceBetween },
        [0, 6, 12, 18, 24].map(hh => say(hh === 24 ? "" : formatOf(ctx.locale, { hour: "numeric", hour12: h12, timeZone: zone }).format(new Date(mid + hh * HOUR)), 13, Normal, K.softOnBand)))) : null;
      return Box(m.fillMaxWidth(), pic, marks);
    };

    const next = t ? t.ex.filter(e => e[0] > now) : [];
    if (!t || !next.length) {
      const msg = !t ? (ctx.loadError ? "No tides yet" : "Finding tides") : "Tides out of date";
      return root(pad(top, Spacer(M.height(4)), say(msg, f === "small" ? 20 : 28, Bold, K.ink, M, { maxLines: 2 })), Spacer(M.height(12)), band(M.weight(1), Math.max(40, H * 0.4), false));
    }
    const n0 = next[0], kind = n0[2] ? "High tide" : "Low tide", sea = at(t, t.sst, q) ?? t.sst.find(v => v != null);
    const rise = n0[2] ? "Rising" : "Falling";
    const water = (size = 15) => Row(M.sizeIn({ minWidth: 32, minHeight: 32 }).clickable(action("unit")).semantics({ contentDescription: "Show in " + (F ? "Celsius" : "Fahrenheit") }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(6) },
      Icon("temperature", M.size(20), { tint: K.accent }), say((W < 200 || H < 160 ? "" : "Water ") + deg(sea), size, SemiBold, K.ink, M, { fontFeatureSettings: "tnum" }));
    const heroTxt = clock(n0[0]);
    const row = (e, lit, z = 15) => Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) },
      say(when(e[0]), z, lit ? SemiBold : Normal, lit ? K.accent : K.ink, M.weight(1)),
      say(e[2] ? "High" : "Low", z, Normal, K.soft, M.width(36 * fs)),
      say(len(e[1]), z, SemiBold, lit ? K.accent : K.ink, M.width(52 * fs), { textAlign: TextAlign.End, fontFeatureSettings: "tnum" }));
    const row2 = (e, lit) => Column(M.fillMaxWidth(), { verticalArrangement: Arrangement.spacedBy(4) },   // narrow: 2 lines
      say(when(e[0]), 15, SemiBold, lit ? K.accent : K.ink), say((e[2] ? "High" : "Low") + " · " + len(e[1]), 13, Normal, K.soft, M, { fontFeatureSettings: "tnum" }));
    const list = (room, m) => { const two = W < 250, k = Math.min(6, fits(room, two ? 50 : 38, ctx));
      return LazyColumn(m, items(next.slice(1, 7), { key: e => e[0] }, e => Box(M.fillMaxWidth().fillParentMaxHeight(1 / k), { contentAlignment: Alignment.CenterStart }, two ? row2(e, e === n0) : row(e, e === n0)))); };

    const waterRow = key || f === "small" || W < 150 ? water() : Row(M.fillMaxWidth(), { verticalAlignment: middle }, water(), Spacer(M.weight(1)), refreshBtn(M));
    if (f === "small" || (f === "tall" && H < 340)) return root(pad(top, hero(K, heroTxt, W - 2 * E, M, 34), say(kind, 15, Normal, K.soft), waterRow), Spacer(M.height(8)), band(M.weight(1), Math.max(30, H - 150), false));
    if (f === "wide" && H < 160) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: 8 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      Column(M.weight(1), top, Row({ verticalAlignment: Alignment.Bottom, horizontalArrangement: Arrangement.spacedBy(8) }, hero(K, heroTxt, W - 2 * E - 180, M, 28), Icon(n0[2] ? "arrowUp" : "arrowDown", M.size(20).padding({ bottom: 0 }), { tint: K.accent, contentDescription: kind }))), water(), Spacer(M.width(key ? 36 : 0))));
    const meta = say(rise + " · " + (n0[2] ? "high " : "low ") + len(n0[1]), 15, Normal, K.soft, M.padding({ top: 4 }));
    if (f === "wide") {
      const side = W * 0.52 >= 180 * fs ? Column(M.width(W * 0.52), { verticalArrangement: Arrangement.spacedBy(4) }, next.slice(1, 3).map(e => row(e, false, 13)), water()) : null;
      return root(pad(top, Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(12) }, Column(M.weight(1), hero(K, heroTxt, side ? W * 0.48 - 2 * E - 12 : W - 2 * E, M, 34), side ? say(kind, 15, Normal, K.soft) : Row({ verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, say(kind, 15, Normal, K.soft), water())), side)),
        Spacer(M.height(8)), band(M.weight(1), Math.max(30, H - 150), false));
    }
    const bh = Math.round(H * (f === "large" ? 0.24 : 0.22)), headH = E + 26 + (f === "large" ? 84 : 92) * fs;
    const roomList = H - headH - 12 - bh - 16;
    const big = f === "large" && H >= 480;
    const temps = big ? Array.from({ length: 48 }, (_, i) => at(t, t.sst, q + i * HOUR)).filter(v => v != null).map(v => (F ? v * 1.8 + 32 : v)) : [];
    const trend = big && temps.length > 4 ? Column(M.fillMaxWidth().padding({ horizontal: E, top: 12 }), { verticalArrangement: Arrangement.spacedBy(6) },
      say("Water, next 2 days " + deg(F ? (Math.min(...temps) - 32) / 1.8 : Math.min(...temps)) + " – " + deg(F ? (Math.max(...temps) - 32) / 1.8 : Math.max(...temps)), 13, Normal, K.soft),
      Chart(M.fillMaxWidth().height(56), { type: "line", data: temps.map(v => Math.round(v * 10) / 10), color: K.accent, xAxis: false, yAxis: false, smooth: true, lineWidth: 2.5 })) : null;
    return root(pad(top, Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, Column(M.weight(1), hero(K, heroTxt, W * (f === "large" ? 0.5 : 1) - 2 * E, M, 34), say(kind, 15, Normal, K.soft)), f === "large" ? water(17) : null),
      f === "large" ? meta : waterRow),
      Spacer(M.height(12)), band(M.height(bh), bh, bh >= 90 && W >= 250), trend,
      list(roomList - (trend ? 86 : 0), M.weight(1).fillMaxWidth().padding({ horizontal: E, top: 8, bottom: 8 })));
  },
};
