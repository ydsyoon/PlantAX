package com.plantax.production.plan;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

@Entity
@Table(name = "PRODUCTION_PLAN")
public class ProductionPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "PLAN_DATE", nullable = false, unique = true)
    private LocalDate planDate;

    @Column(name = "CRUDE_FEED_T", nullable = false)
    private double crudeFeedT;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "PRODUCTION_PLAN_TARGET", joinColumns = @JoinColumn(name = "PLAN_ID"))
    @MapKeyColumn(name = "PRODUCT")
    @Column(name = "TARGET_T", nullable = false)
    private Map<String, Double> targets = new LinkedHashMap<>();

    @Column(name = "CREATED_BY", nullable = false, updatable = false)
    private String createdBy;

    @Column(name = "CREATED_AT", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "UPDATED_BY", nullable = false)
    private String updatedBy;

    @Column(name = "UPDATED_AT", nullable = false)
    private Instant updatedAt;

    protected ProductionPlan() {
    }

    public ProductionPlan(LocalDate planDate, double crudeFeedT, Map<String, Double> targets, String user, Instant now) {
        this.planDate = planDate;
        this.crudeFeedT = crudeFeedT;
        this.targets.putAll(targets);
        this.createdBy = user;
        this.createdAt = now;
        this.updatedBy = user;
        this.updatedAt = now;
    }

    public void update(double crudeFeedT, Map<String, Double> targets, String user, Instant now) {
        this.crudeFeedT = crudeFeedT;
        this.targets.clear();
        this.targets.putAll(targets);
        this.updatedBy = user;
        this.updatedAt = now;
    }

    public Long getId() {
        return id;
    }

    public LocalDate getPlanDate() {
        return planDate;
    }

    public double getCrudeFeedT() {
        return crudeFeedT;
    }

    public Map<String, Double> getTargets() {
        return targets;
    }

    public String getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public String getUpdatedBy() {
        return updatedBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
