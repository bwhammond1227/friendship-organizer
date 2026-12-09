// NS Friends — share page for crew casts.
// GET /api/share?fid=<fid> (or ?username=<name>) → a tiny HTML page whose
// fc:miniapp embed image is that person's crew picture (/api/card) and whose
// button launches the app. A cast embedding this URL shows ONE picture —
// the crew card — and tapping anywhere on it opens NS Friends.

module.exports = (req, res) => {
  const host = req.headers.host || "friendship-organizer.vercel.app";
  const origin = "https://" + host;
  const q = req.query || {};
  const param = q.username
    ? "username=" + encodeURIComponent(String(q.username).replace(/^@/, ""))
    : "fid=" + encodeURIComponent(q.fid || "3354673");
  const cardUrl = origin + "/api/card?" + param;
  const embed = {
    version: "1",
    imageUrl: cardUrl,
    button: {
      title: "See my crew",
      action: {
        type: "launch_miniapp",
        name: "NS Friends",
        url: origin + "/",
        splashImageUrl: origin + "/splash.png",
        splashBackgroundColor: "#7959FF"
      }
    }
  };
  const html = "<!doctype html><html><head><meta charset=\"utf-8\">" +
    "<title>NS Friends — My Farcaster Crew</title>" +
    "<meta property=\"og:title\" content=\"My Farcaster Crew — NS Friends\">" +
    "<meta property=\"og:description\" content=\"The people I actually talk to on Farcaster, ranked. See your crew too.\">" +
    "<meta property=\"og:image\" content=\"" + cardUrl + "\">" +
    "<meta name=\"fc:miniapp\" content='" + JSON.stringify(embed) + "'>" +
    "</head><body style=\"font-family:sans-serif;background:#7959FF;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0\">" +
    "<p>Open NS Friends to see your crew.</p></body></html>";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(html);
};
