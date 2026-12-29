const API_URL = "http://127.0.0.1:8000";

const loginTab = document.getElementById("loginTab");
const signupTab = document.getElementById("signupTab");
const loginForm = document.getElementById("loginForm");
const signupForm = document.getElementById("signupForm");
const message = document.getElementById("message");
const dashboard = document.getElementById("dashboard");
const userLoginTab = document.getElementById("userLoginTab");
const adminLoginTab = document.getElementById("adminLoginTab");
const loginType = document.getElementById("loginType");
const loginButton = document.getElementById("loginButton");
const taskForm = document.getElementById("taskForm");
const taskTitle = document.getElementById("taskTitle");
const taskDescription = document.getElementById("taskDescription");
const taskList = document.getElementById("taskList");
const taskMessage = document.getElementById("taskMessage");
const taskSubmit = document.getElementById("taskSubmit");
const cancelEdit = document.getElementById("cancelEdit");


let currentRole = null;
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

function selectLoginRole(role) {
    loginType.value = role;

    userLoginTab.classList.toggle("active", role === "user");
    adminLoginTab.classList.toggle("active", role === "admin");

    loginButton.textContent =
        role === "admin" ? "Admin Login" : "User Login";

    signupTab.hidden = role === "admin";
    signupForm.hidden = true;
    loginForm.hidden = false;

    showMessage("");
}


userLoginTab.addEventListener("click", () => {
    selectLoginRole("user");
});

adminLoginTab.addEventListener("click", () => {
    selectLoginRole("admin");
});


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
    password: document.getElementById("loginPassword").value,
    login_type: loginType.value
})
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Login failed");
        }

        accessToken = data.access_token;
        refreshToken = data.refresh_token;
        currentRole = data.role;

        const user = await getCurrentUser();


if (!user) {
    showMessage("Session expired. Please log in again.");
    return;
}

if (currentRole !== "admin" && currentRole !== "user") {
    showMessage("Invalid role. Please log in again.");
    return;
}

loginForm.hidden = true;
signupForm.hidden = true;
loginTab.hidden = true;
signupTab.hidden = true;
document.getElementById("loginContainer").hidden = true;
document.getElementById("adminDashboard").hidden =
    currentRole !== "admin";

dashboard.hidden = currentRole !== "user";

if (currentRole === "admin") {
    document.getElementById("adminDetails").textContent = user.name;
} else {
    document.getElementById("userDetails").textContent =
        `Welcome, ${user.name}! Your email is ${user.email}.`;

document.getElementById("dashboardSection").hidden = false;
document.getElementById("attendanceSection").hidden = true;
document.getElementById("workspaceSection").hidden = true;

    await loadTasks();
}

showMessage("Login successful!", true);

    } catch (error) {
        showMessage(error.message || "Could not connect to server");
    }
});

const logout = () => {
    accessToken = null;
    refreshToken = null;
    currentRole = null;
    try {
        dashboard.hidden = true;
        document.getElementById("adminDashboard").hidden = true;

        loginTab.hidden = false;
        signupTab.hidden = false;

        loginForm.reset();
        document.getElementById("loginContainer").hidden = false;
        showTab("login");
        showMessage("Logged out successfully.", true);
    } catch (error) {
        taskMessage.textContent = error.message;
    }
};

document.getElementById("logoutButton").addEventListener("click", logout);
document.getElementById("adminLogoutButton").addEventListener("click", logout);


async function refreshAccessToken() {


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


let editingTaskId = null;

async function taskRequest(url, options = {}) {
    console.log("Token exists:", Boolean(accessToken));
    let response = await fetch(`${API_URL}${url}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${accessToken}`,
            ...options.headers
        }
    });

    if (response.status === 401 && refreshToken) {
        const refreshed = await refreshAccessToken();

        if (refreshed) {
            response = await fetch(`${API_URL}${url}`, {
                ...options,
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${accessToken}`,
                    ...options.headers
                }
            });
        }
    }

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Request failed");
    }

    if (response.status === 204) return null;
    return response.json();
}

async function loadTasks() {
    try {
        const tasks = await taskRequest("/tasks");
        taskList.replaceChildren();

        tasks.forEach(task => {
            const item = document.createElement("li");
            const details = document.createElement("span");
            details.textContent =
                `${task.title} — ${task.description || "No description"} `;

            const editButton = document.createElement("button");
            editButton.textContent = "Edit";
            editButton.type = "button";
            editButton.onclick = () => {
                editingTaskId = task.id;
                taskTitle.value = task.title;
                taskDescription.value = task.description || "";
                taskSubmit.textContent = "Update Task";
                cancelEdit.hidden = false;
            };

            const deleteButton = document.createElement("button");
            deleteButton.textContent = "Delete";
            deleteButton.type = "button";
            deleteButton.onclick = async () => {
                try {
                    await taskRequest(`/tasks/${task.id}`, {
                        method: "DELETE"
                    });
                    await loadTasks();
                    taskMessage.textContent = "Task deleted!";
                }  catch(error) {
                    taskMessage.textContent = error.message;
                }
            };

            item.append(details, editButton, deleteButton);
            taskList.appendChild(item);
        });
    } catch (error) {
        taskMessage.textContent = error.message;
    }
}

taskForm.addEventListener("submit", async event => {
    event.preventDefault();

    const body = JSON.stringify({
        title: taskTitle.value.trim(),
        description: taskDescription.value.trim() || null
    });

    try {
        if (editingTaskId === null) {
            await taskRequest("/tasks", {
                method: "POST",
                body
            });
            taskMessage.textContent = "Task created!";
        } else {
            await taskRequest(`/tasks/${editingTaskId}`, {
                method: "PUT",
                body
            });
            taskMessage.textContent = "Task updated!";
        }

        resetTaskForm();
        await loadTasks();
    } catch (error) {
        taskMessage.textContent = error.message;
    }
});

function resetTaskForm() {
    editingTaskId = null;
    taskForm.reset();
    taskSubmit.textContent = "Add Task";
    cancelEdit.hidden = true;
}

cancelEdit.addEventListener("click", resetTaskForm);

const menuToggle = document.getElementById("menuToggle");

menuToggle.addEventListener("click", () => {
    const collapsed = dashboard.classList.toggle("sidebar-collapsed");
    menuToggle.setAttribute("aria-expanded", String(!collapsed));
});



async function loadAllUsers() {
    console.log("loadAllUsers started");

    const section = document.getElementById("adminDataSection");
    const content = document.getElementById("adminDataContent");
    const title = document.getElementById("adminSectionTitle");
    const overview = document.getElementById("adminOverview");


    section.hidden = false;
    overview.hidden = true;
    title.textContent = "All Users";
    content.textContent = "Loading users...";

    try {
        const users = await taskRequest("/admin/users");
        console.log("Users received:", users);
        const table = document.createElement("table");
        table.className = "users-table";

        table.innerHTML = `
            <thead>
                <tr>
                    <th>User ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        users.forEach(user => {
            const row = tbody.insertRow();

            [user.id, user.name, user.email, user.role].forEach(value => {
                row.insertCell().textContent = value ?? "";
            });
        });

        content.replaceChildren(
            users.length ? table : document.createTextNode("No users found.")
        );

    } catch (error) {
        content.textContent = "Error: " + error.message;
        console.error(error);
    }
}


async function loadAllAudits() {
    const section = document.getElementById("adminDataSection");
    const content = document.getElementById("adminDataContent");
    const title = document.getElementById("adminSectionTitle");
    const overview = document.getElementById("adminOverview");

    section.hidden = false;
    overview.hidden = true;
    title.textContent = "Audit Logs";
    content.textContent = "Loading audit logs...";

    try {
        const logs = await taskRequest("/audit-logs");
        const table = document.createElement("table");
        table.className = "users-table";

        table.innerHTML = `
            <thead>
                <tr>
                    <th>Log ID</th>
                    <th>User ID</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Entity ID</th>
                    <th>Details</th>
                    <th>Created At</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        logs.forEach(log => {
            const row = tbody.insertRow();

            [
                log.id,
                log.user_id,
                log.action,
                log.entity_type,
                log.entity_id,
                log.details,
                log.created_at
            ].forEach(value => {
                row.insertCell().textContent = value ?? "";
            });
        });

        content.replaceChildren(
            logs.length ? table : document.createTextNode("No audit logs found.")
        );
    } catch (error) {
        content.textContent = "Failed to load audit logs: " + error.message;
        console.error(error);
    }
}

async function loadAllTasks() {
    const content = document.getElementById("adminDataContent");
    const section = document.getElementById("adminDataSection");
    const overview = document.getElementById("adminOverview");

    section.hidden = false;
    overview.hidden = true;
    document.getElementById("adminSectionTitle").textContent = "All Tasks";
    content.textContent = "Loading tasks...";

    const deletedButton = document.createElement("button");
    deletedButton.textContent = "♻ View Deleted Tasks";
    deletedButton.onclick = loadDeletedTasks;

    try {
        const response = await fetch(`${API_URL}/admin/tasks`, {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        if (!response.ok) throw new Error(await response.text());

        const tasks = await response.json();
        const table = document.createElement("table");
        table.className = "users-table";

        table.innerHTML = `
            <thead>
                <tr>
                    <th>Task ID</th>
                    <th>Title</th>
                    <th>Description</th>
                    <th>Owner ID</th>
                    <th>Owner Name</th>
                    <th>Owner Email</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        tasks.forEach(task => {
            const row = tbody.insertRow();

            [
                task.task_id,
                task.title,
                task.description,
                task.owner_id,
                task.owner_name,
                task.owner_email
            ].forEach(value => {
                row.insertCell().textContent = value ?? "";
            });
        });

        content.replaceChildren(
            deletedButton,
            ...(tasks.length ? [table] : [
                document.createTextNode("No active tasks found.")
            ])
        );

    } catch (error) {
        content.textContent = "Error: " + error.message;
    }
}

document.getElementById("adminDashboard").addEventListener("click", function (event) {
    const button = event.target.closest("[data-page]");
    if (!button) return;

    if (button.dataset.page === "users") loadAllUsers();
    if (button.dataset.page === "audit") loadAllAudits();
    if (button.dataset.page === "tasks") loadAllTasks();
    if(button.dataset.page === "attendence") loadAttendance();
    if (button.dataset.page === "dashboard") {
        document.getElementById("adminOverview").hidden = false;
        document.getElementById("adminDataSection").hidden = true;
        document.getElementById("adminPageTitle").textContent = "Admin Dashboard";
    }
});

async function loadDeletedTasks() {
    const content = document.getElementById("adminDataContent");
    const section = document.getElementById("adminDataSection");

    section.hidden = false;
    document.getElementById("adminOverview").hidden = true;
    document.getElementById("adminSectionTitle").textContent = "Deleted Tasks";
    content.textContent = "Loading deleted tasks...";

    try {
        const tasks = await taskRequest("/admin/tasks/deleted");

        if (!tasks.length) {
            content.textContent = "No deleted tasks found.";
            return;
        }

        const table = document.createElement("table");
        table.className = "users-table";
        table.innerHTML = `
            <thead><tr>
                <th>ID</th><th>Title</th><th>Owner</th><th>Action</th>
            </tr></thead><tbody></tbody>`;

        const tbody = table.querySelector("tbody");

        tasks.forEach(task => {
            const row = tbody.insertRow();

            [task.id, task.title, task.owner_name].forEach(value => {
                row.insertCell().textContent = value ?? "";
            });

            const cell = row.insertCell();
            const btn = document.createElement("button");
            btn.textContent = "Restore";

            btn.onclick = async () => {
                try {
                    await taskRequest(`/admin/tasks/${task.id}/restore`, {
                        method: "POST"
                    });
                    await loadDeletedTasks();
                } catch (error) {
                    alert(error.message);
                }
            };

            cell.appendChild(btn);
        });

        content.replaceChildren(table);
    } catch (error) {
        content.textContent = "Error: " + error.message;
    }
}


async function markAttendance(status) {
    const message = document.getElementById("attendanceMessage");

    try {
        const response = await fetch(`${API_URL}/attendance`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify({ status })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || "Failed to mark attendance");
        }

        message.textContent = result.message;
        await loadAttendance();

    } catch (error) {
        message.textContent = error.message;
    }
}

async function loadAttendance() {
    const container = document.getElementById("attendanceHistory");

    try {
        const response = await fetch(`${API_URL}/attendance/me`, {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        if (!response.ok) {
            throw new Error("Could not load attendance");
        }

        const records = await response.json();
        container.replaceChildren();

        if (records.length === 0) {
            container.textContent = "";
            return;
        }

        records.forEach(record => {
            const item = document.createElement("p");
            item.textContent = `${record.date} — ${record.status}`;
            container.appendChild(item);
        });

    } catch (error) {
        container.textContent = error.message;
    }
}

document.getElementById("presentButton").addEventListener(
    "click", () => markAttendance("Present")
);

document.getElementById("absentButton").addEventListener(
    "click", () => markAttendance("Absent")
);



document.getElementById("dashboard").addEventListener("click", function (event) {
    const button = event.target.closest("[data-page]");
    if (!button) return;

    const page = button.dataset.page;

    document.getElementById("dashboardSection").hidden = true;
    document.getElementById("workspaceSection").hidden = true;
    document.getElementById("attendanceSection").hidden = true;

    if (page === "dashboard") {
        document.getElementById("dashboardSection").hidden = false;
    }

    if (page === "attendance") {
        document.getElementById("attendanceSection").hidden = false;
    }

    if (page === "workspace") {
        document.getElementById("workspaceSection").hidden = false;
        loadTasks();
    }
});
