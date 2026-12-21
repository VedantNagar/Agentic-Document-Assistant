from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.auth.jwt import password_stamp
from app.config import settings
from app.database.connection import get_db
from app.database.models.user import User

# HTTPBearer makes Swagger show a plain "Value" field where you paste
# the token. Swagger automatically adds the "Bearer " prefix when sending
# the Authorization header — you just paste the raw token.
http_bearer = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(http_bearer),
    db: Session = Depends(get_db)
) -> User:

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        # credentials.credentials is the raw token (without "Bearer " prefix)
        payload = jwt.decode(
            credentials.credentials,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )

        user_id: str = payload.get("sub")

        if user_id is None:
            raise credentials_exception

    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == int(user_id)).first()

    if user is None:
        raise credentials_exception

    # A token made before the last password change carries an old stamp (or
    # none), so changing the password logs out every other device.
    if payload.get("pwd") != password_stamp(user.hashed_password):
        raise credentials_exception

    return user
