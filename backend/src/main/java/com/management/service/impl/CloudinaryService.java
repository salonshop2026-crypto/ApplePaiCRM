package com.management.service.impl;

import java.io.IOException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.management.exception.BusinessException;

@Service
public class CloudinaryService {

    private static final Logger logger = LoggerFactory.getLogger(CloudinaryService.class);

    private static final List<String> ALLOWED_EXTENSIONS = Arrays.asList(
            "jpg", "jpeg", "png", "webp", "gif", "svg", "avif"
    );

    private static final long MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

    private final Cloudinary cloudinary;

    public CloudinaryService(Cloudinary cloudinary) {
        this.cloudinary = cloudinary;
    }

    /**
     * Uploads a MultipartFile to Cloudinary in the specified folder.
     */
    public Map<String, Object> uploadFile(MultipartFile file, String folder, String publicIdPrefix) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Cannot upload empty or missing image file.", HttpStatus.BAD_REQUEST);
        }

        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new BusinessException("Image size exceeds maximum allowed limit of 10MB.", HttpStatus.PAYLOAD_TOO_LARGE);
        }

        String originalFilename = file.getOriginalFilename();
        String extension = getFileExtension(originalFilename);
        if (extension == null || !ALLOWED_EXTENSIONS.contains(extension.toLowerCase())) {
            throw new BusinessException("Unsupported image format. Allowed: " + ALLOWED_EXTENSIONS, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        }

        String targetFolder = normalizeFolder(folder);
        String cleanPrefix = (publicIdPrefix != null && !publicIdPrefix.isBlank())
                ? publicIdPrefix.trim().replaceAll("[^a-zA-Z0-9_-]", "_")
                : "img";
        String publicId = cleanPrefix + "_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 8);

        Map<String, Object> params = ObjectUtils.asMap(
                "folder", targetFolder,
                "public_id", publicId,
                "resource_type", "image",
                "overwrite", true
        );

        try {
            logger.info("Uploading image to Cloudinary folder '{}' with public_id '{}'", targetFolder, publicId);
            @SuppressWarnings("unchecked")
            Map<String, Object> uploadResult = cloudinary.uploader().upload(file.getBytes(), params);
            if (!(uploadResult.get("secure_url") instanceof String secureUrl) || secureUrl.isBlank()) {
                throw new BusinessException("Cloudinary did not return a secure image URL.", HttpStatus.BAD_GATEWAY);
            }
            return uploadResult;
        } catch (IOException e) {
            logger.error("Cloudinary upload failed for the submitted image.", e);
            throw new BusinessException("Failed to upload image to Cloudinary.", HttpStatus.BAD_GATEWAY);
        }
    }

    /**
     * Uploads an image directly from a remote URL to Cloudinary.
     */
    public Map<String, Object> uploadFromUrl(String remoteUrl, String folder, String publicId) {
        if (remoteUrl == null || remoteUrl.isBlank()) {
            throw new BusinessException("Remote URL cannot be empty.", HttpStatus.BAD_REQUEST);
        }

        String targetFolder = normalizeFolder(folder == null || folder.isBlank() ? "saloniq/remote" : folder);

        Map<String, Object> params = new HashMap<>();
        params.put("folder", targetFolder);
        params.put("resource_type", "image");
        params.put("overwrite", true);
        if (publicId != null && !publicId.isBlank()) {
            params.put("public_id", publicId.trim());
        }

        try {
            logger.info("Uploading remote image from URL to Cloudinary folder '{}'", targetFolder);
            @SuppressWarnings("unchecked")
            Map<String, Object> uploadResult = cloudinary.uploader().upload(remoteUrl, params);
            return uploadResult;
        } catch (IOException e) {
            logger.error("Cloudinary remote upload failed.", e);
            throw new BusinessException("Failed to upload remote image to Cloudinary.", HttpStatus.BAD_GATEWAY);
        }
    }

    /**
     * Deletes an image from Cloudinary by its public ID.
     */
    public boolean deleteImage(String publicId) {
        if (publicId == null || publicId.isBlank()) return false;
        try {
            logger.info("Deleting image from Cloudinary: {}", publicId);
            @SuppressWarnings("unchecked")
            Map<String, Object> result = cloudinary.uploader().destroy(publicId, ObjectUtils.emptyMap());
            return "ok".equalsIgnoreCase((String) result.get("result"));
        } catch (IOException e) {
            logger.error("Failed to delete Cloudinary image: {}", publicId, e);
            return false;
        }
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) return null;
        return filename.substring(filename.lastIndexOf(".") + 1).toLowerCase();
    }

    private String normalizeFolder(String folder) {
        String targetFolder = folder != null && !folder.isBlank()
                ? folder.trim().replaceAll("^/+|/+$", "")
                : "saloniq/uploads";
        if (!targetFolder.startsWith("saloniq/") || targetFolder.contains("..")
                || !targetFolder.matches("[a-zA-Z0-9/_-]+")) {
            throw new BusinessException("Invalid Cloudinary folder.", HttpStatus.BAD_REQUEST);
        }
        return targetFolder;
    }
}
