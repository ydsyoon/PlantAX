package com.plantax.historian.meta;

import com.plantax.historian.store.TagMeta;
import java.util.List;

public final class StaticTagCatalog {

    public static final List<TagMeta> TAGS = List.of(
            tag("C-101.FEED_FLOW", "t/h", "원유 투입량", 440, 460),
            tag("C-101.TOP_TEMP", "°C", "상압탑 탑정 온도", 118, 124),
            tag("C-101.TOP_PRESS", "kg/cm²g", "탑정 압력", 1.1, 1.3),
            tag("C-101.REFLUX_FLOW", "t/h", "환류량", 95, 110),
            tag("C-101.REFLUX_RATIO", "-", "환류비(환류/나프타)", 1.3, 1.7),
            tag("C-101.TRAY10_TEMP", "°C", "10단 온도", 175, 185),
            tag("C-101.TRAY20_TEMP", "°C", "20단 온도", 245, 255),
            tag("C-101.BOTTOM_TEMP", "°C", "탑저 온도", 340, 350),
            tag("C-101.NAPHTHA_DRAW_TEMP", "°C", "나프타 인출 온도", 145, 155),
            tag("C-101.LPG_FLOW", "t/h", "LPG 생산량", 10.5, 12.0),
            tag("C-101.NAPHTHA_FLOW", "t/h", "나프타", 64, 71),
            tag("C-101.KERO_FLOW", "t/h", "등유", 51, 57),
            tag("C-101.DIESEL_FLOW", "t/h", "경유", 108, 117),
            tag("C-101.RESID_FLOW", "t/h", "잔사유", 197, 210),
            tag("H-101.OUTLET_TEMP", "°C", "가열로 출구 온도", 355, 365),
            tag("H-101.FUEL_FLOW", "t/h", "연료 사용량", 9, 10.5),
            tag("H-101.O2", "%", "배가스 O2", 1.5, 5),
            tag("H-101.FLUE_TEMP", "°C", "배가스 온도", 170, 200),
            tag("H-101.CO", "ppm", "배가스 CO", 0, 100),
            tag("H-101.EFFICIENCY", "%", "열효율", 85, 92),
            tag("P-101.FLOW", "t/h", "원유 이송량", 440, 460),
            tag("P-101.DISCH_PRESS", "kg/cm²g", "토출 압력", 14, 16),
            tag("P-101.VIB", "mm/s", "베어링 진동 RMS", 1.8, 2.3),
            tag("P-101.BRG_TEMP", "°C", "베어링 온도", 63, 68),
            tag("P-101.CURRENT", "A", "모터 전류", 118, 123),
            tag("GD-101.H2S", "ppm", "가스감지기 H2S", 0, 1),
            tag("GD-101.LEL", "%LEL", "가연성가스", 0, 1),
            tag("GD-101.O2", "%", "산소", 20.7, 21.0),
            tag("GD-102.H2S", "ppm", "가스감지기 H2S", 0, 1),
            tag("GD-102.LEL", "%LEL", "가연성가스", 0, 1),
            tag("GD-102.O2", "%", "산소", 20.7, 21.0));

    private StaticTagCatalog() {
    }

    public static String equipmentOf(String tag) {
        int dot = tag.indexOf('.');
        return dot > 0 ? tag.substring(0, dot) : tag;
    }

    private static TagMeta tag(String name, String unit, String description, double lo, double hi) {
        return new TagMeta(name, unit, equipmentOf(name), description, lo, hi);
    }
}
