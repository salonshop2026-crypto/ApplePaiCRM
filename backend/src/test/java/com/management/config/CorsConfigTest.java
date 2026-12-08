package com.management.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class CorsConfigTest {
    @Test
    void limitsCorsToConfiguredApiOriginsWithoutCredentials() {
        var source = new CorsConfig().corsConfigurationSource("https://crm.example.com,http://localhost:3000");
        var request = new MockHttpServletRequest("GET", "/api/auth/me");
        var config = source.getCorsConfiguration(request);

        assertThat(config).isNotNull();
        assertThat(config.getAllowedOrigins()).containsExactly("https://crm.example.com", "http://localhost:3000");
        assertThat(config.getAllowCredentials()).isFalse();
        assertThat(config.getAllowedHeaders()).doesNotContain("*");
    }
}
