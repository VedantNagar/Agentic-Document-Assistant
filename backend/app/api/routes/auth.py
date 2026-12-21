import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.database.models.user import User
from app.database.models.workspace import Workspace
from app.database.schemas.user import (
    AccountDelete,
    AvatarUpdate,
    LoginRequest,
    PasswordChange,
    ProfileUpdate,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.auth.hashing import hash_password, verify_password
from app.auth.jwt import create_access_token, password_stamp
from app.auth.dependencies import get_current_user
from app.api.routes.workspaces import purge_workspace_files


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


# Checked when the email has no account, so a wrong email takes as long as a
# wrong password (bcrypt takes ~0.2 s). Without it, a fast "no" would tell
# anyone which emails have accounts here.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def _token_for(user: User) -> str:
    # "pwd" ties the token to the current password: see password_stamp.
    return create_access_token(data={"sub": str(user.id), "pwd": password_stamp(user.hashed_password)})


# Lets the register page show the invite code field only when it's needed.
# Says whether a code is required, never what it is.
@router.get("/config")
def auth_config():
    return {"invite_code_required": bool(settings.REGISTRATION_CODE)}


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register_user(
    user: UserCreate,
    db: Session = Depends(get_db)
):
    # Checked first: otherwise someone without a code could still learn
    # which emails have accounts from the "already exists" answer below.
    # compare_digest takes the same time whether the first or last character
    # is wrong, so response timing can't be used to guess the code.
    if settings.REGISTRATION_CODE and not secrets.compare_digest(
        (user.invite_code or "").encode(), settings.REGISTRATION_CODE.encode()
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A valid invite code is required to create an account."
        )

    # Check if this email is already registered.
    # We do this BEFORE hashing or inserting anything.
    existing_user = db.query(User).filter(User.email == user.email).first()

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists."
        )

    # Convert plain password into a bcrypt hash.
    # The hash is what gets stored.
    hashed_password = hash_password(user.password)

    new_user = User(
        name=user.name,
        email=user.email,
        hashed_password=hashed_password,
    )

    db.add(new_user)
    db.commit()

    # refresh() re-reads the row from PostgreSQL so that
    # auto-generated fields (id, created_at) are populated
    # on the new_user object before we return it.
    db.refresh(new_user)

    return new_user


@router.post(
    "/login",
    response_model=TokenResponse
)
def login_user(
    credentials: LoginRequest,
    db: Session = Depends(get_db)
):
    # Look up user by email
    user = db.query(User).filter(User.email == credentials.email).first()

    # Always run one bcrypt check, so both kinds of wrong answer take as long.
    password_ok = verify_password(credentials.password, user.hashed_password if user else _DUMMY_HASH)

    if not user or not password_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return TokenResponse(access_token=_token_for(user))


@router.get(
    "/me",
    response_model=UserResponse
)
def get_me(current_user: User = Depends(get_current_user)):
    # get_current_user already fetched the user from DB.
    # We just return it — no extra DB call needed.
    return current_user


# ── Account settings ──────────────────────────────────────────────────────────

def _check_password(user: User, password: str | None) -> None:
    # 400, not 401: the frontend treats any 401 as "session expired" and logs
    # the user out, which is the wrong reaction to a mistyped password.
    if not password or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )


@router.patch("/me", response_model=UserResponse)
def update_me(
    changes: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if changes.name is not None:
        name = changes.name.strip()
        if not name:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name cannot be empty.")
        current_user.name = name

    if changes.email is not None and changes.email.lower() != current_user.email.lower():
        # The email is the login. Someone using a laptop left logged in
        # could otherwise change it and lock the owner out, so changing it
        # needs the password.
        _check_password(current_user, changes.current_password)
        taken = db.query(User).filter(User.email == changes.email, User.id != current_user.id).first()
        if taken:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account already uses this email.",
            )
        current_user.email = changes.email

    db.commit()
    db.refresh(current_user)
    return current_user


@router.put("/me/password", response_model=TokenResponse)
def change_password(
    body: PasswordChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _check_password(current_user, body.current_password)
    current_user.hashed_password = hash_password(body.new_password)
    db.commit()
    # Every older token is now refused (other devices are logged out). This
    # device gets a new one, so the person who changed it stays logged in.
    return TokenResponse(access_token=_token_for(current_user))


@router.put("/me/avatar", response_model=UserResponse)
def set_avatar(
    body: AvatarUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.profile_image = body.image
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete("/me/avatar", response_model=UserResponse)
def remove_avatar(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.profile_image = None
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_me(
    body: AccountDelete,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Asking for the password again makes deleting everything a deliberate act.
    _check_password(current_user, body.password)
    # The cascade removes workspaces, documents, chats and messages from
    # Postgres; PDFs and vectors live elsewhere and are removed here.
    workspaces = db.query(Workspace).filter(Workspace.user_id == current_user.id).all()
    for workspace in workspaces:
        purge_workspace_files(workspace)
    db.delete(current_user)
    db.commit()
    return None
