package com.management.util;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import com.management.constant.Constants;
import com.management.exception.BusinessException;
import com.management.service.impl.MessageService;

import java.util.Map;

@Component
public class PhotoUtil {

    private static final Logger logger = LoggerFactory.getLogger(PhotoUtil.class);

    private final com.management.service.impl.CloudinaryService cloudinaryService;

    public PhotoUtil(com.management.service.impl.CloudinaryService cloudinaryService) {
        this.cloudinaryService = cloudinaryService;
    }
     
    /**
     * Saves the uploaded photo to the given upload directory with a unique name,
     * and returns the corresponding public-facing URL with the provided prefix.
     *
     * @param file             the uploaded MultipartFile
     * @param uploadDir        absolute or relative path where file should be saved
     * @param urlPrefix        public-facing prefix for access (e.g., /shop-user-images/)
     * @param username         the user or entity for whom/service the photo is being saved
     * @param messageService   message service
     * @return the constructed photo URL, or null if file is missing
     */
    public String savePhoto(
            MultipartFile file,
            String urlPrefix,
            String baseUploadDir,
            String username, MessageService messageService) {
        logger.info("Validating photo for username/servicename: {}", username);

		if (Constants.PREFIX_URL_SHP_USR.equals(urlPrefix)) {
			if (file == null || file.isEmpty()) {
				logger.warn("Photo is not present for: {}", username);
				return null;
			}
		} else {
			if (file == null || file.isEmpty()) {
				logger.error("Photo is not present for: {}", username);
				throw new BusinessException("Please upload photo for service.", HttpStatus.BAD_REQUEST);
			}
		}

        String folder = Constants.PREFIX_URL_SHP_USR.equals(urlPrefix)
                ? "saloniq/admin/staff"
                : "saloniq/admin/services";
        Map<String, Object> result = cloudinaryService.uploadFile(file, folder, username);
        String secureUrl = (String) result.get("secure_url");
        logger.info("Cloudinary photo stored for username/service: {}", username);
        return secureUrl;
    }
}
