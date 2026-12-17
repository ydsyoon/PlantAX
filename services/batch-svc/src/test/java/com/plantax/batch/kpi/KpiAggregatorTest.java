package com.plantax.batch.kpi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServiceUnavailable;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class KpiAggregatorTest {

    private static final String PRODUCTION_DAYS = """
            [{"date":"2026-12-15","crudeFeedT":10650.0,"yieldPct":{"NAPHTHA":14.8},"energy":{"fuelT":230.0,"fuelIntensity":21.6}},
             {"date":"2026-12-16","crudeFeedT":10812.5,"products":{"NAPHTHA":1630.0},"yieldPct":{"NAPHTHA":15.07,"DIESEL":25.1},
              "massBalance":{"inT":10812.5,"outT":10780.0,"imbalancePct":0.3,"alarm":false},"energy":{"fuelT":231.4,"fuelIntensity":21.4},"hours":24}]
            """;

    private final JsonMapper json = JsonMapper.builder().build();
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-17T01:00:00Z"), ZoneOffset.UTC);
    private MockRestServiceServer server;
    private KpiAggregator aggregator;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).ignoreExpectOrder(true).build();
        aggregator = new KpiAggregator(builder.clone().baseUrl("http://production").build(), builder.clone().baseUrl("http://asset").build(),
                builder.clone().baseUrl("http://she").build(), json, clock);
    }

    @Test
    void aggregatesEveryUpstreamIntoOneKpiRow() {
        server.expect(requestTo("http://production/api/production/results?days=2")).andRespond(withSuccess(PRODUCTION_DAYS, MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://asset/api/asset/stats/daily?date=2026-12-16"))
                .andRespond(withSuccess("{\"date\":\"2026-12-16\",\"woOpened\":3,\"woClosed\":2,\"pdmCreated\":1,\"openWorkOrders\":5}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://she/api/she/stats/daily?date=2026-12-16")).andRespond(withSuccess(
                "{\"date\":\"2026-12-16\",\"ptwRequested\":6,\"ptwIssued\":5,\"ptwClosed\":4,\"gasAlarms\":1,\"ppeViolations\":7,\"incidents\":0}",
                MediaType.APPLICATION_JSON));

        KpiDaily kpi = aggregator.aggregate(LocalDate.parse("2026-12-16"));

        assertThat(kpi.crudeFeedT()).isEqualTo(10812.5);
        assertThat(kpi.naphthaYieldPct()).isEqualTo(15.07);
        assertThat(kpi.fuelIntensity()).isEqualTo(21.4);
        assertThat(kpi.woOpened()).isEqualTo(3);
        assertThat(kpi.woClosed()).isEqualTo(2);
        assertThat(kpi.ptwIssued()).isEqualTo(5);
        assertThat(kpi.gasAlarms()).isEqualTo(1);
        assertThat(kpi.ppeViolations()).isEqualTo(7);
        assertThat(kpi.incidents()).isZero();
        assertThat(kpi.unavailableSources()).isEmpty();
        JsonNode report = json.readTree(kpi.reportJson());
        assertThat(report.get("production").get("massBalance").get("outT").asDouble()).isEqualTo(10780.0);
        assertThat(report.get("maintenance").get("openWorkOrders").asInt()).isEqualTo(5);
        assertThat(report.get("safety").get("ptwRequested").asInt()).isEqualTo(6);
        assertThat(report.get("kpi").get("naphthaYieldPct").asDouble()).isEqualTo(15.07);
        server.verify();
    }

    @Test
    void toleratesUnavailableUpstreamsAndDerivesYieldFromProducts() {
        server.expect(requestTo("http://production/api/production/results?days=3"))
                .andRespond(withSuccess("[{\"date\":\"2026-12-15\",\"crudeFeedT\":10000.0,\"products\":{\"NAPHTHA\":1520.0}}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://asset/api/asset/stats/daily?date=2026-12-15")).andRespond(withServiceUnavailable());
        server.expect(requestTo("http://she/api/she/stats/daily?date=2026-12-15")).andRespond(withServiceUnavailable());

        KpiDaily kpi = aggregator.aggregate(LocalDate.parse("2026-12-15"));

        assertThat(kpi.crudeFeedT()).isEqualTo(10000.0);
        assertThat(kpi.naphthaYieldPct()).isEqualTo(15.2);
        assertThat(kpi.fuelIntensity()).isNull();
        assertThat(kpi.woOpened()).isNull();
        assertThat(kpi.ptwIssued()).isNull();
        assertThat(kpi.unavailableSources()).containsExactly(KpiAggregator.ASSET, KpiAggregator.SHE);
    }

    @Test
    void missingProductionDayIsReportedAsUnavailable() {
        server.expect(requestTo("http://production/api/production/results?days=2")).andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://asset/api/asset/stats/daily?date=2026-12-16")).andRespond(withSuccess("{\"woOpened\":1,\"woClosed\":0}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://she/api/she/stats/daily?date=2026-12-16")).andRespond(withSuccess("{\"ptwIssued\":2}", MediaType.APPLICATION_JSON));

        KpiDaily kpi = aggregator.aggregate(LocalDate.parse("2026-12-16"));

        assertThat(kpi.crudeFeedT()).isNull();
        assertThat(kpi.unavailableSources()).containsExactly(KpiAggregator.PRODUCTION);
        assertThat(kpi.ptwIssued()).isEqualTo(2);
        assertThat(kpi.gasAlarms()).isNull();
    }
}
