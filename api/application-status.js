
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceKey) {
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
      `${baseUrl}/rest/v1/applications?id=eq.${encodeURIComponent(applicationId)}&select=id,user_id,status`,
      { headers }
    );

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
        message: "Application could not be updated"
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
      message: `Application ${status}`,
      status
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
