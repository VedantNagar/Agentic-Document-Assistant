from pydantic import BaseModel, EmailStr, Field


class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    # Enforced here, not only in the browser: anyone can call the API directly.
    password: str = Field(min_length=8, max_length=128)
    # Checked against REGISTRATION_CODE; never stored.
    invite_code: str | None = Field(default=None, max_length=200)
    profile_image: str | None = None


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    profile_image: str | None = None

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str