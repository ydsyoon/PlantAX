package com.plantax.she.permit;

import com.plantax.she.support.JsonStrings;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "GAS_TEST")
public class GasTest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long permitId;

    @Column(name = "H2S_PPM")
    private double h2sPpm;

    private double lelPct;

    @Column(name = "O2_PCT")
    private double o2Pct;

    private String result;

    @Lob
    private String violations;

    private String measuredBy;

    private String detectorId;

    private Instant measuredAt;

    protected GasTest() {
    }

    public GasTest(Long permitId, double h2sPpm, double lelPct, double o2Pct, boolean passed, List<String> violations,
            String measuredBy, String detectorId, Instant measuredAt) {
        this.permitId = permitId;
        this.h2sPpm = h2sPpm;
        this.lelPct = lelPct;
        this.o2Pct = o2Pct;
        this.result = passed ? "PASS" : "FAIL";
        this.violations = JsonStrings.write(violations);
        this.measuredBy = measuredBy;
        this.detectorId = detectorId;
        this.measuredAt = measuredAt;
    }

    public boolean passed() {
        return "PASS".equals(result);
    }

    public Long getId() {
        return id;
    }

    public Long getPermitId() {
        return permitId;
    }

    public double getH2sPpm() {
        return h2sPpm;
    }

    public double getLelPct() {
        return lelPct;
    }

    public double getO2Pct() {
        return o2Pct;
    }

    public String getResult() {
        return result;
    }

    public List<String> violationList() {
        return JsonStrings.readList(violations);
    }

    public String getMeasuredBy() {
        return measuredBy;
    }

    public String getDetectorId() {
        return detectorId;
    }

    public Instant getMeasuredAt() {
        return measuredAt;
    }
}
