const API_URL = "http://127.0.0.1:8000";

const loginTab = document.getElementById("loginTab");
const signupTab = document.getElementById("signupTab");
const loginForm = document.getElementById("loginForm");
const signupForm = document.getElementById("signupForm");
const message = document.getElementById("message");
const dashboard = document.getElementById("dashboard");

let accessToken = null;
let refreshToken = null;

function showMessage(text, success = false) {
    message.textContent = text;
    message.style.color = success ? "#15803d" : "#b91c1c";
}

function showTab(tab) {
    const isLogin = tab === "login";

    loginForm.hidden = !isLogin;
    signupForm.hidden = isLogin;
    dashboard.hidden = true;

    loginTab.classList.toggle("active", isLogin);
    signupTab.classList.toggle("active", !isLogin);

    showMessage("");
}

loginTab.addEventListener("click", () => showTab("login"));
signupTab.addEventListener("click", () => showTab("signup"));

signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("Creating account...", true);

    try {
        const response = await fetch(`${API_URL}/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: document.getElementById("signupName").value,
                email: document.getElementById("signupEmail").value,
                password: document.getElementById("signupPassword").value
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Signup failed");
        }

        signupForm.reset();
        showTab("login");
        document.getElementById("loginEmail").value = data.email;
        showMessage("Account created! Please log in.", true);
    } catch (error) {
        showMessage(error.message || "Could not connect to server");
    }
});

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("Logging in...", true);

    try {
        const response = await fetch(`${API_URL}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: document.getElementById("loginEmail").value,
                password: document.getElementById("loginPassword").value
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Login failed");
        }

        accessToken = data.access_token;
        refreshToken = data.refresh_token;

        const user = await getCurrentUser();

    if (!user) {
     showMessage("Session expired. Please log in again.");
     return;
}

        loginForm.hidden = true;
        signupForm.hidden = true;
        loginTab.hidden = true;
        signupTab.hidden = true;
        dashboard.hidden = false;

        document.getElementById("userDetails").textContent =
    `Welcome, ${user.name}! Your email is ${user.email}.`;

        showMessage("Login successful!", true);
    } catch (error) {
        showMessage(error.message || "Could not connect to server");
    }
});

document.getElementById("logoutButton").addEventListener("click", () => {
    accessToken = null;
    refreshToken = null;

    loginTab.hidden = false;
    signupTab.hidden = false;
    loginForm.reset();

    showTab("login");
    showMessage("Logged out successfully.", true);
});

//refresh token
async function refreshAccessToken() {
    console.log("Refresh token:", refreshToken);

    const response = await fetch(`${API_URL}/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken })
    });

    const result = await response.text();
    console.log("Refresh response:", response.status, result);

    if (!response.ok) {
        accessToken = null;
        refreshToken = null;
        return false;
    }

    const data = JSON.parse(result);
    accessToken = data.access_token;
    return true;
}

async function getCurrentUser() {
    let response = await fetch(`${API_URL}/me`, {
        headers: {
            "Authorization": `Bearer ${accessToken}`
        }
    });

    if (response.status === 401 && refreshToken) {
        const refreshed = await refreshAccessToken();

        if (!refreshed) {
            accessToken = null;
            refreshToken = null;
            return null;
        }

        response = await fetch(`${API_URL}/me`, {
            headers: {
                "Authorization": `Bearer ${accessToken}`
            }
        });
    }

    if (!response.ok) {
        return null;
    }

    return await response.json();
}