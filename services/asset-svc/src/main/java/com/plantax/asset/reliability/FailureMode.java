package com.plantax.asset.reliability;

import java.util.Arrays;

public enum FailureMode {
    ELP("외부 누설(공정유체)"),
    INL("내부 누설"),
    VIB("진동"),
    OHE("과열"),
    PLU("막힘"),
    PDE("운전변수 편차"),
    SPO("오작동(오경보)"),
    FTF("요구 시 기능 실패"),
    FTS("기동 실패"),
    BRD("파손"),
    NOI("소음"),
    STD("구조적 결함"),
    OTH("기타");

    private final String description;

    FailureMode(String description) {
        this.description = description;
    }

    public String description() {
        return description;
    }

    public static String describe(String code) {
        return Arrays.stream(values()).filter(mode -> mode.name().equals(code)).findFirst()
                .map(FailureMode::description).orElse(code);
    }
}
