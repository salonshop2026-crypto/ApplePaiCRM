package com.management.config;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.core.convert.converter.Converter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

@Component
public class SupabaseJwtAuthenticationConverter implements Converter<Jwt, Collection<GrantedAuthority>> {
    private final JdbcTemplate jdbcTemplate;

    public SupabaseJwtAuthenticationConverter(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public Collection<GrantedAuthority> convert(Jwt jwt) {
        if (jwt.getSubject() == null || jwt.getSubject().isBlank()) {
            throw new BadCredentialsException("Authenticated token has no subject");
        }
        List<Map<String, Object>> profiles = jdbcTemplate.queryForList(
            """
            select p.role, p.shop_id, p.is_active,
                   exists(select 1 from public.shops s
                           where s.id = p.shop_id and s.manager_id = p.id) as manager_linked,
                   exists(select 1 from public.staff_members sm
                           where sm.shop_id = p.shop_id and sm.profile_user_id = p.id) as staff_linked
              from public.profiles p
             where p.id = cast(? as uuid)
            """, jwt.getSubject());
        if (profiles.size() != 1 || !Boolean.TRUE.equals(profiles.get(0).get("is_active"))) {
            throw new BadCredentialsException("No active CRM profile exists for this identity");
        }
        String role = String.valueOf(profiles.get(0).get("role")).toUpperCase(Locale.ROOT);
        if ("SUPER_ADMIN".equals(role)) role = "ADMIN";
        if (!List.of("ADMIN", "MANAGER", "STAFF", "CUSTOMER").contains(role)) {
            throw new BadCredentialsException("Unsupported CRM role");
        }
        Object shopId = profiles.get(0).get("shop_id");
        if (!"ADMIN".equals(role) && shopId == null) {
            throw new BadCredentialsException("CRM profile has no assigned shop");
        }
        if ("MANAGER".equals(role) && !Boolean.TRUE.equals(profiles.get(0).get("manager_linked"))) {
            throw new BadCredentialsException("Manager profile is not assigned to its shop");
        }
        if ("STAFF".equals(role) && !Boolean.TRUE.equals(profiles.get(0).get("staff_linked"))) {
            throw new BadCredentialsException("Staff profile is not assigned to its shop");
        }
        return shopId == null
            ? List.of(new SimpleGrantedAuthority("ROLE_" + role))
            : List.of(new SimpleGrantedAuthority("ROLE_" + role), new SimpleGrantedAuthority("SHOP_" + shopId));
    }
}
