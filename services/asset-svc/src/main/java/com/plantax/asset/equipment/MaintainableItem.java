package com.plantax.asset.equipment;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "MAINTAINABLE_ITEM")
public class MaintainableItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String equipmentId;

    private String subunit;

    private String itemCode;

    private String name;

    protected MaintainableItem() {
    }

    public Long getId() {
        return id;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public String getSubunit() {
        return subunit;
    }

    public String getItemCode() {
        return itemCode;
    }

    public String getName() {
        return name;
    }
}
