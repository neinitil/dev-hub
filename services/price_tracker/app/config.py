from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    POSTGRES_USER: str = "shop"
    POSTGRES_PASSWORD: str = "shop"
    POSTGRES_HOST: str = "postgres"
    POSTGRES_PORT: int = 5432
    TRACKER_DB_NAME: str = "tracker_db"
    REDIS_URL: str = "redis://redis:6379/0"

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.TRACKER_DB_NAME}"
        )

settings = Settings()