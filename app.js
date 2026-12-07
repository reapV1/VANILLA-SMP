/* ==========================================
   VANILLA SMP PORTAL
   Supabase-connected application
   Updated application submission system
========================================== */

/* SUPABASE CONFIGURATION */

const SUPABASE_URL = "https://mzbawrshfmgeaemwxkdv.supabase.co";
const SUPABASE_KEY = "sb_publishable_Nr4vUxLbfQ_pJtKgID1lJA_0HnXh0UQ";

const sb = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

const DEFAULT_SERVER = {
    server_name: "VANILLA SMP",
    server_address: "Not set",
    server_version: "Bedrock 1.26.60",
    description: "A friendly community realm.",
    announcement: "Welcome to VANILLA SMP!"
};

const APPLICATION_DRAFT_KEY = "vanilla_smp_application_draft";

let currentUser = null;
let currentProfile = null;
let currentApplication = null;
let serverSettings = DEFAULT_SERVER;
let toastTimer;


/* ==========================================
   GENERAL HELPERS
========================================== */

function safe(value = "") {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function toast(message) {
    const element = document.getElementById("toast");

    if (!element) return;

    element.textContent = message;
    element.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        element.classList.remove("show");
    }, 2800);
}

function detail(label, value) {
    return `
        <div class="detail">
            <small>${safe(label)}</small>
            <b>${safe(value || "Not provided")}</b>
        </div>
    `;
}

function toggleMenu(force) {
    const menu = document.getElementById("sideMenu");
    const scrim = document.getElementById("scrim");

    if (!menu || !scrim) return;

    const open = force === undefined
        ? !menu.classList.contains("open")
        : force;

    menu.classList.toggle("open", open);
    scrim.classList.toggle("show", open);
}

function menuGo(page) {
    showPage(page);
}


/* ==========================================
   APPLICATION DRAFT
========================================== */

function getApplicationFormData() {
    return {
        gamertag: document.getElementById("suName").value.trim(),
        contact: document.getElementById("suContact").value.trim(),
        age: Number(document.getElementById("suAge").value),
        reason: document.getElementById("suReason").value.trim(),
        requested_role: document.getElementById("suRole").value,
        play_frequency: document.getElementById("suPlay").value,
        last_server: document.getElementById("suServer").value.trim(),
        server_type: document.getElementById("suType").value.trim(),
        rules_accepted: document.getElementById("suRules").checked
    };
}

function saveApplicationDraft(application) {
    sessionStorage.setItem(
        APPLICATION_DRAFT_KEY,
        JSON.stringify(application)
    );
}

function getApplicationDraft() {
    try {
        const saved = sessionStorage.getItem(APPLICATION_DRAFT_KEY);

        return saved ? JSON.parse(saved) : null;

    } catch (error) {
        console.error("Draft loading error:", error);
        return null;
    }
}

function clearApplicationDraft() {
    sessionStorage.removeItem(APPLICATION_DRAFT_KEY);
}


/* ==========================================
   AUTHENTICATION AND PROFILE
========================================== */

async function getProfile(userId) {
    const { data, error } = await sb
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

    if (error) throw error;

    return data;
}

function isAdmin() {
    return !!currentProfile &&
        currentProfile.role === "admin" &&
        currentProfile.status === "approved" &&
        currentProfile.is_banned !== true;
}

async function refreshUser() {
    const { data, error } = await sb.auth.getSession();

    if (error) throw error;

    currentUser = data.session?.user || null;
    currentProfile = null;
    currentApplication = null;

    if (currentUser) {
        currentProfile = await getProfile(currentUser.id);

        if (!currentProfile) {
            throw new Error("Your profile could not be found.");
        }

        if (currentProfile.is_banned) {
            await sb.auth.signOut();

            currentUser = null;
            currentProfile = null;

            toast("This account has been banned.");
            return;
        }

        const { data: application, error: appError } = await sb
            .from("applications")
            .select("*")
            .eq("user_id", currentUser.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (appError) throw appError;

        currentApplication = application;
    }

    updateSession();
}

function updateSession() {
    const sessionLabel = document.getElementById("sessionLabel");
    const adminButton = document.getElementById("adminMenuButton");

    if (sessionLabel) {
        sessionLabel.textContent =
            currentProfile ? currentProfile.username : "";
    }

    if (adminButton) {
        adminButton.hidden = !isAdmin();
    }
}


/* ==========================================
   SUBMIT APPLICATION
========================================== */

async function submitApplication(application) {
    if (!currentUser || !currentProfile) {
        throw new Error("Please log in before submitting.");
    }

    if (currentProfile.status === "approved") {
        throw new Error("Your account is already approved.");
    }

    if (!application || !application.rules_accepted) {
        throw new Error("You must accept the server rules.");
    }

    if (currentApplication?.status === "pending") {
        clearApplicationDraft();

        throw new Error(
            "You already have an application awaiting review."
        );
    }

    const { error } = await sb
        .from("applications")
        .insert({
            user_id: currentUser.id,
            ...application,
            status: "pending"
        });

    if (error) throw error;

    clearApplicationDraft();

    await refreshUser();

    const signupForm = document.getElementById("signupForm");

    if (signupForm) {
        signupForm.reset();
    }

    showPage("result");

    toast("Application submitted successfully!");
}


/* ==========================================
   AUTOMATIC DRAFT SUBMISSION
========================================== */

async function submitSavedApplication() {
    const draft = getApplicationDraft();

    if (!draft || !currentUser || !currentProfile) {
        return false;
    }

    if (currentApplication?.status === "pending") {
        clearApplicationDraft();
        toast("You already have a pending application.");
        return false;
    }

    try {
        await submitApplication(draft);
        return true;

    } catch (error) {
        console.error("Saved application error:", error);
        toast(error.message || "Could not submit saved application.");
        return false;
    }
}


/* ==========================================
   PAGE NAVIGATION
========================================== */

async function showPage(page) {
    const protectedPages = [
        "dashboard",
        "account",
        "server",
        "information",
        "rules",
        "description",
        "members",
        "banned",
        "admin",
        "result"
    ];

    if (protectedPages.includes(page) && !currentUser) {
        page = "login";
        toast("Please log in first.");
    }

    if (page === "admin" && !isAdmin()) {
        page = "dashboard";
        toast("Administrator access required.");
    }

    if (page === "banned" && !isAdmin()) {
        page = "dashboard";
        toast("Administrator access required.");
    }

    document.querySelectorAll(".page").forEach(element => {
        element.classList.toggle("active", element.id === page);
    });

    toggleMenu(false);
    updateSession();

    try {
        if (page === "dashboard") await renderDashboard();
        if (page === "account") renderAccount();
        if (page === "server") await renderServer();
        if (page === "members") await renderMembers();
        if (page === "banned") await renderBanned();
        if (page === "admin") await renderAdmin();
        if (page === "result") renderResult();

    } catch (error) {
        console.error(error);
        toast(error.message || "Something went wrong.");
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* ==========================================
   LOG OUT
========================================== */

async function logout() {
    const { error } = await sb.auth.signOut();

    if (error) {
        toast(error.message);
        return;
    }

    currentUser = null;
    currentProfile = null;
    currentApplication = null;

    updateSession();
    showPage("home");

    toast("Logged out successfully.");
}


/* ==========================================
   SIGNUP AND APPLICATION FORM
========================================== */

document.getElementById("signupForm").addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        const button = event.submitter;

        if (button) button.disabled = true;

        try {
            const application = getApplicationFormData();

            /*
             * EXISTING LOGGED-IN USER
             * Submit application without creating another account.
             */

            if (currentUser) {
                await submitApplication(application);
                return;
            }

            /*
             * NEW USER REGISTRATION
             */

            const email = document
                .getElementById("suEmail")
                .value.trim();

            const password = document
                .getElementById("suPass")
                .value;

            const username = document
                .getElementById("suName")
                .value.trim();

            /*
             * Save application before creating account.
             * This allows the application to survive email confirmation.
             */

            saveApplicationDraft(application);

            const { data, error } = await sb.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        username: username
                    }
                }
            });

            if (error) throw error;

            /*
             * EMAIL CONFIRMATION REQUIRED
             */

            if (!data.session) {
                toast(
                    "Account created! Confirm your email, then log in to submit your application."
                );

                return;
            }

            /*
             * SESSION AVAILABLE
             */

            await refreshUser();

            if (!currentUser) {
                throw new Error("Could not load your new account.");
            }

            await submitSavedApplication();

        } catch (error) {
            console.error(error);

            toast(
                error.message || "Could not create account or submit application."
            );

        } finally {
            if (button) button.disabled = false;
        }
    }
);


/* ==========================================
   LOGIN
========================================== */

document.getElementById("loginForm").addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        const button = event.submitter;

        if (button) button.disabled = true;

        try {
            const email = document
                .getElementById("liEmail")
                .value.trim();

            const password = document
                .getElementById("liPass")
                .value;

            const { error } = await sb.auth.signInWithPassword({
                email,
                password
            });

            if (error) throw error;

            await refreshUser();

            if (!currentUser) {
                throw new Error("Unable to load your account.");
            }

            document.getElementById("loginForm").reset();

            /*
             * If an application draft exists from registration,
             * submit it after successful login.
             */

            const submitted = await submitSavedApplication();

            if (submitted) return;

            showPage("dashboard");

            toast(
                "Welcome back, " + currentProfile.username + "!"
            );

        } catch (error) {
            console.error(error);
            toast(error.message || "Login failed.");

        } finally {
            if (button) button.disabled = false;
        }
    }
);


/* ==========================================
   APPLICATION RESULT
========================================== */

function renderResult() {
    if (!currentProfile) return;

    const status =
        currentApplication?.status || currentProfile.status;

    const statusElement =
        document.getElementById("resultStatus");

    statusElement.textContent =
        "APPLICATION " + status.toUpperCase();

    statusElement.className =
        "status " + status.toLowerCase();

    const app = currentApplication || {};

    document.getElementById("resultDetails").innerHTML = [
        ["Username", currentProfile.username],
        ["Status", status],
        ["Contact", app.contact],
        ["Age", app.age],
        ["Previous server", app.last_server],
        ["Server type", app.server_type],
        ["Requested role", app.requested_role],
        ["Playtime", app.play_frequency],
        ["Reason", app.reason],
        ["Rules", app.rules_accepted ? "Agreed" : "Not accepted"]
    ].map(item => detail(...item)).join("");
}


/* ==========================================
   SERVER SETTINGS
========================================== */

async function loadServerSettings() {
    const { data, error } = await sb
        .from("server_settings")
        .select("*")
        .limit(1)
        .maybeSingle();

    if (error) throw error;

    serverSettings = data || DEFAULT_SERVER;

    return serverSettings;
}

async function renderServer() {
    const settings = await loadServerSettings();

    document.getElementById("serverDetails").innerHTML = [
        ["Server name", settings.server_name],
        ["Address", settings.server_address],
        ["Version", settings.server_version],
        ["Description", settings.description],
        ["Announcement", settings.announcement]
    ].map(item => detail(...item)).join("");
}


/* ==========================================
   DASHBOARD
========================================== */

async function renderDashboard() {
    if (!currentProfile) return;

    const settings = await loadServerSettings();

    const { count, error: countError } = await sb
        .from("profiles")
        .select("*", {
            count: "exact",
            head: true
        })
        .eq("status", "approved")
        .eq("is_banned", false);

    if (countError) throw countError;

    const { data: members, error: memberError } = await sb
        .from("profiles")
        .select("username, role")
        .eq("status", "approved")
        .eq("is_banned", false)
        .limit(6);

    if (memberError) throw memberError;

    document.getElementById("statMembers").textContent =
        count || 0;

    document.getElementById("statStatus").textContent =
        currentProfile.status;

    document.getElementById("statRole").textContent =
        currentProfile.role;

    document.getElementById("memberStatus").textContent =
        currentProfile.status.toUpperCase();

    document.getElementById("dashServer").innerHTML = `
        <p><b>${safe(settings.server_name)}</b></p>
        <p>Address: ${safe(settings.server_address)}</p>
        <p>Version: ${safe(settings.server_version)}</p>
        <p>${safe(settings.description)}</p>
    `;

    document.getElementById("dashAnnouncements").innerHTML =
        `<p>${safe(settings.announcement)}</p>`;

    document.getElementById("dashMembers").innerHTML =
        (members || []).map(memberCard).join("") ||
        '<p class="muted">No approved members yet.</p>';

    document.getElementById("dashApplication").textContent =
        currentApplication
            ? "Your application is currently " +
              currentApplication.status + "."
            : "You have not submitted an application yet.";
}


/* ==========================================
   ACCOUNT
========================================== */

function renderAccount() {
    if (!currentProfile || !currentUser) return;

    const app = currentApplication || {};

    document.getElementById("accountDetails").innerHTML = [
        ["Email", currentUser.email],
        ["Username", currentProfile.username],
        ["Status", currentProfile.status],
        ["Role", currentProfile.role],
        ["Contact", app.contact],
        ["Age", app.age],
        [
            "Joined",
            currentProfile.created_at
                ? new Date(currentProfile.created_at).toLocaleString()
                : "Not available"
        ],
        ["Previous server", app.last_server],
        ["Server type", app.server_type],
        ["Playtime", app.play_frequency],
        ["Application reason", app.reason]
    ].map(item => detail(...item)).join("");
}


/* ==========================================
   MEMBER LIST
========================================== */

function memberCard(user) {
    const name = user.username || "Unknown";

    return `
        <div class="member-card">
            <div class="member-avatar">
                ${safe(name.slice(0, 1).toUpperCase())}
            </div>

            <b>${safe(name)}</b>

            <small>
                ${safe(user.role || "Member")} · Member
            </small>
        </div>
    `;
}

async function renderMembers() {
    const search = (
        document.getElementById("memberSearch")?.value || ""
    ).toLowerCase();

    const { data, error } = await sb
        .from("profiles")
        .select("username, role")
        .eq("status", "approved")
        .eq("is_banned", false)
        .order("created_at", {
            ascending: false
        });

    if (error) throw error;

    const filtered = (data || []).filter(user =>
        (user.username || "").toLowerCase().includes(search)
    );

    document.getElementById("allMembers").innerHTML =
        filtered.map(memberCard).join("") ||
        '<p class="muted">No matching approved members.</p>';
}


/* ==========================================
   BANNED PLAYERS
========================================== */

async function renderBanned() {
    if (!isAdmin()) return;

    const { data, error } = await sb
        .from("profiles")
        .select("username, role")
        .eq("is_banned", true);

    if (error) throw error;

    document.getElementById("bannedList").innerHTML =
        (data || []).map(user =>
            `<p>${safe(user.username)} · ${safe(user.role)}</p>`
        ).join("") ||
        '<p class="muted">No banned players.</p>';
}


/* ==========================================
   ADMIN CONSOLE
========================================== */

async function renderAdmin() {
    const loading =
        document.getElementById("adminLoading");

    const consoleElement =
        document.getElementById("adminConsole");

    loading.hidden = false;
    consoleElement.hidden = true;

    await refreshUser();

    if (!isAdmin()) {
        loading.textContent =
            "Access denied. Administrator permission required.";

        return;
    }

    loading.hidden = true;
    consoleElement.hidden = false;

    const { data: applications, error: appError } = await sb
        .from("applications")
        .select("*")
        .order("created_at", {
            ascending: false
        });

    if (appError) throw appError;

    const { data: profiles, error: profileError } = await sb
        .from("profiles")
        .select("*")
        .order("created_at", {
            ascending: false
        });

    if (profileError) throw profileError;

    const profileMap = new Map(
        (profiles || []).map(profile => [
            profile.id,
            profile
        ])
    );

    const pending = (applications || []).filter(app =>
        app.status === "pending"
    ).length;

    const approved = (profiles || []).filter(profile =>
        profile.status === "approved" &&
        !profile.is_banned
    ).length;

    document.getElementById("adminTotal").textContent =
        applications?.length || 0;

    document.getElementById("adminPending").textContent =
        pending;

    document.getElementById("adminApproved").textContent =
        approved;

    document.getElementById("applicationsList").innerHTML =
        (applications || []).map(app => {
            const profile = profileMap.get(app.user_id);

            const name =
                profile?.username || app.gamertag || "Unknown";

            return `
                <article class="application-row">

                    <h4>
                        ${safe(name)}

                        <span class="status ${safe(app.status)}">
                            ${safe(app.status.toUpperCase())}
                        </span>
                    </h4>

                    <p>
                        Age: ${safe(app.age)}
                        · Role: ${safe(app.requested_role)}
                    </p>

                    <p>Contact: ${safe(app.contact)}</p>

                    <p>
                        Previous server: ${safe(app.last_server)}
                        · Type: ${safe(app.server_type)}
                    </p>

                    <p>Playtime: ${safe(app.play_frequency)}</p>

                    <p>Reason: ${safe(app.reason)}</p>

                    <div class="row-actions">

                        ${app.status !== "approved" ? `
                            <button class="primary"
                                onclick="setStatus(
                                    '${app.id}',
                                    '${app.user_id}',
                                    'approved'
                                )">
                                ACCEPT
                            </button>
                        ` : ""}

                        ${app.status !== "rejected" ? `
                            <button class="danger"
                                onclick="setStatus(
                                    '${app.id}',
                                    '${app.user_id}',
                                    'rejected'
                                )">
                                REJECT
                            </button>
                        ` : ""}

                        ${profile?.is_banned ? `
                            <button class="ghost"
                                onclick="banUser(
                                    '${app.user_id}',
                                    false
                                )">
                                UNBAN
                            </button>
                        ` : `
                            <button class="ghost"
                                onclick="banUser(
                                    '${app.user_id}',
                                    true
                                )">
                                BAN
                            </button>
                        `}

                    </div>
                </article>
            `;
        }).join("") ||
        '<p class="muted">No applications yet.</p>';

    await loadAdminSettings();
}


/* ==========================================
   APPROVE / REJECT APPLICATION
========================================== */

async function setStatus(applicationId, userId, status) {
    if (!isAdmin()) {
        toast("Administrator access required.");
        return;
    }

    try {
        const { error: appError } = await sb
            .from("applications")
            .update({ status })
            .eq("id", applicationId);

        if (appError) throw appError;

        const { error: profileError } = await sb
            .from("profiles")
            .update({ status })
            .eq("id", userId);

        if (profileError) throw profileError;

        toast("Application marked " + status + ".");

        await renderAdmin();

    } catch (error) {
        console.error(error);
        toast(error.message || "Could not update application.");
    }
}


/* ==========================================
   BAN / UNBAN
========================================== */

async function banUser(userId, banned) {
    if (!isAdmin()) {
        toast("Administrator access required.");
        return;
    }

    try {
        const { error } = await sb
            .from("profiles")
            .update({
                is_banned: banned
            })
            .eq("id", userId);

        if (error) throw error;

        toast(
            banned ? "Player banned." : "Player unbanned."
        );

        await renderAdmin();

    } catch (error) {
        console.error(error);
        toast(error.message || "Could not update ban.");
    }
}


/* ==========================================
   ADMIN SERVER SETTINGS
========================================== */

async function loadAdminSettings() {
    const settings = await loadServerSettings();

    document.getElementById("cfgName").value =
        settings.server_name || "";

    document.getElementById("cfgAddress").value =
        settings.server_address || "";

    document.getElementById("cfgVersion").value =
        settings.server_version || "";

    document.getElementById("cfgDescription").value =
        settings.description || "";

    document.getElementById("cfgAnnouncement").value =
        settings.announcement || "";
}

document.getElementById("serverForm").addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        if (!isAdmin()) {
            toast("Administrator access required.");
            return;
        }

        const button = event.submitter;

        if (button) button.disabled = true;

        try {
            const values = {
                server_name: document.getElementById("cfgName").value.trim(),
                server_address: document.getElementById("cfgAddress").value.trim(),
                server_version: document.getElementById("cfgVersion").value.trim(),
                description: document.getElementById("cfgDescription").value.trim(),
                announcement: document.getElementById("cfgAnnouncement").value.trim()
            };

            const { data: existing, error: findError } = await sb
                .from("server_settings")
                .select("id")
                .limit(1)
                .maybeSingle();

            if (findError) throw findError;

            let result;

            if (existing) {
                result = await sb
                    .from("server_settings")
                    .update(values)
                    .eq("id", existing.id);

            } else {
                result = await sb
                    .from("server_settings")
                    .insert(values);
            }

            if (result.error) throw result.error;

            await loadServerSettings();

            toast("Server information saved!");

        } catch (error) {
            console.error(error);
            toast(error.message || "Could not save server information.");

        } finally {
            if (button) button.disabled = false;
        }
    }
);


/* ==========================================
   EXPORT BACKUP
========================================== */

async function exportData() {
    if (!isAdmin()) {
        toast("Administrator access required.");
        return;
    }

    try {
        const [
            profilesResult,
            applicationsResult,
            settingsResult
        ] = await Promise.all([
            sb.from("profiles").select("*"),
            sb.from("applications").select("*"),
            sb.from("server_settings").select("*")
        ]);

        if (profilesResult.error) throw profilesResult.error;
        if (applicationsResult.error) throw applicationsResult.error;
        if (settingsResult.error) throw settingsResult.error;

        const backup = {
            exported_at: new Date().toISOString(),
            profiles: profilesResult.data,
            applications: applicationsResult.data,
            server_settings: settingsResult.data
        };

        const blob = new Blob(
            [JSON.stringify(backup, null, 2)],
            {
                type: "application/json"
            }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = "vanilla-smp-backup.json";

        link.click();

        URL.revokeObjectURL(url);

        toast("Backup exported!");

    } catch (error) {
        console.error(error);
        toast(error.message || "Backup failed.");
    }
}


/* ==========================================
   AUTH STATE CHANGES
========================================== */

sb.auth.onAuthStateChange(() => {
    setTimeout(async () => {
        try {
            await refreshUser();

            const activePage =
                document.querySelector(".page.active")?.id;

            if (currentUser && activePage === "login") {
                const submitted = await submitSavedApplication();

                if (!submitted) {
                    showPage("dashboard");
                }
            }

            if (!currentUser && activePage !== "home") {
                showPage("home");
            }

        } catch (error) {
            console.error(error);

            toast("Could not refresh account information.");
        }
    }, 0);
});


/* ==========================================
   START APPLICATION
========================================== */

async function startApp() {
    try {
        if (
            SUPABASE_URL.includes("PASTE_") ||
            SUPABASE_KEY.includes("PASTE_")
        ) {
            throw new Error(
                "Add your Supabase URL and publishable key in app.js."
            );
        }

        await refreshUser();

        if (currentUser) {
            showPage("dashboard");
        } else {
            showPage("home");
        }

    } catch (error) {
        console.error(error);

        toast(
            error.message || "Could not connect to Supabase."
        );
    }
}

startApp();