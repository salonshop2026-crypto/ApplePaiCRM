package com.management.controller;

import java.time.LocalDateTime;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.management.dto.ApiResponse;
import com.management.service.impl.CloudinaryService;

@RestController
@RequestMapping("/api/cloudinary")
public class CloudinaryController {

    private final CloudinaryService cloudinaryService;

    public CloudinaryController(CloudinaryService cloudinaryService) {
        this.cloudinaryService = cloudinaryService;
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'MANAGER')")
    @PostMapping("/upload")
    public ResponseEntity<ApiResponse<Map<String, Object>>> uploadImage(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "folder", required = false, defaultValue = "saloniq/uploads") String folder,
            @RequestParam(value = "prefix", required = false, defaultValue = "img") String prefix) {

        Map<String, Object> result = cloudinaryService.uploadFile(file, folder, prefix);

        ApiResponse<Map<String, Object>> response = new ApiResponse<>(
                true,
                "Image uploaded successfully to Cloudinary",
                HttpStatus.OK.value(),
                result,
                LocalDateTime.now()
        );

        return ResponseEntity.ok(response);
    }
}
