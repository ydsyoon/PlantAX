from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class TagDefinition:
    name: str
    unit: str
    equipment: str
    description: str
    lo: float
    hi: float
    noise_sigma_override: float | None = None

    @property
    def normal_width(self) -> float:
        return self.hi - self.lo

    @property
    def noise_sigma(self) -> float:
        if self.noise_sigma_override is not None:
            return self.noise_sigma_override
        return NOISE_FRACTION_OF_NORMAL_WIDTH * self.normal_width

    @property
    def uom(self) -> str:
        return self.unit

    @property
    def is_gas_detector(self) -> bool:
        return self.name.startswith(GAS_DETECTOR_PREFIX)

    def to_rest(self) -> dict:
        return {
            "name": self.name,
            "unit": self.unit,
            "equipment": self.equipment,
            "description": self.description,
            "lo": self.lo,
            "hi": self.hi,
        }


NOISE_FRACTION_OF_NORMAL_WIDTH = 0.02
VIBRATION_NOISE_SIGMA = 0.05
GAS_DETECTOR_PREFIX = "GD-"
GAS_DETECTOR_IDS = ("GD-101", "GD-102")
GAS_TYPES = ("H2S", "LEL", "O2")

PROCESS_TAGS: tuple[TagDefinition, ...] = (
    TagDefinition("C-101.FEED_FLOW", "t/h", "C-101", "원유 투입량", 440.0, 460.0),
    TagDefinition("C-101.TOP_TEMP", "°C", "C-101", "상압탑 탑정 온도", 118.0, 124.0),
    TagDefinition("C-101.TOP_PRESS", "kg/cm²g", "C-101", "탑정 압력", 1.1, 1.3),
    TagDefinition("C-101.REFLUX_FLOW", "t/h", "C-101", "환류량", 95.0, 110.0),
    TagDefinition("C-101.REFLUX_RATIO", "-", "C-101", "환류비(환류/나프타)", 1.3, 1.7),
    TagDefinition("C-101.TRAY10_TEMP", "°C", "C-101", "10단 온도", 175.0, 185.0),
    TagDefinition("C-101.TRAY20_TEMP", "°C", "C-101", "20단 온도", 245.0, 255.0),
    TagDefinition("C-101.BOTTOM_TEMP", "°C", "C-101", "탑저 온도", 340.0, 350.0),
    TagDefinition("C-101.NAPHTHA_DRAW_TEMP", "°C", "C-101", "나프타 인출 온도", 145.0, 155.0),
    TagDefinition("C-101.LPG_FLOW", "t/h", "C-101", "LPG 생산량", 10.5, 12.0),
    TagDefinition("C-101.NAPHTHA_FLOW", "t/h", "C-101", "나프타", 64.0, 71.0),
    TagDefinition("C-101.KERO_FLOW", "t/h", "C-101", "등유", 51.0, 57.0),
    TagDefinition("C-101.DIESEL_FLOW", "t/h", "C-101", "경유", 107.0, 118.0),
    TagDefinition("C-101.RESID_FLOW", "t/h", "C-101", "잔사유", 193.0, 214.0),
    TagDefinition("H-101.OUTLET_TEMP", "°C", "H-101", "가열로 출구 온도", 355.0, 365.0),
    TagDefinition("H-101.FUEL_FLOW", "t/h", "H-101", "연료 사용량", 9.0, 10.5),
    TagDefinition("H-101.O2", "%", "H-101", "배가스 O2", 1.5, 5.0),
    TagDefinition("H-101.FLUE_TEMP", "°C", "H-101", "배가스 온도", 170.0, 200.0),
    TagDefinition("H-101.CO", "ppm", "H-101", "배가스 CO", 0.0, 100.0),
    TagDefinition("H-101.EFFICIENCY", "%", "H-101", "열효율", 85.0, 92.0),
    TagDefinition("P-101.FLOW", "t/h", "P-101", "원유 이송량(=FEED_FLOW)", 440.0, 460.0),
    TagDefinition("P-101.DISCH_PRESS", "kg/cm²g", "P-101", "토출 압력", 14.0, 16.0),
    TagDefinition(
        "P-101.VIB", "mm/s", "P-101", "베어링 진동 RMS", 1.8, 2.3, noise_sigma_override=VIBRATION_NOISE_SIGMA
    ),
    TagDefinition("P-101.BRG_TEMP", "°C", "P-101", "베어링 온도", 63.0, 68.0),
    TagDefinition("P-101.CURRENT", "A", "P-101", "모터 전류", 118.0, 123.0),
)

GAS_DESCRIPTIONS = {
    "H2S": ("ppm", "가스감지기 H2S (Modbus 전용)", 0.0, 1.0),
    "LEL": ("%LEL", "가연성가스", 0.0, 1.0),
    "O2": ("%", "산소", 20.7, 21.0),
}

GAS_TAGS: tuple[TagDefinition, ...] = tuple(
    TagDefinition(
        f"{detector_id}.{gas}",
        GAS_DESCRIPTIONS[gas][0],
        detector_id,
        GAS_DESCRIPTIONS[gas][1],
        GAS_DESCRIPTIONS[gas][2],
        GAS_DESCRIPTIONS[gas][3],
    )
    for detector_id in GAS_DETECTOR_IDS
    for gas in GAS_TYPES
)

ALL_TAGS: tuple[TagDefinition, ...] = PROCESS_TAGS + GAS_TAGS
TAGS_BY_NAME: dict[str, TagDefinition] = {tag.name: tag for tag in ALL_TAGS}

MODBUS_HOLDING_REGISTER_TAGS: tuple[str, ...] = (
    "GD-101.H2S",
    "GD-101.LEL",
    "GD-101.O2",
    "GD-102.H2S",
    "GD-102.LEL",
    "GD-102.O2",
)


def gas_tag_name(detector_id: str, gas: str) -> str:
    return f"{detector_id}.{gas}"
