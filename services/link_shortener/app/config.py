from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    POSTGRES_USER: str = "shop"
    POSTGRES_PASSWORD: str = "shop"
    POSTGRES_HOST: str = "postgres"
    POSTGRES_PORT: int = 5432
    SHORTENER_DB_NAME: str = "shortener_db"
    REDIS_URL: str = "redis://redis:6379/1"

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.SHORTENER_DB_NAME}"
        )

settings = Settings()