// NS Friends — crew card image.
// GET /api/card?fid=<fid> (or ?username=<name>) → 1200x800 PNG:
// the person's top 6 crew as profile photos in one picture, with stats.
// Used as the image embed when someone casts their crew.

// @vercel/og is ESM-only: loaded with a dynamic import inside the handler.

function h(type, style, children, extra) {
  const props = { style: style || {} };
  if (children !== undefined) props.children = children;
  if (extra) Object.assign(props, extra);
  return { type, props };
}

module.exports = async (req, res) => {
  const { ImageResponse } = await import("@vercel/og");
  const host = req.headers.host || "friendship-organizer.vercel.app";
  const q = req.query || {};
  let crewUrl = "https://" + host + "/api/crew?";
  crewUrl += q.username ? "username=" + encodeURIComponent(q.username) : "fid=" + encodeURIComponent(q.fid || "3354673");

  let user = { username: "bhammond", display_name: "Ben Hammond" };
  let people = [], totalPeople = 0, totalInteractions = 0, inner = 0;
  try {
    const r = await fetch(crewUrl);
    const data = await r.json();
    if (data && data.people) {
      people = data.people;
      totalPeople = data.total_people || people.length;
      totalInteractions = data.total_interactions || 0;
      if (data.user) user = data.user;
      inner = people.filter(p => p.circle === "inner").length;
    }
  } catch (e) { /* render the generic card */ }

  const top = people.slice(0, 6);

  const avatarCell = (p) => h("div", {
    display: "flex", flexDirection: "column", alignItems: "center", width: 168
  }, [
    p.pfp_url
      ? h("img", { width: 148, height: 148, borderRadius: 74, border: "5px solid rgba(255,255,255,0.9)", objectFit: "cover" }, undefined, { src: p.pfp_url })
      : h("div", { width: 148, height: 148, borderRadius: 74, background: "rgba(255,255,255,0.25)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 56, fontWeight: 700, color: "#fff" }, (p.display_name || "?").charAt(0).toUpperCase()),
    h("div", { marginTop: 14, fontSize: 21, color: "#fff", maxWidth: 164, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }, "@" + p.username)
  ]);

  const stat = (num, label) => h("div", { display: "flex", flexDirection: "column", alignItems: "center" }, [
    h("div", { fontSize: 54, fontWeight: 800, color: "#fff" }, String(num)),
    h("div", { fontSize: 22, color: "rgba(255,255,255,0.8)", marginTop: 2 }, label)
  ]);

  const el = h("div", {
    width: "100%", height: "100%", display: "flex", flexDirection: "column",
    background: "linear-gradient(135deg, #7959FF 0%, #4B2BC2 100%)",
    padding: "52px 60px", fontFamily: "sans-serif"
  }, [
    h("div", { display: "flex", justifyContent: "space-between", alignItems: "center" }, [
      h("div", { fontSize: 24, letterSpacing: 4, color: "rgba(255,255,255,0.85)", fontWeight: 700 }, "NS FRIENDS"),
      h("div", { fontSize: 24, color: "rgba(255,255,255,0.85)" }, "My Farcaster Crew")
    ]),
    h("div", { fontSize: 62, fontWeight: 800, color: "#fff", marginTop: 26 }, "The people I actually talk to"),
    h("div", { fontSize: 29, color: "rgba(255,255,255,0.85)", marginTop: 8 },
      "@" + (user.username || "") + " \u00b7 replies, likes, recasts, mentions \u2014 ranked"),
    h("div", { display: "flex", justifyContent: "space-between", marginTop: 44, width: "100%" },
      top.length ? top.map(avatarCell) : [h("div", { fontSize: 30, color: "#fff" }, "Open NS Friends to see your crew")]),
    h("div", { display: "flex", justifyContent: "space-around", marginTop: "auto", width: "100%",
               borderTop: "2px solid rgba(255,255,255,0.25)", paddingTop: 26 }, [
      stat(totalPeople, "people in the crew"),
      stat(totalInteractions, "interactions"),
      stat(inner, "in the inner circle")
    ]),
    h("div", { display: "flex", justifyContent: "center", width: "100%", marginTop: 30 }, [
      h("div", { background: "#ffffff", color: "#5B3DF0", fontSize: 30, fontWeight: 800,
                 padding: "18px 54px", borderRadius: 999 }, "See my crew")
    ])
  ]);

  try {
    const ir = new ImageResponse(el, { width: 1200, height: 800 });
    const buf = Buffer.from(await ir.arrayBuffer());
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.status(200).send(buf);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message || e) });
  }
};
