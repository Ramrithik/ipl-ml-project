"""WebSocket connection manager for live match updates."""
from collections import defaultdict
from fastapi import WebSocket


class LiveMatchManager:
    def __init__(self):
        self.connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, match_id: str, websocket: WebSocket):
        await websocket.accept()
        self.connections[match_id].add(websocket)

    def disconnect(self, match_id: str, websocket: WebSocket):
        self.connections[match_id].discard(websocket)

    async def broadcast(self, match_id: str, payload: dict):
        dead = []
        for ws in list(self.connections[match_id]):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.connections[match_id].discard(ws)


ws_manager = LiveMatchManager()
