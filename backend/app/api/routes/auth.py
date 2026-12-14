import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.database.models.user import User
from app.database.schemas.user import UserCreate, UserResponse, LoginRequest, TokenResponse
from app.auth.hashing import hash_password, verify_password
from app.auth.jwt import create_access_token
from app.auth.dependencies import get_current_user


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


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
        profile_image=user.profile_image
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

    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Encode the user's id as the JWT subject claim.
    token = create_access_token(data={"sub": str(user.id)})

    return TokenResponse(access_token=token)


@router.get(
    "/me",
    response_model=UserResponse
)
def get_me(current_user: User = Depends(get_current_user)):
    # get_current_user already fetched the user from DB.
    # We just return it — no extra DB call needed.
    return current_user