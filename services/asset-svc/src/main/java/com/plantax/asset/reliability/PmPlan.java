package com.plantax.asset.reliability;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "PM_PLAN")
public class PmPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String equipmentId;

    private String maintainableItem;

    private String task;

    private String strategy;

    private int intervalDays;

    private Instant lastDoneAt;

    private Instant nextDueAt;

    protected PmPlan() {
    }

    public Long getId() {
        return id;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public String getMaintainableItem() {
        return maintainableItem;
    }

    public String getTask() {
        return task;
    }

    public String getStrategy() {
        return strategy;
    }

    public int getIntervalDays() {
        return intervalDays;
    }

    public Instant getLastDoneAt() {
        return lastDoneAt;
    }

    public Instant getNextDueAt() {
        return nextDueAt;
    }
}
