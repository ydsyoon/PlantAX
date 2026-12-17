import json
import logging
import re
from collections.abc import AsyncIterator
from typing import Protocol

import httpx

from .settings import Settings

log = logging.getLogger(__name__)

THINK_BLOCK_PATTERN = re.compile(r"<think>.*?</think>", re.DOTALL)


class LlmUnavailable(RuntimeError):
    pass


class ChatModel(Protocol):
    provider: str
    model: str

    async def complete(self, messages: list[dict], json_mode: bool = False) -> str: ...

    def stream(self, messages: list[dict]) -> AsyncIterator[str]: ...


def strip_thinking(text: str) -> str:
    return THINK_BLOCK_PATTERN.sub("", text).strip()


class ThinkFilter:
    def __init__(self) -> None:
        self._inside = False
        self._buffer = ""

    def feed(self, piece: str) -> str:
        self._buffer += piece
        output = []
        while self._buffer:
            if self._inside:
                end = self._buffer.find("</think>")
                if end < 0:
                    self._buffer = self._buffer[-len("</think>") :]
                    return "".join(output)
                self._buffer = self._buffer[end + len("</think>") :]
                self._inside = False
                continue
            start = self._buffer.find("<think>")
            if start < 0:
                safe = len(self._buffer)
                for size in range(1, len("<think>")):
                    if self._buffer.endswith("<think>"[:size]):
                        safe = len(self._buffer) - size
                output.append(self._buffer[:safe])
                self._buffer = self._buffer[safe:]
                return "".join(output)
            output.append(self._buffer[:start])
            self._buffer = self._buffer[start + len("<think>") :]
            self._inside = True
        return "".join(output)


class DisabledChatModel:
    provider = "none"
    model = "extractive"

    async def complete(self, messages: list[dict], json_mode: bool = False) -> str:
        raise LlmUnavailable("LLM_PROVIDER=none")

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        raise LlmUnavailable("LLM_PROVIDER=none")
        yield ""


class OllamaChatModel:
    provider = "ollama"

    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_s: float = 120.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout_s = timeout_s
        self.transport = transport
        self._send_think_flag = True

    def _payload(self, messages: list[dict], stream: bool, json_mode: bool) -> dict:
        payload: dict = {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "options": {"temperature": 0.1, "num_ctx": 8192},
        }
        if self._send_think_flag:
            payload["think"] = False
        if json_mode:
            payload["format"] = "json"
        return payload

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout_s, transport=self.transport)

    async def complete(self, messages: list[dict], json_mode: bool = False) -> str:
        try:
            async with self._client() as client:
                response = await client.post(f"{self.base_url}/api/chat", json=self._payload(messages, False, json_mode))
                if response.status_code == 400 and self._send_think_flag:
                    self._send_think_flag = False
                    response = await client.post(
                        f"{self.base_url}/api/chat", json=self._payload(messages, False, json_mode)
                    )
                response.raise_for_status()
                content = response.json().get("message", {}).get("content", "")
        except httpx.HTTPError as error:
            raise LlmUnavailable(f"ollama chat failed: {error}") from error
        content = strip_thinking(content)
        if not content:
            raise LlmUnavailable("ollama returned an empty answer")
        return content

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        think_filter = ThinkFilter()
        try:
            async with self._client() as client:
                async with client.stream(
                    "POST", f"{self.base_url}/api/chat", json=self._payload(messages, True, False)
                ) as response:
                    if response.status_code >= 400:
                        await response.aread()
                        raise LlmUnavailable(f"ollama chat failed with HTTP {response.status_code}")
                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        message = json.loads(line)
                        if message.get("error"):
                            raise LlmUnavailable(str(message["error"]))
                        piece = think_filter.feed(message.get("message", {}).get("content", ""))
                        if piece:
                            yield piece
                        if message.get("done"):
                            break
        except httpx.HTTPError as error:
            raise LlmUnavailable(f"ollama stream failed: {error}") from error


class GitHubModelsChatModel:
    provider = "github"

    def __init__(
        self,
        url: str,
        token: str,
        model: str,
        timeout_s: float = 120.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.url = url
        self.token = token
        self.model = model
        self.timeout_s = timeout_s
        self.transport = transport

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    def _payload(self, messages: list[dict], stream: bool, json_mode: bool) -> dict:
        payload: dict = {"model": self.model, "messages": messages, "temperature": 0.1, "stream": stream}
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        return payload

    async def complete(self, messages: list[dict], json_mode: bool = False) -> str:
        if not self.token:
            raise LlmUnavailable("GITHUB_TOKEN is not set")
        try:
            async with httpx.AsyncClient(timeout=self.timeout_s, transport=self.transport) as client:
                response = await client.post(
                    self.url, headers=self._headers(), json=self._payload(messages, False, json_mode)
                )
                response.raise_for_status()
                choices = response.json().get("choices") or []
        except httpx.HTTPError as error:
            raise LlmUnavailable(f"github models call failed: {error}") from error
        content = strip_thinking((choices[0].get("message", {}).get("content") or "") if choices else "")
        if not content:
            raise LlmUnavailable("github models returned an empty answer")
        return content

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        if not self.token:
            raise LlmUnavailable("GITHUB_TOKEN is not set")
        try:
            async with httpx.AsyncClient(timeout=self.timeout_s, transport=self.transport) as client:
                async with client.stream(
                    "POST", self.url, headers=self._headers(), json=self._payload(messages, True, False)
                ) as response:
                    if response.status_code >= 400:
                        await response.aread()
                        raise LlmUnavailable(f"github models failed with HTTP {response.status_code}")
                    async for line in response.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[len("data:") :].strip()
                        if data == "[DONE]":
                            break
                        event = json.loads(data)
                        for choice in event.get("choices") or []:
                            piece = (choice.get("delta") or {}).get("content")
                            if piece:
                                yield piece
        except httpx.HTTPError as error:
            raise LlmUnavailable(f"github models stream failed: {error}") from error


def build_chat_model(settings: Settings) -> ChatModel:
    if settings.llm_provider == "ollama":
        return OllamaChatModel(settings.ollama_base_url, settings.llm_model, settings.llm_timeout_s)
    if settings.llm_provider == "github":
        return GitHubModelsChatModel(
            settings.github_models_url, settings.github_token, settings.github_models_model, settings.llm_timeout_s
        )
    return DisabledChatModel()
