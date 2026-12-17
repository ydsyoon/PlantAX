package com.plantax.asset.equipment;

import java.time.Instant;
import java.util.List;

public final class EquipmentViews {

    private EquipmentViews() {
    }

    public record Health(Double score, Severity severity, Double rulHours, Instant updatedAt) {
    }

    public record Summary(String id, String name, String iso14224Class, String unit, String criticality,
            EquipmentStatus status, Health health) {
    }

    public record Item(String subunit, String code, String name) {
    }

    public record Detail(String id, String name, String iso14224Class, String className, String unit, String criticality,
            EquipmentStatus status, Health health, String manufacturer, String model, String location, String standbyFor,
            Instant commissionedAt, List<Item> maintainableItems, List<String> openWorkOrders) {
    }

    public static Health health(Equipment equipment) {
        return new Health(equipment.getHealthScore(), equipment.getHealthSeverity(), equipment.getHealthRulHours(),
                equipment.getHealthUpdatedAt());
    }

    public static Summary summary(Equipment equipment) {
        return new Summary(equipment.getId(), equipment.getName(), equipment.getIso14224Class(), equipment.getUnitId(),
                equipment.getCriticality(), equipment.getStatus(), health(equipment));
    }
}
