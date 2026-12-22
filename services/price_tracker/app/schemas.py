from datetime import datetime

from pydantic import BaseModel, ConfigDict, HttpUrl


class ItemCreate(BaseModel):
    title: str
    url: HttpUrl
    target_price:float

class ItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id:int
    title:str
    url:str
    target_price:float
    current_price:float| None = None
    last_checked_at:datetime | None = None
