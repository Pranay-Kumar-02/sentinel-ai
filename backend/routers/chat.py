"""POST /chat: the Copilot's AI answers. The instructions stay on the server, so
this cannot be used as a free general-purpose AI by sending other instructions."""
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from core import llm

router = APIRouter(tags=["Copilot"])


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(min_length=1, max_length=4000)]


class ChatRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    history: list[Turn] = Field(default_factory=list, max_length=8)
    context: Annotated[str, StringConstraints(max_length=3000)] = ""


@router.post("/chat")
async def chat(request: ChatRequest):
    try:
        return await llm.chat(request.message, [t.model_dump() for t in request.history], request.context.strip())
    except llm.LLMError as exc:
        raise HTTPException(503, f"The AI model gave no answer: {exc}.") from None
