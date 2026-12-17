from dataclasses import dataclass, field


@dataclass
class SimulationError(Exception):
    code: str
    message: str
    status_code: int = 400
    details: dict = field(default_factory=dict)

    def to_body(self) -> dict:
        return {"code": self.code, "message": self.message, "details": self.details}
