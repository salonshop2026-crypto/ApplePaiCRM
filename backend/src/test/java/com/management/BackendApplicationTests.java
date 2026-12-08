package com.management;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.ActiveProfiles;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BackendApplicationTests {
	@Autowired MockMvc mockMvc;

	@Test
	void contextLoads() {
	}

	@Test
	void protectedApiRejectsMissingBearerToken() throws Exception {
		mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
	}

	@Test
	void retiredLegacyLoginIsNotPubliclyReachable() throws Exception {
		mockMvc.perform(post("/login").contentType("application/json")
			.content("{\"userName\":\"nobody\",\"password\":\"invalid\"}"))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void cloudinaryUploadRejectsMissingBearerToken() throws Exception {
		mockMvc.perform(post("/api/cloudinary/upload"))
			.andExpect(status().isUnauthorized());
	}

}
