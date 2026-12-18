
/* ==========================================
   VANILLA SMP PORTAL
   Supabase-connected application
   Application archives + incomplete accounts
   Automatic application saving during signup
========================================== */


/* ==========================================
   SUPABASE CONFIGURATION
========================================== */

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

let adminApplications = [];
let adminProfiles = [];
let activeApplicationFilter = "pending";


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
   APPLICATION FORM MODE
========================================== */

function updateApplicationFormMode() {
    const credentials = document.getElementById("signupCredentials");
    const emailInput = document.getElementById("suEmail");
    const passwordInput = document.getElementById("suPass");
    const notice = document.getElementById("applicationModeNotice");
    const heading = document.querySelector("#signup h2");
    const submitButton = document.getElementById("signupSubmitButton");

    if (!credentials || !emailInput || !passwordInput) return;

    const loggedIn = !!currentUser;

    credentials.hidden = loggedIn;

    emailInput.required = !loggedIn;
    passwordInput.required = !loggedIn;

    if (notice) {
        notice.hidden = !loggedIn;
    }

    if (heading) {
        heading.textContent = loggedIn
            ? "Complete your application"
            : "Create your account";
    }

    if (submitButton) {
        submitButton.textContent = loggedIn
            ? "SUBMIT APPLICATION"
            : "CREATE ACCOUNT / APPLY";
    }

    if (loggedIn && currentProfile) {
        const nameInput = document.getElementById("suName");

        if (nameInput && !nameInput.value) {
            nameInput.value = currentProfile.username || "";
        }
    }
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

function saveApplicationDraft(application, email) {
    const draft = {
        email: String(email || "").trim().toLowerCase(),
        application: application,
        saved_at: new Date().toISOString()
    };

    sessionStorage.setItem(
        APPLICATION_DRAFT_KEY,
        JSON.stringify(draft)
    );
}

function getApplicationDraft() {
    try {
        const saved = sessionStorage.getItem(APPLICATION_DRAFT_KEY);

        if (!saved) return null;

        const parsed = JSON.parse(saved);

        if (
            !parsed ||
            !parsed.email ||
            !parsed.application
        ) {
            return null;
        }

        return parsed;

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

            updateSession();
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

    updateApplicationFormMode();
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

    if (
        !application.gamertag ||
        !application.age ||
        !application.reason ||
        !application.requested_role ||
        !application.play_frequency ||
        !application.last_server ||
        !application.server_type
    ) {
        throw new Error("Please complete all required application fields.");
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

    updateApplicationFormMode();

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

    const draftEmail = draft.email.toLowerCase();
    const accountEmail = (currentUser.email || "").toLowerCase();

    if (draftEmail !== accountEmail) {
        clearApplicationDraft();

        toast(
            "Saved application belongs to another account. Please complete your own application."
        );

        return false;
    }

    if (currentApplication?.status === "pending") {
        clearApplicationDraft();

        toast("You already have a pending application.");

        return false;
    }

    try {
        await submitApplication(draft.application);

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
        if (page === "signup") {
            updateApplicationFormMode();
        }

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

            if (currentUser) {
                await submitApplication(application);
                return;
            }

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
             * Keep a temporary draft as a fallback.
             * The primary application save now happens
             * through the Supabase signup trigger.
             */

            saveApplicationDraft(application, email);

            /*
             * IMPORTANT FIX:
             * Send the complete application answers
             * inside Supabase user metadata.
             *
             * The database trigger saves these answers
             * directly into public.applications.
             */

            const { data, error } = await sb.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        username: username,
                        application: application
                    }
                }
            });

            if (error) throw error;

            /*
             * Email confirmation is enabled.
             * The database trigger has already saved
             * the profile and application.
             */

            if (!data.session) {
                toast(
                    "Account created! Check your Gmail to confirm your email. Your application has been saved."
                );

                return;
            }

            /*
             * If confirmation is disabled and a session
             * is immediately created, load the application.
             */

            await refreshUser();

            if (!currentUser) {
                throw new Error("Could not load your new account.");
            }

            /*
             * The trigger should already have inserted
             * the pending application.
             */

            if (currentApplication?.status === "pending") {
                clearApplicationDraft();

                const signupForm = document.getElementById("signupForm");

                if (signupForm) {
                    signupForm.reset();
                }

                showPage("result");

                toast("Application submitted successfully!");

                return;
            }

            /*
             * Fallback for accounts where the trigger
             * did not create an application.
             */

            await submitSavedApplication();

        } catch (error) {
            console.error(error);

            toast(
                error.message ||
                "Could not create account or submit application."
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
             * If the signup trigger already saved the
             * application, this function will detect it
             * and avoid inserting a duplicate.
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

    const displayStatus =
        currentApplication?.status || currentProfile.status;

    document.getElementById("statStatus").textContent =
        displayStatus;

    document.getElementById("statRole").textContent =
        currentApplication?.requested_role ||
        currentProfile.role;

    document.getElementById("memberStatus").textContent =
        displayStatus.toUpperCase();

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

    const applicationStatus = currentApplication?.status;

    document.getElementById("dashApplication").textContent =
        applicationStatus
            ? "Your application is currently " + applicationStatus + "."
            : "You have not submitted an application yet.";

    const applyButton =
        document.getElementById("dashboardApplyButton");

    if (applyButton) {
        applyButton.hidden =
            currentProfile.status === "approved" ||
            applicationStatus === "pending";

        applyButton.textContent =
            applicationStatus === "rejected"
                ? "REAPPLY"
                : "APPLY NOW";
    }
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
        ["Status", app.status || currentProfile.status],
        ["Role", app.requested_role || currentProfile.role],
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
   ADMIN APPLICATION FILTERS
========================================== */

function setApplicationFilter(status) {
    const allowed = [
        "pending",
        "approved",
        "rejected"
    ];

    if (!allowed.includes(status)) return;

    activeApplicationFilter = status;

    document.getElementById("tabPending")?.classList.toggle(
        "active",
        status === "pending"
    );

    document.getElementById("tabApproved")?.classList.toggle(
        "active",
        status === "approved"
    );

    document.getElementById("tabRejected")?.classList.toggle(
        "active",
        status === "rejected"
    );

    renderApplicationList();
}


/* ==========================================
   ADMIN APPLICATION LIST
========================================== */

function renderApplicationList() {
    const container =
        document.getElementById("applicationsList");

    if (!container) return;

    const filtered = adminApplications.filter(app =>
        app.status === activeApplicationFilter
    );

    if (!filtered.length) {
        const messages = {
            pending: "There are no pending applications.",
            approved: "No approved applications in the archive.",
            rejected: "No rejected applications in the archive."
        };

        container.innerHTML = `
            <div class="application-empty">
                ${safe(messages[activeApplicationFilter])}
            </div>
        `;

        return;
    }

    const profileMap = new Map(
        adminProfiles.map(profile => [
            profile.id,
            profile
        ])
    );

    const uniqueApplications = [
        ...new Map(
            filtered.map(app => [app.id, app])
        ).values()
    ];

    container.innerHTML = uniqueApplications.map(app => {
        const profile = profileMap.get(app.user_id);

        const name =
            profile?.username ||
            app.gamertag ||
            "Unknown";

        const applicationId = safe(app.id);
        const userId = safe(app.user_id);

        const banned = profile?.is_banned === true;

        return `
            <article class="application-row" data-application-id="${applicationId}">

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

                <p>
                    Submitted:
                    ${safe(
                        app.created_at
                            ? new Date(app.created_at).toLocaleString()
                            : "Unknown"
                    )}
                </p>

                <div class="row-actions">

                    ${app.status === "pending" ? `
                        <button class="primary"
                            onclick="setStatus(
                                '${applicationId}',
                                '${userId}',
                                'approved'
                            )">
                            ACCEPT
                        </button>

                        <button class="danger"
                            onclick="setStatus(
                                '${applicationId}',
                                '${userId}',
                                'rejected'
                            )">
                            REJECT
                        </button>
                    ` : ""}

                    ${banned ? `
                        <button class="ghost"
                            onclick="banUser('${userId}', false)">
                            UNBAN
                        </button>
                    ` : `
                        <button class="ghost"
                            onclick="banUser('${userId}', true)">
                            BAN
                        </button>
                    `}

                </div>

            </article>
        `;
    }).join("");
}


/* ==========================================
   ADMIN INCOMPLETE APPLICATIONS
========================================== */

function renderIncompleteApplications() {
    const container =
        document.getElementById("incompleteAccountsList");

    const countElement =
        document.getElementById("incompleteCount");

    if (!container) return;

    const applicationUserIds = new Set(
        adminApplications.map(app => app.user_id)
    );

    const incomplete = adminProfiles.filter(profile =>
        profile.status === "pending" &&
        !profile.is_banned &&
        !applicationUserIds.has(profile.id)
    );

    if (countElement) {
        countElement.textContent = incomplete.length;
    }

    if (!incomplete.length) {
        container.innerHTML = `
            <div class="application-empty">
                All pending accounts have submitted an application.
            </div>
        `;

        return;
    }

    container.innerHTML = incomplete.map(profile => `
        <div class="incomplete-account">

            <div class="incomplete-account-info">
                <strong>${safe(profile.username || "Unknown")}</strong>

                <small>
                    Registered:
                    ${safe(
                        profile.created_at
                            ? new Date(profile.created_at).toLocaleString()
                            : "Unknown"
                    )}
                </small>

                <small>
                    Account ID: ${safe(profile.id)}
                </small>
            </div>

            <div class="row-actions">
                <span class="pill pending">
                    INCOMPLETE
                </span>

                <button class="primary"
                    onclick="approveIncompleteAccount('${safe(profile.id)}')">
                    APPROVE ACCOUNT
                </button>
            </div>

        </div>
    `).join("");
}


/* ==========================================
   APPROVE INCOMPLETE ACCOUNT
========================================== */

async function approveIncompleteAccount(userId) {
    if (!isAdmin()) {
        toast("Administrator access required.");
        return;
    }

    try {
        const { data, error: sessionError } = await sb.auth.getSession();

        if (sessionError) throw sessionError;

        const token = data.session?.access_token;

        if (!token) {
            throw new Error("Please sign in again.");
        }

        const response = await fetch("/api/approve-incomplete", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
                userId
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Could not approve account."
            );
        }

        toast(result.message);

        await renderAdmin();

    } catch (error) {
        console.error(error);

        toast(error.message || "Could not approve account.");
    }
}

/* ==========================================
   ADMIN CONSOLE
========================================== */

async function renderAdmin() {
    const loading =
        document.getElementById("adminLoading");

    const consoleElement =
        document.getElementById("adminConsole");

    if (!loading || !consoleElement) return;

    loading.hidden = false;
    consoleElement.hidden = true;

    await refreshUser();

    if (!isAdmin()) {
        loading.textContent =
            "Access denied. Administrator permission required.";

        return;
    }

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

    adminApplications = applications || [];
    adminProfiles = profiles || [];

    /*
     * Count unique accounts, not individual applications.
     */

    const countUniqueUsers = status => new Set(
        adminApplications
            .filter(app => app.status === status)
            .map(app => app.user_id)
    ).size;

    const pending = countUniqueUsers("pending");
    const approved = countUniqueUsers("approved");
    const rejected = countUniqueUsers("rejected");

    document.getElementById("adminTotal").textContent =
        adminApplications.length;

    document.getElementById("adminPending").textContent =
        pending;

    document.getElementById("adminApproved").textContent =
        approved;

    document.getElementById("adminRejected").textContent =
        rejected;

    document.getElementById("tabPendingCount").textContent =
        pending;

    document.getElementById("tabApprovedCount").textContent =
        approved;

    document.getElementById("tabRejectedCount").textContent =
        rejected;

    renderIncompleteApplications();

    loading.hidden = true;
    consoleElement.hidden = false;

    setApplicationFilter(activeApplicationFilter);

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

    if (!["approved", "rejected"].includes(status)) {
        toast("Invalid application status.");
        return;
    }

    try {
        const { data, error: sessionError } = await sb.auth.getSession();

        if (sessionError) throw sessionError;

        const token = data.session?.access_token;

        if (!token) {
            throw new Error("Please sign in again.");
        }

        const response = await fetch("/api/application-status", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
                applicationId,
                status
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Could not update application."
            );
        }

        toast(result.message);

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
