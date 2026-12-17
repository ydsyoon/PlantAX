from dataclasses import dataclass


@dataclass(frozen=True)
class TagSpec:
    name: str
    unit: str
    equipment: str
    description: str
    lo: float
    hi: float

    @property
    def center(self) -> float:
        return (self.lo + self.hi) / 2.0

    @property
    def half_width(self) -> float:
        return (self.hi - self.lo) / 2.0

    @property
    def noise_sigma(self) -> float:
        return NOISE_SIGMA_OVERRIDES.get(self.name, 0.02 * (self.hi - self.lo))


NOISE_SIGMA_OVERRIDES: dict[str, float] = {"P-101.VIB": 0.05}

_TAG_ROWS: tuple[tuple[str, str, str, str, float, float], ...] = (
    ("C-101.FEED_FLOW", "t/h", "C-101", "원유 투입량", 440.0, 460.0),
    ("C-101.TOP_TEMP", "°C", "C-101", "상압탑 탑정 온도", 118.0, 124.0),
    ("C-101.TOP_PRESS", "kg/cm²g", "C-101", "탑정 압력", 1.1, 1.3),
    ("C-101.REFLUX_FLOW", "t/h", "C-101", "환류량", 95.0, 110.0),
    ("C-101.REFLUX_RATIO", "-", "C-101", "환류비(환류/나프타)", 1.3, 1.7),
    ("C-101.TRAY10_TEMP", "°C", "C-101", "10단 온도", 175.0, 185.0),
    ("C-101.TRAY20_TEMP", "°C", "C-101", "20단 온도", 245.0, 255.0),
    ("C-101.BOTTOM_TEMP", "°C", "C-101", "탑저 온도", 340.0, 350.0),
    ("C-101.NAPHTHA_DRAW_TEMP", "°C", "C-101", "나프타 인출 온도", 145.0, 155.0),
    ("C-101.LPG_FLOW", "t/h", "C-101", "LPG 생산량", 10.5, 12.0),
    ("C-101.NAPHTHA_FLOW", "t/h", "C-101", "나프타", 64.0, 71.0),
    ("C-101.KERO_FLOW", "t/h", "C-101", "등유", 51.0, 57.0),
    ("C-101.DIESEL_FLOW", "t/h", "C-101", "경유", 107.0, 118.0),
    ("C-101.RESID_FLOW", "t/h", "C-101", "잔사유", 195.0, 212.0),
    ("H-101.OUTLET_TEMP", "°C", "H-101", "가열로 출구 온도", 355.0, 365.0),
    ("H-101.FUEL_FLOW", "t/h", "H-101", "연료 사용량", 9.0, 10.5),
    ("H-101.O2", "%", "H-101", "배가스 O2", 1.5, 5.0),
    ("H-101.FLUE_TEMP", "°C", "H-101", "배가스 온도", 170.0, 200.0),
    ("H-101.CO", "ppm", "H-101", "배가스 CO", 0.0, 100.0),
    ("H-101.EFFICIENCY", "%", "H-101", "열효율", 85.0, 92.0),
    ("P-101.FLOW", "t/h", "P-101", "원유 이송량", 440.0, 460.0),
    ("P-101.DISCH_PRESS", "kg/cm²g", "P-101", "토출 압력", 14.0, 16.0),
    ("P-101.VIB", "mm/s", "P-101", "베어링 진동 RMS", 1.8, 2.3),
    ("P-101.BRG_TEMP", "°C", "P-101", "베어링 온도", 63.0, 68.0),
    ("P-101.CURRENT", "A", "P-101", "모터 전류", 118.0, 123.0),
)

TAG_SPECS: dict[str, TagSpec] = {row[0]: TagSpec(*row) for row in _TAG_ROWS}

PUMP_TAGS: tuple[str, ...] = ("P-101.VIB", "P-101.BRG_TEMP", "P-101.CURRENT", "P-101.FLOW")

SOFTSENSOR_FEATURE_TAGS: tuple[str, ...] = (
    "C-101.FEED_FLOW",
    "C-101.TOP_TEMP",
    "C-101.TOP_PRESS",
    "C-101.REFLUX_FLOW",
    "C-101.REFLUX_RATIO",
    "C-101.TRAY10_TEMP",
    "C-101.TRAY20_TEMP",
    "C-101.BOTTOM_TEMP",
    "C-101.NAPHTHA_DRAW_TEMP",
    "C-101.NAPHTHA_FLOW",
    "H-101.OUTLET_TEMP",
)

HEATER_TAGS: tuple[str, ...] = (
    "H-101.O2",
    "H-101.FLUE_TEMP",
    "H-101.CO",
    "H-101.EFFICIENCY",
    "H-101.FUEL_FLOW",
    "C-101.FEED_FLOW",
)
