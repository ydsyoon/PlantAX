package com.plantax.she.permit;

import com.plantax.she.support.JsonStrings;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "RISK_ASSESSMENT")
public class RiskAssessment {

    @Id
    private Long permitId;

    @Lob
    private String hazards;

    @Lob
    private String controls;

    @Lob
    private String requiredPpe;

    @Lob
    private String sources;

    private boolean gasTestRequired;

    private String model;

    private Instant generatedAt;

    private boolean confirmed;

    private String confirmedBy;

    private Instant confirmedAt;

    protected RiskAssessment() {
    }

    public RiskAssessment(Long permitId) {
        this.permitId = permitId;
    }

    public void replaceDraft(List<String> hazards, List<String> controls, List<String> requiredPpe, String sourcesJson,
            boolean gasTestRequired, String model, Instant generatedAt) {
        this.hazards = JsonStrings.write(hazards);
        this.controls = JsonStrings.write(controls);
        this.requiredPpe = JsonStrings.write(requiredPpe);
        this.sources = sourcesJson;
        this.gasTestRequired = gasTestRequired;
        this.model = model;
        this.generatedAt = generatedAt;
        this.confirmed = false;
        this.confirmedBy = null;
        this.confirmedAt = null;
    }

    public void confirm(String by, Instant at) {
        this.confirmed = true;
        this.confirmedBy = by;
        this.confirmedAt = at;
    }

    public Long getPermitId() {
        return permitId;
    }

    public List<String> hazardList() {
        return JsonStrings.readList(hazards);
    }

    public List<String> controlList() {
        return JsonStrings.readList(controls);
    }

    public List<String> requiredPpeList() {
        return JsonStrings.readList(requiredPpe);
    }

    public String getSources() {
        return sources;
    }

    public boolean isGasTestRequired() {
        return gasTestRequired;
    }

    public String getModel() {
        return model;
    }

    public Instant getGeneratedAt() {
        return generatedAt;
    }

    public boolean isConfirmed() {
        return confirmed;
    }

    public String getConfirmedBy() {
        return confirmedBy;
    }

    public Instant getConfirmedAt() {
        return confirmedAt;
    }
}
