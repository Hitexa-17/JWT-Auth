# CampusCare --- Student Management System

A simple web application for managing student tasks and attendance, with
separate user and admin dashboards.

## Features

-   User signup and login with JWT authentication
-   Task creation and management
-   Attendance marking and history
-   Admin views for users, tasks, and audit logs
-   Soft-delete and task recovery

## Tech Stack

**Frontend:** HTML, CSS, JavaScript\
**Backend:** Python, FastAPI\
**Database:** MySQL, SQLAlchemy

## Run Locally

1.  Clone this repository and open the project folder.

2.  Create a MySQL database and update the connection settings in
    `backend/database.py`.

3.  Install backend dependencies:

    ``` bash
    pip install fastapi uvicorn sqlalchemy pymysql python-jose passlib
    ```

    Install any additional packages required by the project.

4.  Start the backend:

    ``` bash
    cd backend
    uvicorn main:app --reload
    ```

5.  Open `frontend/index.html` using your IDE's local server. Ensure its
    origin is allowed in the backend CORS settings.

API documentation: `http://127.0.0.1:8000/docs`

## Note

Use your own local database credentials and never commit passwords or
secret keys.

## License
MIT license
