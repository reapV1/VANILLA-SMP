
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const suppliedSecret = req.headers["x-panel-check-secret"];

  if (
    !process.env.PANEL_CHECK_SECRET ||
    suppliedSecret !== process.env.PANEL_CHECK_SECRET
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

    if (response.ok) {
      return res.status(200).json({
        success: true,
        message: "Panel API access confirmed",
        panel_status: response.status
      });
    }

    return res.status(200).json({
      success: false,
      message: "Panel API returned an error",
      panel_status: response.status
    });
  } catch {
    return res.status(200).json({
      success: false,
      message: "Could not connect to the panel API"
    });
  }
}
