from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file="../.env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "local"
    cloud_mode: str = "self_hosted"  # "self_hosted" (Laptop 3 cloud) or "aws"
    app_name: str = "Mumbai Cloud Waste Management"
    timezone: str = "Asia/Kolkata"
    aws_region: str = "ap-south-1"
    cors_origins: str = "http://localhost:5173,http://localhost:3000"
    public_base_url: str = "http://localhost:8000"
    local_uploads_dir: str = "./uploads"

    shift_start_hour: int = 6
    shift_end_hour: int = 12
    depot_lat: float = 19.0178
    depot_lng: float = 72.8478

    database_url: str = "postgresql+asyncpg://postgres:@localhost:5432/waste_cloud"
    database_sync_url: str = "postgresql+psycopg://postgres:@localhost:5432/waste_cloud"
    test_database_url: str = "postgresql+asyncpg://postgres:@localhost:5432/waste_cloud_test"

    auth_mode: str = "local_dev"  # "local_dev" or "cognito"
    cognito_user_pool_id: str = ""
    cognito_app_client_id: str = ""
    local_jwt_secret: str = "dev-only-secret-change-in-prod"
    super_admin_email: str = "superadmin@mumbaiwaste.in"

    sqs_queue_url: str = ""
    sqs_endpoint_url: str = ""
    s3_bucket_name: str = "waste-cloud-mumbai-dev"
    s3_endpoint_url: str = ""
    dynamodb_positions_table: str = "vehicle_positions"
    dynamodb_ws_table: str = "ws_connections"
    dynamodb_matrix_table: str = "matrix_cache"
    ws_callback_endpoint: str = ""

    google_maps_server_key: str = ""

    # Gmail / SMTP Email Notifications
    email_enabled: bool = True
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = ""

    whatsapp_provider: str = "mock"  # "mock", "meta", or "twilio"
    whatsapp_access_token: str = ""
    whatsapp_phone_number_id: str = ""
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_whatsapp_from: str = "whatsapp:+14155238886"
    twilio_content_sid: str = ""

    @property
    def async_database_url(self) -> str:
        """Normalize postgres:// or postgresql:// URLs for asyncpg (Neon/Supabase/RDS)."""
        url = self.database_url
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+asyncpg://", 1)
        if url.startswith("postgresql://"):
            return url.replace("postgresql://", "postgresql+asyncpg://", 1)
        return url

    @property
    def sync_database_url(self) -> str:
        """Normalize postgres:// or postgresql:// URLs for psycopg (Alembic/seed)."""
        url = self.database_sync_url
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://"):
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
