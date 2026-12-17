package com.plantax.she.moc;

import java.util.Map;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class SimSetpointClient {

    private final RestClient sim;

    public SimSetpointClient(@Qualifier("simRestClient") RestClient sim) {
        this.sim = sim;
    }

    public void apply(String tag, double value) {
        sim.post()
                .uri("/api/sim/setpoints")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of(tag, value))
                .retrieve()
                .toBodilessEntity();
    }
}
