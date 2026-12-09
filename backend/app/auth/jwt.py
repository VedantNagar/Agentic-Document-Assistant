from datetime import datetime, timedelta, timezone

from jose import jwt
from app.config import settings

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