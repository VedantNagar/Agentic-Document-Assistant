import base64
import binascii
import re
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    # Enforced here, not only in the browser: anyone can call the API directly.
    password: str = Field(min_length=8, max_length=128)
    # Checked against REGISTRATION_CODE; never stored.
    invite_code: str | None = Field(default=None, max_length=200)
    # No profile_image here: a photo is set later through PUT /auth/me/avatar,
    # which checks that it really is a small image. Accepting any string at
    # sign-up would bypass that check.


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    profile_image: str | None = None
    created_at: datetime | None = None

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdate(BaseModel):
    # Each field is optional: send only what changes.
    name: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None
    # Required only when the email changes (see the route for why).
    current_password: str | None = Field(default=None, max_length=128)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AccountDelete(BaseModel):
    password: str = Field(max_length=128)


# The browser shrinks a photo to 256x256 before sending it (~20-60 KB), so
# 300 000 characters of base64 (~220 KB) is plenty; the cap stops anyone
# storing megabytes in the users table through the API.
MAX_AVATAR_CHARS = 300_000
_DATA_URL = re.compile(r"^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$")
# The first bytes of each format. Checking them means the stored value is
# really an image of the declared type, not arbitrary data with an image label.
_MAGIC = {
    "jpeg": lambda b: b.startswith(b"\xff\xd8\xff"),
    "png": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
    "webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
}


class AvatarUpdate(BaseModel):
    # Stored as a data: URL in users.profile_image, so the page can show it
    # with a plain <img> and no extra authenticated file endpoint.
    image: str = Field(max_length=MAX_AVATAR_CHARS)

    @field_validator("image")
    @classmethod
    def must_be_image(cls, value: str) -> str:
        match = _DATA_URL.match(value)
        if not match:
            raise ValueError("Photo must be a JPEG, PNG or WebP image.")
        kind, payload = match.groups()
        try:
            data = base64.b64decode(payload, validate=True)
        except binascii.Error:
            raise ValueError("Photo data is damaged.")
        if not _MAGIC[kind](data):
            raise ValueError("Photo must be a JPEG, PNG or WebP image.")
        return value
