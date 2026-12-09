// NS Friends — live crew builder.
// GET /api/crew?fid=<fid> → { people: [...top 24...], total_people, total_interactions }
// Aggregates the Farcaster interactions of the given FID from the Neynar API:
// notifications (who liked / recast / replied / mentioned them), reactions they
// gave, and their replies feed (who they reply to). Requires NEYNAR_API_KEY.

const BASE = "https://api.neynar.com/v2/farcaster";

async function get(path, key) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(BASE + path, { headers: { "x-api-key": key, accept: "application/json" } });
    if (r.ok) return r.json();
    if ((r.status === 503 || r.status === 429) && attempt === 0) {
      await new Promise(res => setTimeout(res, 900));
      continue;
    }
    throw new Error(path + " -> " + r.status);
  }
}

function ts(s) { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d : null; }

module.exports = async (req, res) => {
  const key = process.env.NEYNAR_API_KEY;
  if (!key) { res.status(500).json({ error: "NEYNAR_API_KEY not set" }); return; }
  let fid = parseInt((req.query && req.query.fid) || "", 10);
  let meUser = null;
  try {
    if (!fid && req.query && req.query.username) {
      const uname = String(req.query.username).replace(/^@/, "").trim().toLowerCase();
      const candidates = [uname];
      if (uname.endsWith(".eth")) candidates.push(uname.slice(0, -4));
      for (const cand of candidates) {
        try {
          const r = await get("/user/by_username?username=" + encodeURIComponent(cand), key);
          if (r && r.user) { meUser = r.user; fid = r.user.fid; break; }
        } catch (e) { /* try next candidate */ }
      }
    }
    if (fid && !meUser) {
      const b = await get("/user/bulk?fids=" + fid, key);
      if (b && b.users && b.users[0]) meUser = b.users[0];
    }
  } catch (e) { /* fall through to fid check */ }
  if (!fid) { res.status(404).json({ error: "user not found" }); return; }

  try {
    const people = new Map();
    const P = (u) => {
      if (!u || !u.fid || u.fid === fid) return null;
      let p = people.get(u.fid);
      if (!p) {
        p = { fid: u.fid, username: u.username || String(u.fid),
              display_name: u.display_name || u.username || String(u.fid),
              pfp_url: u.pfp_url || "", mutual: false,
              rs: 0, rr: 0, likes: 0, recasts: 0, mentions: 0,
              events: [], last_cast: "" };
        people.set(u.fid, p);
      }
      if (u.pfp_url && !p.pfp_url) p.pfp_url = u.pfp_url;
      const vc = u.viewer_context || {};
      if (vc.following && vc.followed_by) p.mutual = true;
      return p;
    };
    const add = (p, kind, when, text) => {
      if (!p) return;
      p[kind] += 1;
      if (when) p.events.push(when);
      if (text && !p.last_cast) p.last_cast = text;
    };

    // Notifications: paginate up to 4 x 25
    let cursor = null;
    for (let i = 0; i < 4; i++) {
      const page = await get("/notifications?fid=" + fid + "&limit=25" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), key);
      for (const n of page.notifications || []) {
        if (n.type === "likes" || n.type === "recasts") {
          for (const r of n.reactions || []) {
            add(P(r.user), n.type === "likes" ? "likes" : "recasts", ts(r.timestamp || n.most_recent_timestamp));
          }
        } else if (n.type === "reply" || n.type === "mention" || n.type === "quote") {
          const c = n.cast || {};
          add(P(c.author), n.type === "reply" ? "rr" : "mentions", ts(c.timestamp || n.most_recent_timestamp), c.text);
        } else if (n.type === "follows") {
          for (const f of n.follows || []) P(f.user);
        }
      }
      cursor = page.next && page.next.cursor;
      if (!cursor) break;
    }

    // Reactions given
    for (const [type, kind] of [["likes", "likes"], ["recasts", "recasts"]]) {
      const data = await get("/reactions/user?fid=" + fid + "&type=" + type + "&limit=100", key);
      for (const r of data.reactions || []) {
        add(P((r.cast || {}).author), kind, ts(r.reaction_timestamp));
      }
    }

    // Replies sent
    const feed = await get("/feed/user/" + fid + "/replies_and_recasts?limit=100", key);
    const stubFids = [];
    for (const c of feed.casts || []) {
      const pf = c.parent_author && c.parent_author.fid;
      if (pf && pf !== fid) {
        const p = people.get(pf);
        if (p) add(p, "rs", ts(c.timestamp));
        else stubFids.push(pf);
      }
    }
    if (stubFids.length) {
      const bulk = await get("/user/bulk?fids=" + [...new Set(stubFids)].join(","), key);
      for (const u of bulk.users || []) { const p = P(u); if (p) add(p, "rs", new Date()); }
    }

    const now = new Date();
    const out = [];
    let totalInteractions = 0;
    for (const p of people.values()) {
      const totalCount = p.rs + p.rr + p.likes + p.recasts + p.mentions;
      if (!totalCount) continue;
      totalInteractions += totalCount;
      const ev = p.events.filter(Boolean).sort((a, b) => a - b);
      const last = ev.length ? ev[ev.length - 1] : now;
      const lastDays = Math.max(0, Math.floor((now - last) / 86400000));
      const r7 = ev.filter(e => (now - e) / 86400000 < 7).length;
      const p7 = ev.filter(e => { const d = (now - e) / 86400000; return d >= 7 && d < 14; }).length;
      const trend = Math.round(100 * (r7 - p7) / Math.max(p7, 1));
      const score = 3 * (p.rs + p.rr) + 2 * (p.recasts + p.mentions) + p.likes;
      let circle = "steady";
      if (lastDays >= 12) circle = "drifting";
      else if (p.mutual && score >= 10) circle = "inner";
      else if (trend >= 40) circle = "rising";
      out.push({ fid: p.fid, username: p.username, display_name: p.display_name,
                 pfp_url: p.pfp_url, circle, mutual: p.mutual, last_days: lastDays,
                 counts: { replies_sent: p.rs, replies_received: p.rr, likes: p.likes,
                           recasts: p.recasts, mentions: p.mentions },
                 trend_pct: trend, topic: "your recent casts",
                 last_cast: (p.last_cast || "").slice(0, 240), _score: score });
    }
    out.sort((a, b) => b._score - a._score);
    const top = out.slice(0, 24).map(({ _score, ...rest }) => rest);

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({ people: top, total_people: out.length, total_interactions: totalInteractions,
      user: meUser ? { fid: meUser.fid, username: meUser.username, display_name: meUser.display_name, pfp_url: meUser.pfp_url || "" } : null });
  } catch (e) {
    res.status(502).json({ error: String(e && e.message || e) });
  }
};
