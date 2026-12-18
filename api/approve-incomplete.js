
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

  const { userId } = req.body || {};

  if (
    typeof userId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid account ID"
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

    // Verify administrator privileges.
    const adminResponse = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,status,is_banned`,
      { headers }
    );

    if (!adminResponse.ok) {
      throw new Error("Could not verify administrator.");
    }

    const admins = await adminResponse.json();
    const admin = admins[0];

    if (
      !admin ||
      admin.role !== "admin" ||
      admin.status !== "approved" ||
      admin.is_banned === true
    ) {
      return res.status(403).json({
        success: false,
        message: "Administrator access required"
      });
    }

    // Check the target account.
    const targetResponse = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,status,is_banned`,
      { headers }
    );

    if (!targetResponse.ok) {
      throw new Error("Could not check target account.");
    }

    const targets = await targetResponse.json();
    const target = targets[0];

    if (!target) {
      return res.status(404).json({
        success: false,
        message: "Account not found"
      });
    }

    if (target.is_banned === true) {
      return res.status(403).json({
        success: false,
        message: "Banned accounts cannot be approved."
      });
    }

    if (target.status !== "pending") {
      return res.status(409).json({
        success: false,
        message: "Account is not pending approval."
      });
    }

    // Approve only if the account is still pending and not banned.
    const updateResponse = await fetch(
      `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&status=eq.pending&is_banned=eq.false`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          Prefer: "return=representation"
        },
        body: JSON.stringify({ status: "approved" })
      }
    );

    if (!updateResponse.ok) {
      throw new Error("Account approval failed.");
    }

    const updated = await updateResponse.json();

    if (!updated.length) {
      return res.status(409).json({
        success: false,
        message: "Account could not be approved."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Account approved successfully."
    });

  } catch (error) {
    console.error("Incomplete account approval error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
