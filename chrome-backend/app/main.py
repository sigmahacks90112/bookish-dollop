from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel
from playwright.async_api import async_playwright, Browser, Page
from dotenv import load_dotenv
import asyncio
import base64
import json
import os

load_dotenv()

app = FastAPI()

# Disable CORS. Do not remove this for full-stack development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins
    allow_credentials=True,
    allow_methods=["*"],  # Allows all methods
    allow_headers=["*"],  # Allows all headers
)

BROWSERLESS_TOKEN = os.getenv("BROWSERLESS_TOKEN", "")
BROWSERLESS_WS = f"wss://production-sfo.browserless.io?token={BROWSERLESS_TOKEN}"

PROXIES = ["45.90.28.250", "45.90.30.250"]

# Global browser state
browser_state: dict = {
    "playwright": None,
    "browser": None,
    "page": None,
    "proxy": PROXIES[0],
}


async def get_or_create_page() -> Page:
    if browser_state["page"] is not None:
        try:
            await browser_state["page"].title()
            return browser_state["page"]
        except Exception:
            browser_state["page"] = None
            browser_state["browser"] = None

    if browser_state["playwright"] is None:
        browser_state["playwright"] = await async_playwright().start()

    pw = browser_state["playwright"]
    proxy_ip = browser_state["proxy"]

    try:
        browser_state["browser"] = await pw.chromium.connect_over_cdp(
            BROWSERLESS_WS + f"&--proxy-server=http://{proxy_ip}"
        )
    except Exception:
        browser_state["browser"] = await pw.chromium.connect_over_cdp(BROWSERLESS_WS)

    context = browser_state["browser"].contexts[0] if browser_state["browser"].contexts else await browser_state["browser"].new_context()
    page = context.pages[0] if context.pages else await context.new_page()
    await page.set_viewport_size({"width": 1280, "height": 720})
    browser_state["page"] = page
    return page


async def close_browser():
    if browser_state["browser"]:
        try:
            await browser_state["browser"].close()
        except Exception:
            pass
    browser_state["browser"] = None
    browser_state["page"] = None


@app.get("/healthz")
async def healthz():
    return {"status": "ok"}


class NavigateRequest(BaseModel):
    url: str

class ClickRequest(BaseModel):
    x: int
    y: int

class TypeRequest(BaseModel):
    text: str

class ScrollRequest(BaseModel):
    x: int
    y: int
    delta_x: int = 0
    delta_y: int = 0

class KeyRequest(BaseModel):
    key: str

class ProxyRequest(BaseModel):
    proxy: str


@app.post("/api/navigate")
async def navigate(req: NavigateRequest):
    page = await get_or_create_page()
    try:
        await page.goto(req.url, wait_until="domcontentloaded", timeout=15000)
    except Exception as e:
        return {"error": str(e)}
    return {"ok": True, "url": page.url}


@app.post("/api/click")
async def click(req: ClickRequest):
    page = await get_or_create_page()
    await page.mouse.click(req.x, req.y)
    await asyncio.sleep(0.3)
    return {"ok": True, "url": page.url}


@app.post("/api/type")
async def type_text(req: TypeRequest):
    page = await get_or_create_page()
    await page.keyboard.type(req.text)
    return {"ok": True}


@app.post("/api/key")
async def press_key(req: KeyRequest):
    page = await get_or_create_page()
    await page.keyboard.press(req.key)
    await asyncio.sleep(0.3)
    return {"ok": True, "url": page.url}


@app.post("/api/scroll")
async def scroll(req: ScrollRequest):
    page = await get_or_create_page()
    await page.mouse.wheel(req.delta_x, req.delta_y)
    await asyncio.sleep(0.2)
    return {"ok": True}


@app.get("/api/screenshot")
async def screenshot():
    page = await get_or_create_page()
    data = await page.screenshot(type="jpeg", quality=70)
    return Response(content=data, media_type="image/jpeg")


@app.get("/api/url")
async def get_url():
    page = await get_or_create_page()
    return {"url": page.url, "title": await page.title()}


@app.post("/api/back")
async def go_back():
    page = await get_or_create_page()
    await page.go_back(wait_until="domcontentloaded", timeout=10000)
    return {"ok": True, "url": page.url}


@app.post("/api/forward")
async def go_forward():
    page = await get_or_create_page()
    await page.go_forward(wait_until="domcontentloaded", timeout=10000)
    return {"ok": True, "url": page.url}


@app.post("/api/refresh")
async def refresh():
    page = await get_or_create_page()
    await page.reload(wait_until="domcontentloaded", timeout=10000)
    return {"ok": True, "url": page.url}


@app.get("/api/proxy")
async def get_proxy():
    return {"proxy": browser_state["proxy"], "proxies": PROXIES}


@app.post("/api/proxy")
async def set_proxy(req: ProxyRequest):
    if req.proxy not in PROXIES:
        return {"error": "Invalid proxy"}
    browser_state["proxy"] = req.proxy
    await close_browser()
    page = await get_or_create_page()
    return {"ok": True, "proxy": req.proxy}
