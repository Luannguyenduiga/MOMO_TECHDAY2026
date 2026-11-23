"""POST /v1/rag/search: tìm thủ đoạn lừa đảo giống nhất trong kho."""

from fastapi import APIRouter, Request

from app.schemas import RagSearchRequest, RagSearchResponse

router = APIRouter(prefix="/v1/rag", tags=["rag"])


@router.post("/search", response_model=RagSearchResponse)
async def rag_search(body: RagSearchRequest, request: Request) -> RagSearchResponse:
    state = request.app.state
    matches = await state.rag.search(body.query, body.topK, state.llm)
    return RagSearchResponse(matches=matches)
