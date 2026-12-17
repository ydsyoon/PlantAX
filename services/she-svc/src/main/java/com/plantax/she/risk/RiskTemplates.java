package com.plantax.she.risk;

import com.plantax.she.permit.WorkType;
import java.time.Instant;
import java.util.List;

public final class RiskTemplates {

    public static final String TEMPLATE_MODEL = "template";

    private RiskTemplates() {
    }

    public static RiskAssessmentDraft forWorkType(WorkType workType, Instant now) {
        return switch (workType) {
            case HOT -> new RiskAssessmentDraft(
                    List.of("가연성 가스 체류 시 화재·폭발", "용접·절단 불티 비산에 의한 주변 가연물 착화", "고온 표면 접촉 화상", "용접 흄 흡입"),
                    List.of("작업 전·중 LEL 연속 측정(1% 미만 유지)", "반경 11m 가연물 제거 및 방화포 설치", "인접 배수구·맨홀 밀폐",
                            "화기감시자 배치 및 소화기 2대 비치", "작업 종료 후 30분 잔화 감시"),
                    List.of("안전모", "용접 보안면", "방염복", "가죽 장갑", "안전화"),
                    true, List.of(), TEMPLATE_MODEL, now);
            case COLD -> new RiskAssessmentDraft(
                    List.of("잔류 공정유체·H2S 누출", "잔압에 의한 분출", "회전체 끼임", "중량물 취급 중 협착"),
                    List.of("상·하류 밸브 차단 및 블라인드 삽입", "드레인·벤트로 잔압 해소 확인", "구동부 전원 차단(LOTO)",
                            "H2S 개인 감지기 착용 및 풍상측 작업"),
                    List.of("안전모", "보안경", "내화학 장갑", "H2S 개인 감지기", "안전화"),
                    true, List.of(), TEMPLATE_MODEL, now);
            case CONFINED -> new RiskAssessmentDraft(
                    List.of("산소결핍 질식", "H2S 중독", "가연성 가스 폭발", "구조 지연"),
                    List.of("배관 맹판 차단 후 강제 환기", "진입 전 O2·H2S·LEL 측정 및 작업 중 연속 측정", "감시인 상주 및 통신 유지",
                            "구조용 삼각대·윈치 비치", "출입자 명단 관리"),
                    List.of("공기호흡기", "전신 안전대", "안전모", "H2S 개인 감지기", "방폭 랜턴"),
                    true, List.of(), TEMPLATE_MODEL, now);
            case ELECTRICAL -> new RiskAssessmentDraft(
                    List.of("감전", "아크 플래시 화상", "오조작에 의한 설비 기동"),
                    List.of("차단기 인출 및 잠금·표지(LOTO)", "검전기로 무전압 확인", "접지 설치", "작업 구역 출입 통제"),
                    List.of("절연 장갑", "아크 보호복", "안전모", "보안면", "절연화"),
                    false, List.of(), TEMPLATE_MODEL, now);
        };
    }
}
