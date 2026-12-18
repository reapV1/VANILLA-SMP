
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const panelUrl = process.env.PTERODACTYL_URL;
  const panelKey = process.env.PTERODACTYL_API_KEY;
  const serverId = process.env.PTERODACTYL_SERVER_ID;

  if (!serviceKey || !panelUrl || !panelKey || !serverId) {
    return res.status(500).json({
      success: false,
      message: "Backend configuration missing"
    });
  }

  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : "";

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required"
    });
  }

  const { applicationId, status } = req.body || {};

  if (
    typeof applicationId !== "string" ||
    !["approved", "rejected"].includes(status)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid request"
    });
  }

  const baseUrl = "https://mzbawrshfmgeaemwxkdv.supabase.co";
  const publicKey = "sb_publishable_Nr4vUxLbfQ_pJtKgID1lJA_0HnXh0UQ";

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };

  try {
    // Verify the signed-in user.
    const authResponse = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: publicKey,
        Authorization: `Bearer ${token}`
      }
    });

    if (!authResponse.ok) {
      return res.status(401).json({
        success: false,
        message: "Invalid session"
      });
    }

    const user = await authResponse.json();

    // Verify administrator privileges from the database.
    const profileResponse = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,status,is_banned`,
      { headers }
    );

    if (!profileResponse.ok) {
      throw new Error("Could not verify administrator.");
    }

    const profiles = await profileResponse.json();
    const profile = profiles[0];

    if (
      !profile ||
      profile.role !== "admin" ||
      profile.status !== "approved" ||
      profile.is_banned === true
    ) {
      return res.status(403).json({
        success: false,
        message: "Administrator access required"
      });
    }

    // Find the application. Only pending applications can be changed.
    const applicationResponse = await fetch(
      `${baseUrl}/rest/v1/applications?id=eq.${encodeURIComponent(applicationId)}&select=id,user_id,gamertag,status`,
      { headers }
    );

    if (!applicationResponse.ok) {
      throw new Error("Could not load application.");
    }

    const applications = await applicationResponse.json();
    const application = applications[0];

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found"
      });
    }

    if (application.status !== "pending") {
      return res.status(409).json({
        success: false,
        message: "Application is no longer pending"
      });
    }

    // Check that the applicant is not banned.
    const targetResponse = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(application.user_id)}&select=id,is_banned`,
      { headers }
    );

    if (!targetResponse.ok) {
      throw new Error("Could not verify applicant account.");
    }

    const targets = await targetResponse.json();
    const target = targets[0];

    if (!target) {
      return res.status(404).json({
        success: false,
        message: "Applicant account not found"
      });
    }

    if (target.is_banned === true) {
      return res.status(403).json({
        success: false,
        message: "Banned accounts cannot be approved."
      });
    }

    // Send the Bedrock allowlist command when approving.
    if (status === "approved") {
      const gamertag = String(application.gamertag || "").trim();

      if (
        !gamertag ||
        gamertag.length > 32 ||
        /["\\\r\n;]/.test(gamertag)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid Minecraft gamertag. Application remains pending."
        });
      }

      const panelResponse = await fetch(
        `${panelUrl.replace(/\/+$/, "")}/api/client/servers/${encodeURIComponent(serverId)}/command`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${panelKey}`,
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: JSON.stringify({
            command: `allowlist add "${gamertag}"`
          })
        }
      );

      if (!panelResponse.ok) {
        console.error(
          "CurtCreation command request failed:",
          panelResponse.status
        );

        return res.status(502).json({
          success: false,
          message: "Could not send whitelist command. Application remains pending."
        });
      }
    }

    // Update the application only if it is still pending.
    const updateResponse = await fetch(
      `${baseUrl}/rest/v1/applications?id=eq.${encodeURIComponent(applicationId)}&status=eq.pending`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          Prefer: "return=representation"
        },
        body: JSON.stringify({ status })
      }
    );

    const updated = await updateResponse.json();

    if (!updateResponse.ok || !updated.length) {
      return res.status(409).json({
        success: false,
        message: "Application could not be updated. Please check the application before retrying."
      });
    }

    // Keep the member profile status synchronized.
    const profileUpdate = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(application.user_id)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status })
      }
    );

    if (!profileUpdate.ok) {
      return res.status(500).json({
        success: false,
        message: "Application updated, but profile update failed"
      });
    }

    return res.status(200).json({
      success: true,
      message: status === "approved"
        ? "Application approved. Whitelist command accepted by the panel."
        : "Application rejected.",
      status
    });

  } catch (error) {
    console.error("Application status error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
