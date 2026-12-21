import hashlib
from datetime import datetime, timedelta, timezone

from jose import jwt
from app.config import settings


def password_stamp(hashed_password: str) -> str:
    """
    A short fingerprint of the user's current password hash, put in every token.

    WHY: a token stays valid for hours. Without this, changing the password
    would not log out a stolen token or a laptop left logged in. bcrypt makes
    a new hash (new salt) on every change, so the stamp changes too and every
    older token stops matching. Hashing the hash again means the token, which
    anyone holding it can read, carries no part of the real hash.
    """
    return hashlib.sha256(hashed_password.encode()).hexdigest()[:16]

def create_access_token(
    data: dict,
    expires_delta: timedelta | None = None
):
    """
    Creates a JWT token.
    """


    # Copy data so original dictionary
    # is not modified
    to_encode = data.copy()

    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(
            minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
        )
    to_encode.update(
        {
            "exp": expire
        }
    )
    # Create signed JWT token
    encoded_jwt = jwt.encode(
    to_encode,
    settings.SECRET_KEY,
    algorithm=settings.ALGORITHM
   )
    return encoded_jwt