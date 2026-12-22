from datetime import datetime

from pydantic import BaseModel, ConfigDict, HttpUrl


class LinkCreate(BaseModel):
    original_url: HttpUrl

class LinkRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id:int
    short_code:str
    original_url:str
    clicks_count:int
    created_at:datetime

class DailyStats(BaseModel):
    date:str
    clicks:int