export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, x-panel-check-secret"
  );
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const secret = process.env.PANEL_CHECK_SECRET;
  const panelUrl = process.env.PTERODACTYL_URL;
  const panelKey = process.env.PTERODACTYL_API_KEY;
  const serverId = process.env.PTERODACTYL_SERVER_ID;

  if (!secret || !panelUrl || !panelKey || !serverId) {
    return res.status(500).json({
      success: false,
      message: "Backend configuration missing"
    });
  }

  if (req.headers["x-panel-check-secret"] !== secret) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized"
    });
  }

  try {
    const response = await fetch(
      `${panelUrl.replace(/\/+$/, "")}/api/client/servers/${encodeURIComponent(serverId)}/command`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${panelKey}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ command: "list" })
      }
    );

    if (!response.ok) {
      console.error("Panel command test failed:", response.status);

      return res.status(502).json({
        success: false,
        panel_status: response.status,
        message: "Panel rejected the command."
      });
    }

    return res.status(200).json({
      success: true,
      panel_status: response.status,
      message: "List command accepted by the panel."
    });

  } catch (error) {
    console.error("Panel command test error:", error);

    return res.status(500).json({
      success: false,
      message: "Panel connection failed."
    });
  }
}
