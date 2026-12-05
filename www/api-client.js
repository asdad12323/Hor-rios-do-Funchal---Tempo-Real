// Adaptador local para APK: permite funcionar diretamente sem precisar de servidor externo quando window.API_BASE está vazio
(function(){
  if (window.API_BASE) return;
  const BASE = 'https://www.horariosdofunchal.pt/index.php?option=com_ajax&module=transporte&format=json&task=';
  const REF = ['51D', '805E'];
  const TZ = 'Atlantic/Madeira';
  const cache = new Map(), memo = new Map(), vcache = new Map(), veh = new Map(), trips = new Map();

  const once = (k, f) => {
    if (!memo.has(k)) memo.set(k, f().catch(e => { memo.delete(k); throw e; }));
    return memo.get(k);
  };
  const pool = async (items, n, fn) => {
    const out = []; let i = 0;
    await Promise.all(Array.from({ length: n }, async () => {
      while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch { out[k] = null; } }
    }));
    return out;
  };
  async function hfApi(task, params = {}, ttl = 0) {
    const url = BASE + task + Object.entries(params).map(([k, v]) => '&' + k + '=' + encodeURIComponent(v)).join('');
    const hit = cache.get(url);
    if (hit && Date.now() - hit.t < ttl) return hit.v;
    const r = await fetch(url);
    if (!r.ok) throw new Error(task + ' HTTP ' + r.status);
    let t = await r.text();
    const i = t.indexOf('}{"success"');
    if (i > 0) t = t.slice(0, i + 1);
    const v = JSON.parse(t).data;
    if (ttl) { if (cache.size > 300) cache.clear(); cache.set(url, { t: Date.now(), v }); }
    return v;
  }

  const DAY = 6 * 3600e3;
  const parts = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date());
  const localSec = () => { const p = parts(), g = t => +p.find(x => x.type === t).value; return (g('hour') % 24) * 3600 + g('minute') * 60 + g('second'); };
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()).replace(/-/g, '');
  const sec = s => { const [h, m, x] = s.split(':').map(Number); return h * 3600 + m * 60 + (x || 0); };
  const hms = s => [Math.floor(s / 3600) % 24, Math.floor(s % 3600 / 60), Math.round(s) % 60].map(n => String(n).padStart(2, '0')).join(':');
  const hav = (a, b, c, d) => {
    const R = 6371e3, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };

  const getLines = () => hfApi('getCarreiras', { search: '' }, DAY);
  const getService = () => hfApi('getServicoAtivo', { date: today() }, DAY);

  const getLineData = id => once('line:' + id + today(), async () => {
    const sid = await getService(), ps = await hfApi('getPercursos', { line: id, service_id: sid }, DAY);
    const patterns = await Promise.all((ps || []).map(async p => {
      const q = { route_id: p.route_id, pattern_id: p.pattern_id };
      const [st, sh] = await Promise.all([hfApi('getParagens', q, DAY), hfApi('getLinhaPercurso', q, DAY)]);
      return {
        id: p.pattern_id, route: p.route_id, headsign: p.pattern_short_name,
        stops: (st || []).map(s => ({ id: s.stop_id, num: s.num_paragem, name: s.nome_publico.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' '), lat: s.latitude, lon: s.longitude })),
        shape: (sh || []).map(s => [s.shape_pt_lat, s.shape_pt_lon])
      };
    }));
    return { id, sid, patterns };
  });

  const getTimetable = (route, pat, sid) => once('tt:' + pat + sid, async () => {
    const d = await hfApi('getHorariosPercurso', { route_id: route, pattern_id: pat, time: '00:00:00', service_id: sid }, DAY);
    const m = {}; for (const t of d || []) m[t.trip_id] = t.horarios.map(h => [h.stop_id, sec(h.arrival_time)]); return m;
  });

  async function getVehicles(ids) {
    const key = ids.join(','), hit = vcache.get(key), many = ids.length > 6;
    if (hit && Date.now() - hit.t < (many ? 15000 : 9000)) return hit.v;
    const ld = await Promise.all(ids.map(getLineData)), jobs = [];
    for (const l of ld) for (const p of l.patterns) {
      const s = p.stops; if (!s.length) continue;
      for (const st of many ? [s[s.length - 1]] : [s[s.length - 1], s[s.length >> 1]]) jobs.push({ l, p, st });
    }
    const res = await pool(jobs, 8, async j => ({ j, rows: ((await hfApi('getTempoRealParagem', { stop_id: j.st.id })) || {}).data || [] }));
    const found = new Map();
    for (const r of res) if (r) for (const x of r.rows) {
      if (!x.has_real_time_data || x.vehicle_lat == null || !x.trip_id.startsWith(r.j.p.id + '_')) continue;
      const k = x.vehicle_number + '|' + x.trip_id, prev = found.get(k);
      if (!prev || x.eta_seconds > prev.x.eta_seconds) found.set(k, { x, j: r.j });
    }
    const refStops = new Map();
    for (const l of ld) for (const p of l.patterns) for (const s of p.stops) if (REF.includes(String(s.num).toUpperCase())) refStops.set(s.id, s);
    const refRows = new Map();
    await pool([...refStops.keys()], 4, async id => {
      for (const x of ((await hfApi('getTempoRealParagem', { stop_id: id }, 4000)) || {}).data || [])
        if (x.eta_seconds != null) refRows.set(x.vehicle_number + '|' + x.trip_id + '|' + id, x);
    });
    const now = localSec(), tn = Date.now(), out = [];
    for (const { x, j } of found.values()) {
      const p = j.p, tt = await getTimetable(p.route, p.id, j.l.sid).catch(() => ({})), sched = tt[x.trip_id] || [];
      const idx = p.stops.findIndex(s => s.id === x.last_visited_stop_code), lat = +x.vehicle_lat, lon = +x.vehicle_lon;
      let v = veh.get(x.vehicle_number);
      if (!v) veh.set(x.vehicle_number, v = { lat, lon, t: tn, speed: null });
      else {
        const d = hav(v.lat, v.lon, lat, lon), dt = (tn - v.t) / 1000;
        if (d >= 8 || dt >= 30) {
          const s = Math.min(d / dt * 3.6, 110);
          v.speed = v.speed == null ? s : v.speed * .4 + s * .6;
          Object.assign(v, { lat, lon, t: tn });
        }
      }
      let ts = trips.get(x.trip_id);
      if (!ts) { if (trips.size > 400) trips.delete(trips.keys().next().value); trips.set(x.trip_id, ts = { pass: {}, last: null }); }
      if (idx >= 0 && ts.last !== idx) { if (ts.last != null && idx > ts.last) ts.pass[idx] = now; ts.last = idx; }
      const dep0 = sched.length ? sched[0][1] : null, obs = Object.keys(ts.pass).map(Number).sort((a, b) => a - b)[0];
      let real = null, kind = null;
      if (obs != null && sched[obs] && dep0 != null) { real = ts.pass[obs] - (sched[obs][1] - dep0); kind = 'observada'; }
      else if (dep0 != null && x.delay_seconds != null) { real = dep0 + x.delay_seconds; kind = 'estimada'; }
      const ls = idx >= 0 ? p.stops[idx] : null;
      const rs = p.stops.find((s, i) => i > idx && REF.includes(String(s.num).toUpperCase()));
      const rr = rs && refRows.get(x.vehicle_number + '|' + x.trip_id + '|' + rs.id);
      const ref = rr ? { num: rs.num, name: rs.name, eta: rr.eta_seconds, sched: rr.scheduled_time, display: rr.display_time } : null;
      out.push({
        vehicle: x.vehicle_number, line: x.numero_novo, short: x.line_id, color: '#' + x.route_color,
        headsign: x.headsign, dir: x.direction_id, lat, lon,
        speed: v.speed == null ? null : Math.round(v.speed), delay: x.delay_seconds, ref,
        last: ls && { num: ls.num, name: ls.name }, idx, total: p.stops.length,
        depSched: dep0 == null ? null : hms(dep0), depReal: real == null ? null : hms(real), depKind: kind
      });
    }
    const v = { at: hms(now), vehicles: out.sort((a, b) => a.short.localeCompare(b.short, 'pt', { numeric: true }) || a.vehicle - b.vehicle) };
    vcache.set(key, { t: Date.now(), v }); return v;
  }

  const getStopInfo = async id => (((await hfApi('getTempoRealParagem', { stop_id: id }, 5000)) || {}).data || []).map(x => ({
    line: x.numero_novo, short: x.line_id, color: '#' + x.route_color, headsign: x.headsign,
    sched: x.scheduled_time, display: x.display_time, live: !!x.has_real_time_data,
    eta: x.eta_seconds ?? null, delay: x.delay_seconds ?? null, vehicle: x.vehicle_number, atStop: !!x.at_stop
  }));

  const ALERTS = 'https://www.horariosdofunchal.pt/index.php/alertas?option=com_alertastransporte&Itemid=270&ordenacao=recente&carreira=';
  const dec = s => s.replace(/&nbsp;/g, ' ').replace(/&ordm;/g, 'º').replace(/&ordf;/g, 'ª').replace(/&ndash;/g, '–').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, '&');
  const txt = h => dec(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const DT = '(\\d{2})\\/(\\d{2})\\/(\\d{4})(?:\\s+(\\d{2}):(\\d{2}))?';
  const keyFn = (s, end) => { const m = s && s.match(new RegExp(DT)); return m ? +(m[3] + m[2] + m[1] + (m[4] ? m[4] + m[5] : end ? '2359' : '0000')) : null; };
  let alertsC = null;

  async function getAlerts() {
    if (alertsC && Date.now() - alertsC.t < 300000) return alertsC.v;
    const r = await fetch(ALERTS);
    if (!r.ok) throw new Error('alertas HTTP ' + r.status);
    const html = await r.text(), items = [], seen = new Set(), re = /<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h[1-4][\s>]|$)/gi;
    const p = localSec(), now = +today() * 10000 + Math.floor(p / 3600) * 100 + Math.floor(p % 3600 / 60);
    let m;
    while ((m = re.exec(html))) {
      const id = (m[2].match(/view=alerta(?:&amp;|&)id=(\d+)/) || [])[1];
      if (!id || seen.has(id)) continue; seen.add(id);
      const t = txt(m[2]);
      const pub = (t.match(new RegExp(DT + '(?=\\s|$)')) || [])[0] || null;
      const ini = (t.match(new RegExp('in[ií]cio:?\\s*(' + DT + ')', 'i')) || [])[1] || null;
      const fim = (t.match(new RegExp('conclus[aã]o:?\\s*(' + DT + '|N\\.?D\\.?)', 'i')) || [])[1] || null;
      const rest = t.replace(new RegExp(DT, 'g'), ' ').replace(/\d{2}:\d{2}/g, ' ');
      const lines = [...new Set(rest.match(/\b\d{3}\b/g) || [])];
      const a = keyFn(ini), b = keyFn(fim, true);
      const status = a != null && a > now ? 'agendado' : b != null && b < now ? 'terminado' : 'ativo';
      items.push({ id, title: txt(m[1]), published: pub, start: ini, end: fim && /\d/.test(fim) ? fim : null, status, lines, url: 'https://www.horariosdofunchal.pt/index.php/alertas?view=alerta&id=' + id });
    }
    const v = { at: hms(p), items }; alertsC = { t: Date.now(), v }; return v;
  }

  window.__LOCAL_API__ = async function(u) {
    const url = new URL(u, 'http://local');
    const q = Object.fromEntries(url.searchParams);
    if (url.pathname === '/api/lines') return (await getLines()).map(x => ({ id: x.line_short_name, num: x.numero_novo, name: x.nome, color: '#' + x.route_color, pdf: x.route_url }));
    if (url.pathname === '/api/line') return await getLineData(q.line);
    if (url.pathname === '/api/vehicles') return await getVehicles((q.lines || '').split(',').filter(Boolean));
    if (url.pathname === '/api/stop') return await getStopInfo(q.id);
    if (url.pathname === '/api/alerts') return await getAlerts();
    throw new Error('Endpoint desconhecido: ' + url.pathname);
  };
})();
