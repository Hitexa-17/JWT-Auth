from fastapi import FastAPI
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.exc import IntegrityError
import jwt
from database import Base, engine, get_db
from models import User, Task,Attendance
from schemas import (
    SignupRequest, LoginRequest, UserResponse,
    TaskCreate, TaskUpdate, TaskResponse
)
from auth import (
hash_password,
    verify_password,
    create_access_token,
    verify_access_token,
    create_refresh_token,
    verify_refresh_token
)
from schemas import RefreshRequest
from datetime import datetime, timezone
from models import AuditLog
import os
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import date
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

app = FastAPI(title="Student Management System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:63342",
        "http://127.0.0.1:63342"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
security = HTTPBearer()

Base.metadata.create_all(bind=engine)
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")

@app.post("/signup", response_model=UserResponse, status_code=201)
def signup(data: SignupRequest, db: Session = Depends(get_db)):
    existing_user = db.query(User).filter(
        User.email == data.email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )

    user = User(
        name=data.name,
        email=data.email,
        hashed_password=hash_password(data.password),
        is_admin=False
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )

    return user


@app.post("/login")
def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(
        User.email == data.email
    ).first()

    if not user or not verify_password(
        data.password, user.hashed_password
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    if data.login_type == "admin" and not user.is_admin:
        raise HTTPException(
            status_code=403,
            detail="Admin access denied"
        )

    if data.login_type == "user" and user.is_admin:
        raise HTTPException(
            status_code=403,
            detail="Please use Admin Login"
        )

    if data.login_type not in ("admin", "user"):
        raise HTTPException(
            status_code=400,
            detail="Invalid login type"
        )

    return {
        "access_token": create_access_token(user.id),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
        "role": "admin" if user.is_admin else "user"
    }


@app.post("/refresh")
def refresh_access_token(data: RefreshRequest):
    try:
        payload = verify_refresh_token(data.refresh_token)
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError, KeyError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired refresh token"
        )

    return {
        "access_token": create_access_token(user_id),
        "token_type": "bearer"
    }

@app.get("/me", response_model=UserResponse)
def get_me(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):

    try:
        payload = verify_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = db.get(User, user_id)

    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    try:
        payload = verify_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    return user


def get_current_admin(
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(
            status_code=403,
            detail="Admin access required"
        )
    return current_user


@app.get("/admin/users")
def get_all_users(
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    users = db.query(User).order_by(User.id.asc()).all()

    return [
        {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": "admin" if user.is_admin else "user"
        }
        for user in users
    ]

@app.post("/tasks", response_model=TaskResponse, status_code=201)
def create_task(data: TaskCreate, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    task = Task(title=data.title, description=data.description,
                owner_id=current_user.id)
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@app.get("/tasks", response_model=list[TaskResponse])
def get_tasks(db: Session = Depends(get_db),
              current_user: User = Depends(get_current_user)):
    return db.query(Task).filter(
        Task.owner_id == current_user.id,
        Task.is_deleted == False
    ).all()


@app.put("/tasks/{task_id}", response_model=TaskResponse)
def update_task(task_id: int, data: TaskUpdate, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.owner_id == current_user.id
    ).first()

    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    task.title = data.title
    task.description = data.description
    db.commit()
    db.refresh(task)
    return task



@app.delete("/tasks/{task_id}")
def delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.owner_id == current_user.id,
        Task.is_deleted == False
    ).first()

    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    task.is_deleted = True
    task.deleted_at = datetime.now(timezone.utc)

    log = AuditLog(
        user_id=current_user.id,
        action="DELETE",
        entity_type="Task",
        entity_id=task.id,
        details=f"Deleted task: {task.title}"
    )

    db.add(log)

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Delete failed")

    return {"message": "Task moved to recycle bin"}


@app.get("/tasks/recycle-bin", response_model=list[TaskResponse])
def get_deleted_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return db.query(Task).filter(
        Task.owner_id == current_user.id,
        Task.is_deleted == True
    ).all()


@app.post("/tasks/{task_id}/restore")
def restore_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    task = db.query(Task).filter(
        Task.id == task_id,
        Task.owner_id == current_user.id,
        Task.is_deleted == True
    ).first()

    if not task:
        raise HTTPException(status_code=404, detail="Deleted task not found")

    task.is_deleted = False
    task.deleted_at = None

    db.add(AuditLog(
        user_id=current_user.id,
        action="RESTORE",
        entity_type="Task",
        entity_id=task.id,
        details=f"Restored task: {task.title}"
    ))

    db.commit()

    return {"message": "Task restored successfully"}



@app.get("/audit-logs")
def get_audit_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")

    logs = db.query(AuditLog).order_by(
        AuditLog.created_at.desc()
    ).limit(100).all()

    return [
        {
            "id": log.id,
            "user_id": log.user_id,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "details": log.details,
            "created_at": log.created_at
        }
        for log in logs
    ]




@app.get("/admin/tasks")
def get_all_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(
            status_code=403,
            detail="Admin access required"
        )

    results = (
        db.query(Task, User)
        .join(User, Task.owner_id == User.id)
        .filter(Task.is_deleted == False)
        .all()
    )

    return [
        {
            "task_id": task.id,
            "title": task.title,
            "description": task.description,
            "owner_id": owner.id,
            "owner_name": owner.name,
            "owner_email": owner.email
        }
        for task, owner in results
    ]



@app.post("/admin/tasks/{task_id}/delete")
def admin_delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")

    task = db.query(Task).filter(Task.id == task_id, Task.is_deleted == False).first()

    if not task:
        raise HTTPException(status_code=404, detail="Active task not found")

    task.is_deleted = True
    task.deleted_at = datetime.now()

    db.add(AuditLog(
        user_id=current_user.id,
        action="DELETE",
        entity_type="Task",
        entity_id=task.id,
        details=f"Admin deleted task: {task.title}"
    ))

    db.commit()
    return {"message": "Task moved to Deleted Tasks"}


@app.get("/admin/tasks/deleted")
def admin_deleted_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")

    results = db.query(Task, User).join(
        User, Task.owner_id == User.id
    ).filter(Task.is_deleted == True).all()

    return [
        {
            "id": task.id,
            "title": task.title,
            "description": task.description,
            "owner_id": user.id,
            "owner_name": user.name,
            "owner_email": user.email,
            "deleted_at": task.deleted_at
        }
        for task, user in results
    ]


@app.post("/admin/tasks/{task_id}/restore")
def admin_restore_task(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")

    task = db.query(Task).filter(
        Task.id == task_id,
        Task.is_deleted == True
    ).first()

    if not task:
        raise HTTPException(status_code=404, detail="Deleted task not found")

    task.is_deleted = False
    task.deleted_at = None

    db.add(AuditLog(
        user_id=current_user.id,
        action="RESTORE",
        entity_type="Task",
        entity_id=task.id,
        details=f"Admin restored task: {task.title}"
    ))

    db.commit()
    return {"message": "Task restored successfully"}


class AttendanceRequest(BaseModel):
    status: str

@app.post("/attendance")
def mark_attendance(
    data: AttendanceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if data.status not in ["Present", "Absent"]:
        raise HTTPException(400, "Invalid attendance status")

    today = date.today()

    record = db.query(Attendance).filter(
        Attendance.user_id == current_user.id,
        Attendance.attendance_date == today
    ).first()

    if record:
        raise HTTPException(
            409, "Attendance already marked for today"
        )

    record = Attendance(
        user_id=current_user.id,
        attendance_date=today,
        status=data.status
    )

    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "message": "Attendance marked successfully",
        "date": str(record.attendance_date),
        "status": record.status
    }


@app.get("/attendance/me")
def my_attendance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    records = db.query(Attendance).filter(
        Attendance.user_id == current_user.id
    ).order_by(Attendance.attendance_date.desc()).all()

    return [
        {
            "date": str(record.attendance_date),
            "status": record.status
        }
        for record in records
    ]

