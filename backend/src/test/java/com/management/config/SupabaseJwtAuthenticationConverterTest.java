package com.management.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.jwt.Jwt;

class SupabaseJwtAuthenticationConverterTest {
    private static JdbcTemplate returning(Map<String, Object> profile) {
        return new JdbcTemplate() {
            @Override
            public List<Map<String, Object>> queryForList(String sql, Object... args) {
                return List.of(profile);
            }
        };
    }

    private Jwt jwt() {
        return new Jwt("token", Instant.now(), Instant.now().plusSeconds(60),
            Map.of("alg", "RS256"), Map.of("sub", "00000000-0000-0000-0000-000000000001"));
    }

    @Test void mapsLegacySuperAdminToOrdinaryAdmin() {
        var jdbc = returning(Map.of("role", "SUPER_ADMIN", "shop_id", 1L, "is_active", true,
            "manager_linked", false, "staff_linked", false));
        var authorities = new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt());
        assertThat(authorities).extracting("authority").containsExactly("ROLE_ADMIN", "SHOP_1");
    }

    @Test void rejectsInactiveProfile() {
        var jdbc = returning(Map.of("role", "STAFF", "shop_id", 1L, "is_active", false,
            "manager_linked", false, "staff_linked", true));
        assertThatThrownBy(() -> new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt()))
            .isInstanceOf(BadCredentialsException.class);
    }

    @Test void rejectsNonAdminWithoutShop() {
        var jdbc = returning(Map.of("role", "MANAGER", "is_active", true));
        assertThatThrownBy(() -> new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt()))
            .isInstanceOf(BadCredentialsException.class);
    }

    @Test void acceptsManagerOnlyWhenLinkedToAssignedShop() {
        var jdbc = returning(Map.of("role", "MANAGER", "shop_id", 7L, "is_active", true,
            "manager_linked", true, "staff_linked", false));
        var authorities = new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt());
        assertThat(authorities).extracting("authority").containsExactly("ROLE_MANAGER", "SHOP_7");
    }

    @Test void rejectsManagerWithoutMatchingShopRelationship() {
        var jdbc = returning(Map.of("role", "MANAGER", "shop_id", 7L, "is_active", true,
            "manager_linked", false, "staff_linked", false));
        assertThatThrownBy(() -> new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt()))
            .isInstanceOf(BadCredentialsException.class).hasMessageContaining("not assigned");
    }

    @Test void rejectsStaffWithoutMatchingShopRelationship() {
        var jdbc = returning(Map.of("role", "STAFF", "shop_id", 7L, "is_active", true,
            "manager_linked", false, "staff_linked", false));
        assertThatThrownBy(() -> new SupabaseJwtAuthenticationConverter(jdbc).convert(jwt()))
            .isInstanceOf(BadCredentialsException.class).hasMessageContaining("not assigned");
    }
}
