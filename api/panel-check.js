
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "https://hoppscotch.io");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "x-panel-check-secret");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  if (
    !process.env.PANEL_CHECK_SECRET ||
    req.headers["x-panel-check-secret"] !== process.env.PANEL_CHECK_SECRET
  ) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized"
    });
  }

  const panelUrl = process.env.PTERODACTYL_URL;
  const apiKey = process.env.PTERODACTYL_API_KEY;
  const serverId = process.env.PTERODACTYL_SERVER_ID;

  if (!panelUrl || !apiKey || !serverId) {
    return res.status(500).json({
      success: false,
      message: "Missing panel environment variables"
    });
  }

  try {
    const response = await fetch(
      `${panelUrl.replace(/\/+$/, "")}/api/client/servers/${serverId}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(15000)
      }
    );

    return res.status(200).json({
      success: response.ok,
      message: response.ok
        ? "Panel API access confirmed"
        : "Panel API returned an error",
      panel_status: response.status
    });
  } catch {
    return res.status(502).json({
      success: false,
      message: "Could not connect to the panel API"
    });
  }
}
