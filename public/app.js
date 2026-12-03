/* ═══════════════════════════════════════════════════════════
   MOTO//LIVE — logique de l'application
   Données en direct via les Cloudflare Pages Functions (/api/*),
   copie de secours data/data.json. Rafraîchissement automatique,
   détection des événements, alertes et animations.
   ═══════════════════════════════════════════════════════════ */
(() => {
  "use strict";

  const API_DATA = "/api/data";          // Cloudflare Pages Function
  const API_LIVE = "/api/live";          // Cloudflare Pages Function
  const SNAPSHOT_URL = "data/data.json"; // copie de secours
  const POLL_MS = 60_000;          // données complètes, hors week-end
  const POLL_WEEKEND_MS = 30_000;  // données complètes, week-end de course
  const LIVE_MS = 5_000;           // timing pendant une session en direct
  const LIVE_IDLE_MS = 20_000;     // vérification du live pendant un week-end
  const FEED_MAX = 100;
  const TOP_N = 10;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const MAKERS = {
    ducati: "#e10600", aprilia: "#a43cff", ktm: "#ff7a00", honda: "#00b4d8", yamaha: "#2c55ff",
    kalex: "#9aa3b5", boscoscuro: "#c9a24b", "forward": "#3ddc97", gasgas: "#d4145a", husqvarna: "#5b7cff",
    "cfmoto": "#18c1a0", triumph: "#f2f2f2",
  };
  const makerColor = (name = "") => {
    const k = name.toLowerCase().replace(/[^a-z]/g, "");
    for (const m in MAKERS) if (k.includes(m)) return MAKERS[m];
    let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h} 70% 55%)`;
  };
  const flag = (iso) => !iso || iso.length !== 2 ? "🏁"
    : String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
  const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const splitName = (n = "") => { const p = n.trim().split(/\s+/); return { first: p.slice(0, -1).join(" "), last: p.at(-1) || "" }; };
  const initials = (n = "") => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  const state = { open: new Set(), view: "home", unread: 0, data: null, snapshot: null, live: null, liveFeed: [], mode: "live", cat: "MotoGP", showAll: false, query: "", seenFeed: new Set(), first: true, timer: null, liveTimer: null, nextAt: 0 };

  /* ── Intro : feux de départ ───────────────────────────── */
  function intro() {
    const el = $("#intro");
    const lights = $$(".lights span", el);
    let seen = false; try { seen = sessionStorage.getItem("intro") === "1"; } catch {}
    if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) { el.classList.add("done"); return Promise.resolve(); }
    const k = innerWidth <= 760 ? 180 : 260; // plus rapide sur téléphone
    return new Promise((res) => {
      lights.forEach((l, i) => setTimeout(() => l.classList.add("on"), 200 + i * k));
      setTimeout(() => { lights.forEach((l) => l.classList.remove("on")); $(".intro-go", el).classList.add("show"); }, 200 + 5 * k + 300);
      setTimeout(() => { el.classList.add("done"); try { sessionStorage.setItem("intro", "1"); } catch {} res(); }, 200 + 5 * k + 900);
    });
  }

  /* ── Compteur animé ───────────────────────────────────── */
  function countTo(el, to, dur = 1200) {
    const from = Number(el.dataset.count || 0);
    el.dataset.count = to;
    if (from === to) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      const v = from + (to - from) * e;
      el.textContent = Number.isInteger(to) ? Math.round(v) : (k < 1 ? v.toFixed(1) : String(to));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ── Chargement en direct ─────────────────────────────────
     1. /api/data  → Cloudflare Pages Function (données en direct)
     2. data/data.json → copie de secours si l'API ne répond pas
     Le fil d'actu est cumulé dans le navigateur (historique local). */
  const HIST_KEY = "moto-live-feed";
  const loadHistory = () => { try { return JSON.parse(store.get(HIST_KEY) || "[]"); } catch { return []; } };
  const saveHistory = (f) => store.set(HIST_KEY, JSON.stringify(f.slice(0, FEED_MAX)));
  const mergeFeed = (...lists) => lists.flat().filter(Boolean)
    .filter((f, i, a) => f.id && a.findIndex((x) => x.id === f.id) === i)
    .sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, FEED_MAX);

  async function getJSON(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
  }

  async function load() {
    try {
      if (!state.snapshot) state.snapshot = await getJSON(`${SNAPSHOT_URL}?t=${Date.now()}`).catch(() => null);
      let data, mode = "live";
      try {
        data = await getJSON(API_DATA);
        if (data.error) throw new Error(data.error);
      } catch (e) {
        if (!state.snapshot) throw e;
        data = structuredClone(state.snapshot); mode = "snapshot";
      }
      // Compléments depuis le snapshot (calendrier de la saison suivante, catégories vides…)
      const snap = state.snapshot || {};
      data.calendar = data.calendar?.events?.length ? data.calendar : snap.calendar || { events: [] };
      data.categories = data.categories || {};
      for (const k of ["MotoGP", "Moto2", "Moto3"]) {
        if (!data.categories[k]?.standings?.length && snap.categories?.[k]?.standings?.length && snap.season?.year === data.season?.year) data.categories[k] = snap.categories[k];
        data.categories[k] ??= { standings: [], lastRace: null };
      }
      data.feed = mergeFeed(data.feed, state.liveFeed, loadHistory(), snap.feed);
      saveHistory(data.feed);

      const prev = state.data;
      state.mode = mode;
      state.data = data;
      if (state.live && mode === "live") data.live = state.live.active ? state.live : data.live;

      const fresh = data.feed.filter((f) => !state.seenFeed.has(f.id));
      if (!state.first && fresh.length) fresh.slice(0, 3).reverse().forEach((f) => notify(f));
      data.feed.forEach((f) => state.seenFeed.add(f.id));

      render(prev, fresh.map((f) => f.id));
      setSync();
    } catch (e) {
      console.warn("Chargement impossible :", e);
      setSync("err");
    } finally {
      state.first = false;
      schedule();
      scheduleLive();
    }
  }

  /* Week-end de course en cours (du vendredi -12 h au dimanche +12 h) */
  function raceWeekend() {
    const now = Date.now();
    return (state.data?.calendar?.events || []).some((e) =>
      now > new Date(e.dateStart).getTime() - 12 * 3600e3 && now < new Date(e.dateEnd).getTime() + 12 * 3600e3);
  }

  function schedule() {
    clearTimeout(state.timer);
    const ms = raceWeekend() ? POLL_WEEKEND_MS : POLL_MS;
    state.nextAt = Date.now() + ms;
    state.timer = setTimeout(load, ms);
  }

  /* ── Boucle live : timing toutes les 5 s pendant une session ── */
  function scheduleLive() {
    clearTimeout(state.liveTimer);
    if (state.mode !== "live") return;
    const active = state.live?.active || state.data?.live?.active;
    if (!active && !raceWeekend()) return; // hors week-end : /api/data suffit
    state.liveTimer = setTimeout(pollLive, active ? LIVE_MS : LIVE_IDLE_MS);
  }

  async function pollLive() {
    try {
      const live = await getJSON(API_LIVE);
      if (live.error) throw new Error(live.error);
      liveEvents(state.live, live);
      state.live = live;
      if (state.data) {
        const was = !!state.data.live?.active;
        state.data.live = live;
        renderLive(live);
        if (was !== !!live.active) { renderFeed([]); renderTicker(); }
        setSync();
      }
    } catch (e) {
      console.warn("Live indisponible :", e.message);
    } finally {
      scheduleLive();
    }
  }

  /* Événements déduits du timing : début de session, changement de
     leader en piste, fin de session. Notifiés immédiatement.        */
  function liveEvents(before, now) {
    const add = (f) => {
      if (state.seenFeed.has(f.id)) return;
      f.ts = new Date().toISOString();
      state.liveFeed.unshift(f); state.seenFeed.add(f.id);
      state.data.feed = mergeFeed([f], state.data.feed); saveHistory(state.data.feed);
      notify(f); renderFeed([f.id]); renderTicker();
    };
    const label = (l) => `${l.session} ${l.category}`.trim();
    if (now.active && !before?.active) {
      add({ id: `live-${now.id}`, type: "live", category: now.category, title: `EN DIRECT : ${label(now)}`, text: `${now.event} — la session a commencé.` });
    }
    if (now.active && before?.active && before.id === now.id) {
      const a = before.riders?.[0], b = now.riders?.[0];
      if (a && b && a.name !== b.name) {
        add({ id: `lead-${now.id}-${b.name}-${Date.now() / 30000 | 0}`, type: "leader", category: now.category,
          title: `${b.name} prend la tête !`, text: `${label(now)} · ${now.event}${now.remaining ? " · reste " + now.remaining : ""}` });
      }
    }
    if (!now.active && before?.active) {
      const w = before.riders?.[0];
      add({ id: `end-${before.id}`, type: "win", category: before.category, title: `Fin de session : ${label(before)}`,
        text: w ? `${w.name} termine en tête — ${before.event}.` : before.event });
      setTimeout(load, 15000); // récupère le classement officiel mis à jour
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (Date.now() > state.nextAt - 5000) load();
    if (state.live?.active) pollLive();
  });

  function setSync(kind) {
    const dot = $("#syncDot"), txt = $("#syncText");
    const d = state.data;
    if (kind === "err") { dot.className = "sync-dot err"; txt.textContent = "Hors ligne — nouvel essai bientôt"; return; }
    const live = d?.live?.active;
    dot.className = "sync-dot " + (live ? "live" : state.mode === "live" ? "ok" : "err");
    const when = rel(state.live?.fetchedAt && live ? state.live.fetchedAt : d?.updatedAt);
    const m = innerWidth <= 760, day = new Date(d.updatedAt).toLocaleDateString("fr-FR", m ? { day: "2-digit", month: "2-digit" } : undefined);
    txt.textContent = live ? (m ? "EN DIRECT" : `SESSION EN DIRECT · ${when}`)
      : state.mode === "live" ? (d.source === "github" ? (m ? `Relais · ${when}` : `Relais GitHub · MAJ ${when}`) : m ? `Live · ${when}` : `Live · MAJ ${when}`) : (m ? `Hors ligne · ${day}` : `Mode hors ligne (copie du ${day})`);
    $("#footUpdated").textContent = d?.updatedAt ? `Données : ${state.mode !== "live" ? "copie de secours" : d.source === "github" ? "relais GitHub (toutes les 10 min)" : "en direct via Cloudflare"} · ${new Date(d.updatedAt).toLocaleString("fr-FR")}` : "";
  }

  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  function rel(d) {
    const s = (new Date(d) - Date.now()) / 1000, a = Math.abs(s);
    if (a < 60) return "à l'instant";
    if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
    if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), "day");
    return new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  }

  /* ── Rendu global ─────────────────────────────────────── */
  function render(prev, freshIds = []) {
    const d = state.data;
    renderHero(prev);
    renderLive(d.live);
    renderStandings(prev);
    renderPodium();
    renderMakers();
    renderCalendar();
    renderFeed(freshIds);
    renderTicker();
  }

  function cat() { return state.data?.categories?.[state.cat] || { standings: [] }; }

  function renderHero(prev) {
    const d = state.data, st = cat().standings || [];
    const lead = st[0];
    $("#seasonLabel").textContent = `${d.season?.label || ""} · ${state.cat}`;
    $("#heroKicker").textContent = d.season?.finished ? `Champion du monde ${d.season.year}` : "Leader du championnat";
    const nameEl = $("#heroName");
    const name = lead?.name || "En attente des données";
    if (nameEl.dataset.name !== name) {
      nameEl.dataset.name = name;
      let i = 0;
      const words = name.split(/\s+/);
      nameEl.innerHTML = words.map((w, wi) => `<span class="w${wi === words.length - 1 && words.length > 1 ? " lw" : ""}">${[...w].map((c) => `<span class="ch" style="animation-delay:${i++ * 35}ms">${esc(c)}</span>`).join("")}</span>`).join(" ");
    }
    $("#heroNum").textContent = lead?.number ?? (lead ? initials(lead.name) : "");
    $("#heroMeta").innerHTML = lead
      ? `<span class="pill">${flag(lead.country)} ${esc(lead.country)}</span><span class="pill" style="border-color:${makerColor(lead.bike)}">${esc(lead.bike)}</span><span>${esc(lead.team)}</span>`
      : `<span>Classement ${esc(state.cat)} pas encore disponible : il s'affichera dès que la source le publie.</span>`;
    countTo($("#statPts"), lead?.points || 0);
    countTo($("#statGap"), lead && st[1] ? +(lead.points - st[1].points).toFixed(1) : 0);
    countTo($("#statRiders"), st.length);
  }

  /* ── Compte à rebours ─────────────────────────────────── */
  function nextEvent() {
    const ev = state.data?.calendar?.events || [];
    const now = Date.now();
    return ev.find((e) => new Date(e.dateEnd).getTime() + 3 * 3600e3 > now);
  }
  function tickCountdown() {
    const ev = nextEvent();
    if (!ev) return;
    const start = new Date(ev.dateStart).getTime();
    let diff = Math.max(0, start - Date.now());
    const parts = { d: Math.floor(diff / 864e5), h: Math.floor(diff / 36e5) % 24, m: Math.floor(diff / 6e4) % 60, s: Math.floor(diff / 1e3) % 60 };
    for (const u in parts) {
      const el = $(`#countdown [data-u="${u}"]`);
      const v = String(parts[u]).padStart(2, "0");
      if (el.textContent !== v) { el.textContent = v; el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip"); }
    }
    const inWeekend = diff === 0;
    $("#cdLabel").textContent = inWeekend ? "Grand Prix en cours" : "Prochain Grand Prix";
    $("#countdown").style.display = inWeekend ? "none" : "";
    $("#cdRound").textContent = `R${String(ev.round).padStart(2, "0")}`;
    $("#cdName").textContent = (inWeekend ? "🔴 " : "") + (ev.name || "");
    $("#cdCircuit").textContent = `${flag(ev.country)} ${ev.circuit || ""}`;
    const f = (x) => new Date(x).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
    $("#cdDate").textContent = inWeekend ? "Week-end de course en cours !" : `${f(ev.dateStart)} → ${f(ev.dateEnd)} ${new Date(ev.dateEnd).getFullYear()}`;
  }

  /* ── Live ─────────────────────────────────────────────── */
  function renderLive(live) {
    const p = $("#livePanel");
    document.body.classList.toggle("is-live", !!live?.active);
    if (!live?.active) { p.classList.add("hidden"); return; }
    p.classList.remove("hidden");
    $("#liveSession").textContent = `${live.category || ""} · ${live.session || ""}`;
    $("#liveEvent").textContent = live.event || "";
    $("#liveRemaining").textContent = live.remaining ? `⏱ ${live.remaining}` : live.status || "";
    const list = $("#liveTiming");
    const oldPos = new Map($$("li", list).map((el) => [el.dataset.key, { pos: +el.dataset.pos, rect: el.getBoundingClientRect() }]));
    list.innerHTML = (live.riders || []).slice(0, 30).map((r) => {
      const o = oldPos.get(r.name), d = o ? o.pos - r.pos : 0;
      const mv = d > 0 ? `<span class="mv up">▲${d}</span>` : d < 0 ? `<span class="mv down">▼${-d}</span>` : "";
      return `<li data-key="${esc(r.name)}" data-pos="${r.pos}" class="${d ? "moved" : ""}" style="--mk:${makerColor(r.team)}">
        <span class="p">${r.pos}</span><span class="n">${esc(r.number ?? "")}</span>
        <span class="lr">${esc(r.name)}${r.pit ? '<span class="pit">PIT</span>' : ""}${mv}</span>
        <span class="g">${esc(r.pos === 1 ? r.lastLap || "LEADER" : r.gap || r.lastLap || "")}</span></li>`;
    }).join("");
    $$("li", list).forEach((el) => {
      const o = oldPos.get(el.dataset.key); if (!o) return;
      const n = el.getBoundingClientRect(), dx = o.rect.left - n.left, dy = o.rect.top - n.top;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 600, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
    $("#liveUpdated").textContent = live.fetchedAt ? `MAJ ${new Date(live.fetchedAt).toLocaleTimeString("fr-FR")}` : "";
  }

  /* ── Classement avec animation FLIP ───────────────────── */
  function renderStandings(prev) {
    const list = $("#standings");
    const all = cat().standings || [];
    const q = state.query.toLowerCase();
    let rows = q ? all.filter((r) => `${r.name} ${r.team} ${r.bike}`.toLowerCase().includes(q)) : all;
    if (!state.showAll && !q) rows = rows.slice(0, TOP_N);
    $("#moreBtn").style.display = q || all.length <= TOP_N ? "none" : "";
    $("#moreBtn").textContent = state.showAll ? "Réduire" : `Voir tout le classement (${all.length})`;

    if (!all.length) { list.innerHTML = `<li class="empty">Pas encore de classement ${esc(state.cat)} ${state.mode === "live" ? "publié pour cette saison" : "dans la copie de secours"}.<br/>Il apparaîtra automatiquement dès qu'il sera disponible.</li>`; return; }

    const oldRects = new Map($$(".row", list).map((el) => [el.dataset.key, el.getBoundingClientRect()]));
    const oldPrev = new Map((prev?.categories?.[state.cat]?.standings || []).map((r) => [r.name, r]));
    const max = all[0]?.points || 1;

    list.innerHTML = rows.map((r, i) => {
      const { first, last } = splitName(r.name);
      const mk = makerColor(r.bike);
      const old = oldPrev.get(r.name);
      const changed = prev && old && (old.points !== r.points || old.pos !== r.pos);
      const gap = all[0] && r !== all[0] ? `-${+(all[0].points - r.points).toFixed(1)}` : "LEADER";
      const idx = all.indexOf(r), ahead = all[idx - 1], behind = all[idx + 1];
      return `<li class="row p${r.pos} ${changed ? "changed" : ""} ${state.open.has(r.name) ? "open" : ""}" data-key="${esc(r.name)}" style="--mk:${mk};animation-delay:${state.first || !oldRects.size ? i * 45 : 0}ms">
        <span class="bar" data-w="${(r.points / max) * 100}"></span>
        <span class="pos">${r.pos ?? "–"}</span>
        <span class="num">${esc(r.number ?? initials(r.name))}</span>
        <div class="who">
          <div class="nm"><span class="flag">${flag(r.country)}</span>${esc(first)}<span class="ln last">${esc(last)}</span></div>
          <div class="tm">${esc(r.team)}${r.bike ? " · " + esc(r.bike) : ""}</div>
        </div>
        <div class="pts"><b>${r.points}</b><small>${gap}</small></div>
        <div class="det">
          <div><small>Équipe</small><b>${esc(r.team || "—")}</b></div>
          <div><small>Moto</small><b>${esc(r.bike || "—")}</b></div>
          <div><small>Écart devant</small><b>${ahead ? `${ahead.points - r.points} pts · ${esc(splitName(ahead.name).last)}` : "En tête 🏆"}</b></div>
          <div><small>Avance derrière</small><b>${behind ? `${r.points - behind.points} pts · ${esc(splitName(behind.name).last)}` : "—"}</b></div>
        </div>
      </li>`;
    }).join("");

    // Barres de points + FLIP (les pilotes "glissent" vers leur nouvelle place)
    requestAnimationFrame(() => {
      $$(".row", list).forEach((el) => {
        $(".bar", el).style.width = $(".bar", el).dataset.w + "%";
        const o = oldRects.get(el.dataset.key);
        if (!o) return;
        el.style.animation = "none"; el.style.opacity = 1;
        const n = el.getBoundingClientRect(), dy = o.top - n.top;
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" });
      });
    });
  }

  /* ── Podium ───────────────────────────────────────────── */
  const sig = {};
  const same = (k, v) => { const j = state.cat + JSON.stringify(v); if (sig[k] === j) return true; sig[k] = j; return false; };

  function renderPodium() {
    const c = cat();
    if (same("podium", [c.lastRace, (c.standings || []).slice(0, 3)])) return;
    let items, title, sub;
    if (c.lastRace?.podium?.length) {
      items = c.lastRace.podium; title = "Dernière course";
      sub = `${flag(c.lastRace.country)} ${c.lastRace.name} · ${c.lastRace.circuit || ""}`;
    } else {
      items = (c.standings || []).slice(0, 3); title = "Podium du championnat";
      sub = state.data.season?.finished ? `Classement final ${state.data.season.year}` : "Top 3 actuel";
    }
    $("#podiumTitle").textContent = title;
    $("#podiumSub").textContent = sub;
    if (!items.length) { $("#podium").innerHTML = `<div class="empty" style="grid-column:1/-1">En attente des données…</div>`; return; }
    const order = [items[1], items[0], items[2]].filter(Boolean);
    const H = { 1: 150, 2: 110, 3: 80 };
    $("#podium").innerHTML = order.map((r, i) => {
      const p = r.pos || items.indexOf(r) + 1;
      const { last } = splitName(r.name);
      const sc = (state.data.categories[state.cat].standings || []).find((s) => s.name === r.name);
      return `<div class="step s${p}" style="--mk:${makerColor(sc?.bike || r.team)}">
        <div class="av" style="animation-delay:${0.6 + (3 - p) * 0.15}s">${esc(r.number ?? initials(r.name))}</div>
        <div class="pn">${flag(r.country)} ${esc(last)}</div>
        <div class="pt">${r.points != null ? r.points + " pts" : esc(r.time || "")}</div>
        <div class="block" data-h="${H[p]}">${p}</div>
      </div>`;
    }).join("");
    requestAnimationFrame(() => setTimeout(() => $$("#podium .block").forEach((b) => (b.style.height = b.dataset.h + "px")), 60));
  }

  /* ── Constructeurs ────────────────────────────────────── */
  function renderMakers() {
    if (same("makers", cat().standings)) return;
    const sums = {};
    (cat().standings || []).forEach((r) => { if (r.bike) sums[r.bike] = (sums[r.bike] || 0) + r.points; });
    const arr = Object.entries(sums).sort((a, b) => b[1] - a[1]);
    const max = arr[0]?.[1] || 1;
    $("#makers").innerHTML = arr.length ? arr.map(([m, v]) => `
      <div class="mk-row" style="--mk:${makerColor(m)}">
        <span class="mk-name">${esc(m)}</span>
        <div class="mk-track"><div class="mk-fill" data-w="${(v / max) * 100}"></div></div>
        <span class="mk-val">${v}</span>
      </div>`).join("") : `<div class="empty">—</div>`;
    requestAnimationFrame(() => setTimeout(() => $$(".mk-fill").forEach((f) => (f.style.width = f.dataset.w + "%")), 80));
  }

  /* ── Calendrier ───────────────────────────────────────── */
  function renderCalendar() {
    const cal = state.data.calendar || { events: [] };
    const now = Date.now();
    const next = nextEvent();
    $("#calTitle").textContent = `Calendrier ${cal.year || ""}`;
    const done = cal.events.filter((e) => new Date(e.dateEnd).getTime() + 3 * 3600e3 < now).length;
    $("#calProgressText").textContent = `${done}/${cal.events.length} GP`;
    requestAnimationFrame(() => ($("#calProgress").style.width = `${(done / (cal.events.length || 1)) * 100}%`));
    const f = (x) => new Date(x).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
    $("#calendar").innerHTML = cal.events.map((e) => {
      const st = next && e.round === next.round ? "next" : new Date(e.dateEnd).getTime() < now ? "done" : "";
      return `<article class="gp ${st}">
        <div class="r">MANCHE ${String(e.round).padStart(2, "0")}</div>
        <div class="fl">${flag(e.country)}</div>
        <div class="gn">${esc(e.name)}</div>
        <div class="gc">${esc(e.circuit)}</div>
        <div class="gd">${f(e.dateStart)} – ${f(e.dateEnd)}</div>
      </article>`;
    }).join("");
    // centre la prochaine manche
    const n = $("#calendar .gp.next");
    if (n && state.first) setTimeout(() => $("#calendar").scrollTo({ left: n.offsetLeft - 20, behavior: "smooth" }), 1200);
  }

  /* ── Fil d'actu + ticker ──────────────────────────────── */
  const ICON = { win: "🏆", champion: "👑", leader: "🔥", live: "●", info: "📣" };
  function renderFeed(freshIds) {
    const feed = state.data.feed || [];
    $("#feed").innerHTML = feed.length ? feed.slice(0, 25).map((f) => `
      <li class="t-${f.type} ${!state.first && freshIds.includes(f.id) ? "new" : ""}">
        <span class="ic">${ICON[f.type] || "•"}</span>
        <div class="ft">${esc(f.title)}</div>
        <div class="fx">${esc(f.text || "")}</div>
        <div class="fm"><span class="tag">${esc(f.category || "")}</span><span>${rel(f.ts)}</span></div>
      </li>`).join("") : `<li class="empty">Aucun événement pour l'instant.</li>`;
  }
  function renderTicker() {
    const items = (state.data.feed || []).slice(0, 10).map((f) => `<span>${esc(f.title)}</span>`).join("");
    const el = $("#ticker");
    const html = items + items; // doublé pour une boucle continue
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ── Alertes ──────────────────────────────────────────── */
  function notify(f) {
    const t = document.createElement("div");
    t.className = "toast";
    t.innerHTML = `<b>${ICON[f.type] || "🏁"} ${esc(f.title)}</b><span>${esc(f.text || "")}</span>`;
    $("#toasts").appendChild(t);
    while ($("#toasts").children.length > 3) $("#toasts").firstChild.remove();
    try { navigator.vibrate?.(f.type === "live" || f.type === "leader" ? [60, 40, 60] : 50); } catch {}
    if (f.id && state.view !== "feed" && innerWidth <= 760) { state.unread++; updateBadge(); }
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 450); }, 7000);
    if (store.get("notif") === "1" && "Notification" in window && Notification.permission === "granted") {
      try { new Notification(f.title, { body: f.text || "", icon: "assets/favicon.svg", tag: f.id }); } catch {}
    }
  }
  function setupNotif() {
    const b = $("#notifBtn");
    const sync = () => b.classList.toggle("on", store.get("notif") === "1" && "Notification" in window && Notification.permission === "granted");
    sync();
    b.addEventListener("click", async () => {
      if (!("Notification" in window)) { notify({ type: "info", title: "Notifications indisponibles", text: "Ton navigateur ne les prend pas en charge." }); return; }
      if (store.get("notif") === "1") { store.set("notif", "0"); sync(); return; }
      const p = await Notification.requestPermission();
      store.set("notif", p === "granted" ? "1" : "0"); sync();
      notify({ type: "info", title: p === "granted" ? "Alertes activées" : "Alertes refusées", text: p === "granted" ? "Tu seras prévenu à chaque nouvel événement (onglet ouvert)." : "Tu peux les autoriser dans les réglages du navigateur." });
    });
  }

  /* ── Onglets ──────────────────────────────────────────── */
  function moveInk() {
    const a = $(".tab.active"), ink = $("#tabInk");
    ink.style.width = a.offsetWidth + "px";
    ink.style.transform = `translateX(${a.offsetLeft - 5}px)`;
  }
  function setupTabs() {
    $$(".tab").forEach((t) => t.addEventListener("click", () => {
      $$(".tab").forEach((x) => x.classList.toggle("active", x === t));
      state.cat = t.dataset.cat; state.showAll = false;
      moveInk();
      $("#standings").innerHTML = "";
      if (state.data) { renderHero(); renderStandings(); renderPodium(); renderMakers(); renderResults(); }
    }));
    addEventListener("resize", moveInk);
    document.fonts?.ready.then(moveInk);
    moveInk();
  }

  /* ── Apparition au scroll ─────────────────────────────── */
  function setupReveal() {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.08 });
    $$("main > section, main > .grid, main > nav").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
  }

  /* ═══ RÉSULTATS DES GP PASSÉS ════════════════════════════
     /api/season → liste des GP ; /api/event → classements.
     Les vainqueurs se chargent au fil du défilement (3 à la fois). */
  const R = { season: null, year: "", cache: new Map(), pending: new Map(), open: new Set(), sub: {}, queue: [], active: 0, io: null, error: "" };
  const evKey = (id) => `${id}|${R.season?.categories?.[state.cat] || ""}`;

  async function ensureResults() {
    if (R.season || R.loading) return;
    await loadSeason("");
  }
  async function loadSeason(year) {
    R.loading = true; R.error = "";
    $("#results").innerHTML = `<div class="empty">Chargement des Grands Prix…</div>`;
    try {
      let season = await getJSON(`/api/season${year ? `?year=${year}` : ""}`);
      if (season.error) throw new Error(season.error);
      // Début de saison sans course encore disputée → saison précédente
      if (!year && !season.events.some((e) => e.finished)) {
        const prevYear = season.years.find((y) => y < season.year);
        if (prevYear) { const p = await getJSON(`/api/season?year=${prevYear}`).catch(() => null); if (p && !p.error) season = p; }
      }
      R.season = season; R.year = season.year;
    } catch (e) {
      R.error = state.mode === "live" ? "Impossible de charger les résultats pour le moment." : "Les résultats détaillés sont disponibles quand le site tourne sur Cloudflare (mode en direct).";
    }
    R.loading = false;
    renderResults();
  }

  function renderResults() {
    const box = $("#results");
    if (!box) return;
    if (R.error) { box.innerHTML = `<div class="empty">${esc(R.error)}</div>`; $("#resSummary").innerHTML = ""; return; }
    if (!R.season) return;
    const sel = $("#seasonSel");
    const opts = R.season.years.slice(0, 25).map((y) => `<option value="${y}" ${y === R.year ? "selected" : ""}>${y}</option>`).join("");
    if (sel.innerHTML !== opts) sel.innerHTML = opts;
    if (!R.season.categories[state.cat]) { box.innerHTML = `<div class="empty">Pas de catégorie ${esc(state.cat)} en ${R.year}.</div>`; $("#resSummary").innerHTML = ""; return; }
    const evs = R.season.events.filter((e) => e.finished).reverse();
    if (!evs.length) { box.innerHTML = `<div class="empty">Aucun Grand Prix disputé en ${R.year} pour l'instant.</div>`; $("#resSummary").innerHTML = ""; return; }
    const f = (x) => { const d = new Date(x); return isNaN(d) ? "" : " · " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
    box.innerHTML = evs.map((e, i) => `
      <article class="ev ${R.open.has(evKey(e.id)) ? "open" : ""}" data-id="${esc(e.id)}" style="animation-delay:${Math.min(i, 10) * 35}ms">
        <button class="ev-head" aria-expanded="${R.open.has(evKey(e.id))}">
          <span class="ev-r">R<b>${String(e.round).padStart(2, "0")}</b></span>
          <span class="ev-fl">${flag(e.country)}</span>
          <span class="ev-n"><div class="t">${esc(e.name)}</div><div class="c">${esc(e.circuit)}${f(e.dateEnd)}</div></span>
          <span class="ev-w">${winnerHTML(e.id)}</span>
          <svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>
        </button>
        <div class="ev-body">${R.open.has(evKey(e.id)) ? bodyHTML(e.id) : ""}</div>
      </article>`).join("");
    renderSummary();
    // chargement progressif des vainqueurs
    R.io?.disconnect();
    R.io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { R.io.unobserve(en.target); fetchEvent(en.target.dataset.id); } }), { rootMargin: "300px" });
    $$(".ev", box).forEach((el) => { if (!R.cache.has(evKey(el.dataset.id))) R.io.observe(el); });
  }

  function winnerHTML(id) {
    const d = R.cache.get(evKey(id));
    if (!d) return `<span class="skel"></span>`;
    const w = d.sessions?.race?.rows?.[0];
    if (!w) return `<span class="none">Pas de course</span>`;
    return `<span class="badge" style="--mk:${makerColor(w.bike || w.team)}">${esc(w.number ?? initials(w.name))}</span>
      <span class="wn"><small>🏆 VAINQUEUR</small><b>${flag(w.country)} ${esc(splitName(w.name).last)}</b></span>`;
  }

  const SUB = { race: "Course", sprint: "Sprint", qualifying: "Qualifs" };
  function bodyHTML(id) {
    const k = evKey(id), d = R.cache.get(k);
    if (!d) return `<div class="empty">Chargement du classement…</div>`;
    const avail = Object.keys(SUB).filter((x) => d.sessions?.[x]);
    if (!avail.length) return `<div class="empty">Pas de résultats publiés pour ce GP.</div>`;
    const cur = avail.includes(R.sub[k]) ? R.sub[k] : avail[0];
    const rows = d.sessions[cur].rows;
    const finishers = rows.filter((r) => !r.status), dnf = rows.filter((r) => r.status);
    const row = (r) => {
      const { first, last } = splitName(r.name);
      const t = r.status ? "Abandon" : r.pos === 1 ? (r.time || "") : (r.gap || r.time || "");
      return `<li class="rr p${r.pos} ${r.status ? "dnf" : ""}" style="--mk:${makerColor(r.bike || r.team)}">
        <span class="rp">${r.pos ?? "–"}</span><span class="rn">${esc(r.number ?? "")}</span>
        <span class="rw"><b>${flag(r.country)} ${esc(first)} <span>${esc(last)}</span></b><small>${esc(r.team)}${r.bike ? " · " + esc(r.bike) : ""}</small></span>
        <span class="rt">${esc(t)}</span><span class="rpts">${cur === "qualifying" || !r.points ? "" : "+" + r.points}</span>
      </li>`;
    };
    return `<div class="subtabs">${avail.map((x) => `<button class="subtab ${x === cur ? "on" : ""}" data-sub="${x}">${SUB[x]}</button>`).join("")}</div>
      <ol class="res-table">${finishers.map(row).join("")}${dnf.map(row).join("")}</ol>
      ${cur === "qualifying" ? `<div class="res-note">Grille de départ · temps de la dernière séance qualificative</div>` : ""}`;
  }

  function renderSummary() {
    const wins = {};
    let done = 0;
    for (const e of R.season.events.filter((x) => x.finished)) {
      const w = R.cache.get(evKey(e.id))?.sessions?.race?.rows?.[0];
      if (w) { wins[w.name] = (wins[w.name] || 0) + 1; done++; }
    }
    const top = Object.entries(wins).sort((a, b) => b[1] - a[1]);
    const total = R.season.events.filter((x) => x.finished).length;
    $("#resSummary").innerHTML = `<span class="chip">🏁 <b>${total}</b> GP disputés</span>` +
      (top.length ? `<span class="chip">👥 <b>${top.length}</b> vainqueurs différents${done < total ? "…" : ""}</span>` : "") +
      top.slice(0, 4).map(([n, c], i) => `<span class="chip ${i === 0 ? "lead" : ""}">🏆 ${esc(splitName(n).last)} <b>${c}</b></span>`).join("");
  }

  function fetchEvent(id) {
    const k = evKey(id);
    if (R.cache.has(k) || R.pending.has(k)) return R.pending.get(k);
    const p = new Promise((resolve) => R.queue.push({ k, id, resolve }));
    R.pending.set(k, p);
    pump();
    return p;
  }
  function pump() {
    while (R.active < 3 && R.queue.length) {
      const job = R.queue.shift(); R.active++;
      const cat = job.k.split("|")[1];
      getJSON(`/api/event?id=${encodeURIComponent(job.id)}&cat=${encodeURIComponent(cat)}&year=${R.year}`)
        .then((d) => { if (!d.error) R.cache.set(job.k, d); else R.cache.set(job.k, { sessions: {} }); })
        .catch(() => {})
        .finally(() => {
          R.active--; R.pending.delete(job.k); job.resolve();
          updateEvent(job.id, job.k); pump();
        });
    }
  }
  function updateEvent(id, k) {
    if (k !== evKey(id)) return; // la catégorie a changé entre-temps
    const el = $(`.ev[data-id="${CSS.escape(id)}"]`); if (!el) return;
    $(".ev-w", el).innerHTML = winnerHTML(id);
    if (el.classList.contains("open")) $(".ev-body", el).innerHTML = bodyHTML(id);
    renderSummary();
  }

  function setupResults() {
    $("#seasonSel").addEventListener("change", (e) => { R.open.clear(); loadSeason(e.target.value); });
    $("#results").addEventListener("click", async (e) => {
      const sub = e.target.closest(".subtab");
      if (sub) {
        const el = sub.closest(".ev"), k = evKey(el.dataset.id);
        R.sub[k] = sub.dataset.sub; $(".ev-body", el).innerHTML = bodyHTML(el.dataset.id); return;
      }
      const head = e.target.closest(".ev-head"); if (!head) return;
      const el = head.closest(".ev"), id = el.dataset.id, k = evKey(id);
      const open = !el.classList.contains("open");
      el.classList.toggle("open", open); head.setAttribute("aria-expanded", open);
      open ? R.open.add(k) : R.open.delete(k);
      if (open) {
        $(".ev-body", el).innerHTML = bodyHTML(id);
        if (!R.cache.has(k)) await fetchEvent(id);
        if (isMobile()) setTimeout(() => el.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
      }
    });
  }

  /* ═══ TÉLÉPHONE : écrans, gestes, appli installable ═══════ */
  const isMobile = () => innerWidth <= 760;
  function updateBadge() {
    const b = $("#feedBadge");
    b.textContent = state.unread > 9 ? "9+" : state.unread;
    b.classList.toggle("hidden", !state.unread);
  }
  function setView(v, { scroll = true } = {}) {
    if (!["home", "standings", "results", "calendar", "feed"].includes(v)) v = "home";
    const changed = v !== state.view;
    state.view = v;
    $$("[data-view]").forEach((el) => {
      const on = el.dataset.view.split(" ").includes(v);
      el.classList.toggle("v-on", on);
      if (on && changed && isMobile()) { el.classList.remove("view-in"); void el.offsetWidth; el.classList.add("view-in"); }
    });
    $$(".bn").forEach((b) => b.classList.toggle("active", b.dataset.go === v));
    if (v === "feed") { state.unread = 0; updateBadge(); }
    if (v === "results") ensureResults();
    if (scroll && changed && isMobile()) scrollTo({ top: 0, behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
    if (v === "calendar" && isMobile()) setTimeout(() => $("#calendar .gp.next")?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
    requestAnimationFrame(moveInk);
    if (location.hash.slice(1) !== v) history.replaceState(null, "", v === "home" ? location.pathname : `#${v}`);
  }
  function setupMobile() {
    $$(".bn").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.go === state.view) return scrollTo({ top: 0, behavior: "smooth" });
      try { navigator.vibrate?.(8); } catch {}
      setView(b.dataset.go);
    }));
    addEventListener("hashchange", () => setView(location.hash.slice(1) || "home"));
    setView(location.hash.slice(1) || "home", { scroll: false });

    // Toucher une ligne du classement → détails
    $("#standings").addEventListener("click", (e) => {
      const row = e.target.closest(".row"); if (!row) return;
      const k = row.dataset.key;
      state.open.has(k) ? state.open.delete(k) : state.open.add(k);
      row.classList.toggle("open");
    });

    // Glisser à gauche / droite sur le classement → catégorie suivante / précédente
    let sx = 0, sy = 0;
    const zone = $(".standings-card");
    zone.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    zone.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
      const tabs = $$(".tab"), i = tabs.findIndex((t) => t.classList.contains("active"));
      const n = tabs[(i + (dx < 0 ? 1 : -1) + tabs.length) % tabs.length];
      n.click();
      zone.animate([{ transform: `translateX(${dx < 0 ? 30 : -30}px)`, opacity: .4 }, { transform: "none", opacity: 1 }], { duration: 300, easing: "ease-out" });
    }, { passive: true });

    // Tirer vers le bas en haut de page → actualiser
    const ptr = $("#ptr"); let y0 = null, pull = 0;
    addEventListener("touchstart", (e) => { y0 = scrollY <= 0 && isMobile() ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
    addEventListener("touchmove", (e) => {
      if (y0 === null) return;
      pull = Math.max(0, Math.min(140, e.touches[0].clientY - y0));
      if (pull < 8) return;
      ptr.style.opacity = Math.min(1, pull / 70);
      ptr.style.transform = `translate(-50%, ${pull * 0.6 - 60}px)`;
      $(".ptr-wheel", ptr).style.transform = `rotate(${pull * 3}deg)`;
      ptr.classList.toggle("ready", pull > 90);
      $(".ptr-text", ptr).textContent = pull > 90 ? "Relâcher pour actualiser" : "Tirer pour actualiser";
    }, { passive: true });
    addEventListener("touchend", async () => {
      if (y0 === null) return;
      y0 = null;
      if (pull > 90) {
        ptr.classList.add("loading"); $(".ptr-text", ptr).textContent = "Actualisation…";
        try { navigator.vibrate?.(15); } catch {}
        await Promise.all([load(), state.live?.active || raceWeekend() ? pollLive() : null]);
      }
      ptr.classList.remove("loading", "ready");
      ptr.style.opacity = 0; ptr.style.transform = "translate(-50%, -80px)";
    });

    // Appli installable + coquille hors ligne
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  /* ── Démarrage ────────────────────────────────────────── */
  document.addEventListener("DOMContentLoaded", async () => {
    setupTabs();
    setupNotif();
    setupResults();
    setupMobile();
    $("#moreBtn").addEventListener("click", () => { state.showAll = !state.showAll; renderStandings(); });
    $("#search").addEventListener("input", (e) => { state.query = e.target.value.trim(); renderStandings(); });
    const loading = load();
    await intro();
    await loading;
    setupReveal();
    if (!isMobile() || state.view === "results") ensureResults();
    setInterval(tickCountdown, 1000); tickCountdown();
    setInterval(() => {
      const s = Math.max(0, Math.round((state.nextAt - Date.now()) / 1000));
      $("#nextCheck").textContent = state.data?.live?.active ? "⚡ Timing en direct · toutes les 5 s" : `Prochaine vérification dans ${s}s`;
    }, 1000);
    setInterval(() => state.data && setSync(), 15_000);
  });
})();
