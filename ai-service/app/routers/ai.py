"""Các endpoint gọi LLM/VLM: explain-risk, classify, extract, summarize-month, chat.

Model lỗi hoặc sai định dạng hai lần → LLMError → main.py trả 502 để backend dùng dự phòng.
"""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.schemas import (
    ChatRequest,
    ChatResponse,
    ClassifyRequest,
    ClassifyResponse,
    ExplainRiskRequest,
    ExplainRiskResponse,
    ExtractRequest,
    ExtractResponse,
    SummarizeMonthRequest,
    SummarizeMonthResponse,
)
from app.services import chat as chat_svc
from app.services import classify as classify_svc
from app.services import explain_risk as explain_svc
from app.services import extract as extract_svc
from app.services import summarize_month as summary_svc
from app.vision import BadImage

router = APIRouter(prefix="/v1", tags=["ai"])


@router.post("/explain-risk", response_model=ExplainRiskResponse, response_model_exclude_none=True)
async def explain_risk(body: ExplainRiskRequest, request: Request) -> ExplainRiskResponse:
    s = request.app.state
    return await explain_svc.explain_risk(body, llm=s.llm, rag=s.rag, settings=s.settings)


@router.post("/classify", response_model=ClassifyResponse)
async def classify(body: ClassifyRequest, request: Request) -> ClassifyResponse:
    return await classify_svc.classify(body, llm=request.app.state.llm)


@router.post("/extract", response_model=ExtractResponse)
async def extract(body: ExtractRequest, request: Request):
    try:
        return await extract_svc.extract(body, llm=request.app.state.llm)
    except BadImage:
        return JSONResponse(
            status_code=400,
            content={"error": {"code": "VALIDATION_ERROR", "message": "imageBase64 is not a valid image"}},
        )


@router.post("/summarize-month", response_model=SummarizeMonthResponse)
async def summarize_month(body: SummarizeMonthRequest, request: Request) -> SummarizeMonthResponse:
    return await summary_svc.summarize_month(body, llm=request.app.state.llm)


@router.post("/chat", response_model=ChatResponse)
async def chat(body: ChatRequest, request: Request) -> ChatResponse:
    s = request.app.state
    return await chat_svc.chat(body, llm=s.llm, rag=s.rag, settings=s.settings)
