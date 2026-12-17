package com.plantax.she.incident;

import com.plantax.common.web.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/she/incidents")
@Tag(name = "Incidents", description = "아차사고·사고 보고, 5-Why, 개선조치")
public class IncidentController {

    private final IncidentService service;

    public IncidentController(IncidentService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "사고·아차사고 목록")
    public List<IncidentService.IncidentView> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @Operation(summary = "사고 상세")
    public IncidentService.IncidentView detail(@PathVariable Long id) {
        return service.detail(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "사고·아차사고 보고")
    public IncidentService.IncidentView create(@Valid @RequestBody IncidentService.CreateRequest request) {
        return service.create(request, CurrentUser.get());
    }
}
