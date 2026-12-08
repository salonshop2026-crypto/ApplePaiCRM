package com.management.service.impl;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

import com.cloudinary.Cloudinary;
import com.management.exception.BusinessException;

class CloudinaryServiceTest {
    private final CloudinaryService service = new CloudinaryService(mock(Cloudinary.class));

    @Test
    void rejectsEmptyFileBeforeCallingCloudinary() {
        var file = new MockMultipartFile("file", "empty.jpg", "image/jpeg", new byte[0]);
        assertThatThrownBy(() -> service.uploadFile(file, "saloniq/uploads", "image"))
                .isInstanceOf(BusinessException.class)
                .extracting("httpStatus").isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void rejectsUnsupportedExtensionBeforeCallingCloudinary() {
        var file = new MockMultipartFile("file", "payload.txt", "text/plain", new byte[] { 1 });
        assertThatThrownBy(() -> service.uploadFile(file, "saloniq/uploads", "image"))
                .isInstanceOf(BusinessException.class)
                .extracting("httpStatus").isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    @Test
    void rejectsFolderOutsideSaloniqNamespace() {
        var file = new MockMultipartFile("file", "image.jpg", "image/jpeg", new byte[] { 1 });
        assertThatThrownBy(() -> service.uploadFile(file, "../other", "image"))
                .isInstanceOf(BusinessException.class)
                .extracting("httpStatus").isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
